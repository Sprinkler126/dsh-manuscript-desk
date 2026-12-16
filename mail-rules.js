import {join} from 'node:path'
import {mkdir} from 'node:fs/promises'
import {atomic,locked,optional} from './storage.js'
import {manuscriptIds,normalizeMessageId,readManuscript,todayString} from './ops.js'
import {check} from './workflow.js'
import {addresses,ensureFolder,flatFolderAllowed,readFolder,subjectTokens} from './thunderbird.js'
import {fileLinkedInbox,folderId,mailDecisions,ownersOf,queueMail,syncFolders,withMailboxSync} from './mail.js'

export const defaultPatterns='*-######, *-#######, *-########'
const settingsPath=root=>join(root,'mail-rules.json')
export function compilePatterns(input) {
  check(typeof input==='string' && input.length<=512,'请填写稿号通配符，最长 512 字符')
  const rules=input.trim().toLowerCase().split(/[\s,，;；]+/).filter(Boolean)
  check(rules.length && rules.length<=20,'请填写 1–20 个稿号通配符')
  return rules.map(rule=>{
    check(/^[a-z0-9*?#_.-]{2,80}$/.test(rule) && /[a-z0-9#]/.test(rule) &&
      (rule.match(/\*/g)||[]).length<=2,'无效的稿号通配符：'+rule)
    // Only a bounded ID token is tested. No raw user-supplied regular expressions.
    const source=[...rule].map(c=>({'*':'[a-z0-9]*','?':'[a-z0-9]','#':'[0-9]','.':'\\.'}[c] || c)).join('')
    return new RegExp('^'+source+'$')
  })
}

export async function ruleSettings(options) {
  const stored=JSON.parse(await optional(settingsPath(options.root),'{}'))
  return {patterns:stored.patterns ?? defaultPatterns,ai:stored.ai===true,daily:stored.daily===true,
    time:stored.time || (options.emailTime || '09:00').slice(0,5),last:stored.last || null}
}
export async function saveRules(options,patch,beforeDisable) {
  const {root}=options
  await mkdir(root,{recursive:true})
  const path=settingsPath(root)
  return locked(path,async()=>{
    const current=await ruleSettings(options)
    const {patterns,ai,daily,time}=patch
    compilePatterns(patterns)
    check(typeof ai==='boolean' && typeof daily==='boolean','请确认整理选项')
    check(typeof time==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time),'时间格式应为 HH:mm')
    if(current.ai && !ai) await beforeDisable()
    const next={...current,patterns:patterns.trim(),ai,daily,time}
    await atomic(path,JSON.stringify(next,null,2)+'\n')
    return next
  })
}

export function subjectMatcher(ids,patterns) {
  const rules=compilePatterns(patterns)
  const known=new Map()
  for (const id of ids) {
    const key=id.toLowerCase()
    if (!known.has(key)) known.set(key,[])
    known.get(key).push(id)
  }
  return subject=>{
    const found=[]
    for (const token of subjectTokens(subject)) {
      if (known.has(token)) found.push(...known.get(token))
      else if (token.length<=100 && /\d/.test(token) && /[a-z]/.test(token) && rules.some(r=>r.test(token))) found.push(token)
      else if (known.has(token.replace(/[._-](?:r|v|rev)\d+$/,''))) return {reason:'含未登记的修订稿后缀，请核对'}
    }
    if (found.length>1) return {reason:'主题含多个稿号：'+found.join('、')}
    if (!found.length) return {}
    const id=found[0]
    return {id,known:known.has(id.toLowerCase())}
  }
}

async function archive(options,call,ids,selected,report) {
  const {root,account,folderPrefix:prefix}=options
  const listing=await call('mcp__thunderbird__imap_list_folders',{account})
  check(listing?.account_id===account && !listing.truncated && !listing.diagnostics?.warnings?.length &&
    Array.isArray(listing.folders) && listing.folders.every(f=>!f?.account_id || f.account_id===account),'无法核实账号或目录完整性')
  const folders=listing.folders.map(f=>typeof f==='string'?f:f?.folder)
  check(folders.includes('INBOX') && folders.every(f=>typeof f==='string' && f),'收件箱或目录列表异常')
  const targets=new Map()
  for(const id of new Set([...selected.values()].map(x=>x.id))) {
    try {
      const matches=folders.filter(f=>folderId(f,prefix).toLowerCase()===id.toLowerCase())
      check(flatFolderAllowed(id,prefix) && matches.length<=1 && (!matches.length || folderId(matches[0],prefix)===id),'目录重名、大小写不符或名称不可用')
      if (!matches.length) {
        const result=await ensureFolder(call,account,id)
        check(result.created,'目录状态已变化，请重新核对')
        report.created.push(id)
        if (result.subscribed===false) report.errors.push(id+' 已创建，请手动订阅')
      }
      targets.set(id,{folder:matches[0] || id,manuscript_id:id,emails:[]})
    } catch(e) {report.errors.push(id+'：'+e.message)}
  }
  const entries=[...targets.values()]
  await fileLinkedInbox(root,call,account,ids,targets,entries,report,selected)
  const moved=entries.filter(entry=>entry.emails.length)
  if (!moved.length) return
  const local=await syncFolders(root,prefix,moved)
  report.errors.push(...local.errors)
}

export async function organize(options,call,rules,preview=false,now=Date.now()) {
  const {account,root,folderPrefix:prefix}=options
  return withMailboxSync(root,async()=>{
    const ids=await manuscriptIds(root)
    const match=subjectMatcher(ids,rules.patterns)
    const report={preview,scanned:0,matched:0,duplicates:0,unmatched:0,queued:0,attached:0,filed:0,created:[],groups:[],errors:[]}
    const cutoff=now-(options.emailLookbackHours || 24)*3600000
    // IMAP filters by header calendar day. Include a timezone margin and check timestamps locally.
    const since=new Date(cutoff-86400000).toISOString().slice(0,10)
    const headers=await readFolder(call,account,'INBOX',report.errors,{since})
    const {accounts}=await call('mcp__thunderbird__list_accounts',{})
    const acc=accounts?.find(x=>x.account_id===account)
    check(acc?.from_email,'未能核实账号发件地址')
    const own=[acc.from_email,...(acc.aliases || [])].map(x=>x.trim().toLowerCase())
    const mails=new Map()
    for (const m of headers) {
      const date=Date.parse(m.date)
      if (!Number.isFinite(date)) { report.errors.push('邮件缺少有效日期，已跳过');continue }
      if (date<cutoff || date>now) continue
      report.scanned++
      const mid=normalizeMessageId(m.message_id)
      if (!mid || m.headers_complete===false) {report.errors.push('邮件头不完整或缺少 Message-ID，已跳过');continue}
      if (mails.has(mid)) {mails.set(mid,null);report.errors.push('重复 Message-ID，未处理：'+mid);continue}
      const from=addresses(m.from)
      if (!from.size) {report.errors.push('无法识别发件地址，已跳过：'+mid);continue}
      mails.set(mid,{...m,direction:own.some(a=>from.has(a))?'outbound':'inbound'})
    }
    const owners=await ownersOf(root,mails)
    const decisions=new Set((await mailDecisions(root)).map(m=>m.id))
    const batches=new Map(), selected=new Map(), groups=new Map(), metadata=new Map()
    for(const [mid,mail] of mails) {
      if (!mail) continue
      if (decisions.has(mid)) {report.duplicates++;continue}
      const {id,known,reason}=match(mail.subject)
      let issue=reason
      if (!id && !issue) {report.unmatched++;continue}
      const existing=owners.get(mid)
      if (existing && (!known || existing.size!==1 || !existing.has(id))) {
        report.errors.push('已有其他归属，保留原记录：'+mid)
        continue
      }
      if (known) {
        if (!metadata.has(id)) metadata.set(id,(await readManuscript(root,id)).meta)
        const meta=metadata.get(id)
        if (meta.manuscript_id!==id) issue='稿号与笔记文件名不一致'
        if (meta.rounds?.length && (!meta.started || mail.date.slice(0,10)<meta.started)) issue='邮件早于当前轮次或轮次日期未知'
        if (existing) {
          report.duplicates++
          if (!options.autoFile || ![meta,...meta.reviewers].some(x=>x.emails.some(e=>normalizeMessageId(e.id)===mid && e.folder==='INBOX'))) continue
        }
      }
      if (issue) {
        if (existing) continue
        if (!preview) await queueMail(root,{message_id:mid,folder:'INBOX',subject:mail.subject,date:mail.date.slice(0,10),direction:mail.direction,reason:issue},true)
        report.queued++
        continue
      }
      if (!groups.has(id)) groups.set(id,{id,known,count:0,subject:mail.subject.slice(0,200)})
      groups.get(id).count++
      if (!known) continue
      report.matched++
      if (!existing) {
        if (!batches.has(id)) batches.set(id,{folder:'INBOX',manuscript_id:id,emails:[]})
        batches.get(id).emails.push(mail)
      }
      if (options.autoFile && mail.direction==='inbound' && !/@example\.invalid>?$/i.test(mid)) {
        if (!mail.reference || typeof mail.unread!=='boolean') report.errors.push('无法核实邮件引用或已读状态：'+mid)
        else selected.set(mid,{id,reference:mail.reference,subject:mail.subject,unread:mail.unread})
      }
    }
    report.groups=[...groups.values()]
    if (preview) return report
    const local=await syncFolders(root,prefix,[...batches.values()])
    report.attached=local.attached
    report.errors.push(...local.errors)
    if (options.autoFile && options.flatFolders && selected.size) {
      if (report.errors.length) report.errors.push('存在未核实结果，本次未移动邮件')
      else {
        try {await archive(options,call,ids,selected,report)}
        catch(e) {report.errors.push('已完成本地匹配，邮箱归档未完成：'+e.message)}
      }
    }
    return report
  })
}

export async function runDailyRules(options,call,now=new Date()) {
  const {root}=options
  const path=settingsPath(root)
  const day=todayString(now)
  const rules=await ruleSettings(options)
  if(!rules.daily || rules.last?.day===day || now.toTimeString().slice(0,5)<rules.time) return
  return locked(path,async()=>{
    const current=await ruleSettings(options)
    if(!current.daily || current.last?.day===day || now.toTimeString().slice(0,5)<current.time) return
    let text
    try {
      const result=await organize(options,call,current,false,now.getTime())
      text='关联 '+result.attached+' 封，归档 '+result.filed+' 封，待确认 '+result.queued+' 封，新稿号 '+result.groups.filter(g=>!g.known).length+' 个'
      if(result.errors.length) text+='。'+result.errors.join('；')
    } catch(e) {text='整理失败：'+e.message}
    current.last={day,text}
    await atomic(path,JSON.stringify(current,null,2)+'\n')
    return current.last
  })
}
