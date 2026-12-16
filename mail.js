import { join } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { atomic, locked, optional, conflict } from './storage.js'
import { revision, loadSettings, manuscriptIds, todayString, readManuscript, writeManuscript, appendProgressLine, normalizeMessageId } from './ops.js'
import { check, editorialState, editReviewer } from './workflow.js'
import { flatFolderAllowed, addresses, subjectConflict, ensureFolder, moveInbox, locateMail, syncThunderbird } from './thunderbird.js'

function hasMail(meta, id) {
  return [...(meta.rounds || []), meta].some(round =>
    [round, ...(round.reviewers || [])].some(group => group.emails?.some(e => normalizeMessageId(e.id) === id)))
}

const queueFile = root => join(root, 'mail-review.json')
export async function mailDecisions(root) {
  return JSON.parse(await optional(queueFile(root), '[]'))
}
export async function pending(root) {
  return (await mailDecisions(root)).filter(x => !x.result)
}
// All mail writers share the queue lock. Network reads happen outside it.
async function withMail(root, work) {
  await mkdir(root, { recursive: true })
  const file = queueFile(root)
  return locked(file, async () => {
    const items = JSON.parse(await optional(file, '[]'))
    const before = JSON.stringify(items)
    const result = await work(items)
    if (JSON.stringify(items) !== before) await atomic(file, JSON.stringify(items,null,2))
    return result
  })
}

export async function ownersOf(root, wanted) {
  const owners = new Map()
  for (const id of await manuscriptIds(root)) {
    const {meta} = await readManuscript(root,id)
    for (const round of [...(meta.rounds || []),meta]) {
      for (const group of [round,...(round.reviewers || [])]) {
        for (const mail of group.emails || []) {
          const mid = normalizeMessageId(mail.id)
          if (!wanted.has(mid)) continue
          if (!owners.has(mid)) owners.set(mid,new Set())
          owners.get(mid).add(id)
        }
      }
    }
  }
  return owners
}

async function checkOwner(root,mid,id) {
  const owners = (await ownersOf(root,new Set([mid]))).get(mid)
  check(!owners || (owners.size===1 && owners.has(id)), '该邮件已关联其他稿件，请先核对原关联')
}

export async function queueMail(root, a, enqueue = false) {
  return withMail(root, async items => {
    const id = normalizeMessageId(a.message_id)
    check(id, '缺少邮件 ID')
    const item = items.find(x => x.id === id)
    if (enqueue) {
      if (item) return { result: item.result || '已待确认' }
      if ((await ownersOf(root,new Set([id]))).has(id)) return { result:'已关联' }
      check(a.folder && a.reason, '需要邮件目录和判断依据')
      const { folder, subject, date, direction, manuscript_id, reason } = a
      items.push({ id, folder, subject, date, direction, manuscript_id, reason })
    } else {
      if (!item || item.result) throw conflict()
      check(['ignore','attach','submit'].includes(a.action), '未知操作')
      if (a.action !== 'ignore') {
        await checkOwner(root,id,a.manuscript_id)
        const { meta, body, file: path } = await readManuscript(root, a.manuscript_id)
        const owner = a.reviewer_id ? meta.reviewers.find(r => r.reviewer_id === a.reviewer_id) : meta
        check(owner && (a.action !== 'submit' || owner !== meta), '请指定审稿人')
        const { subject, date, direction } = item
        const folder = item.folders && Object.hasOwn(item.folders,a.manuscript_id) ? item.folders[a.manuscript_id] : item.folder
        if (!hasMail(meta,id)) owner.emails.push({ id, folder, subject, date, direction })
        else check(owner.emails.some(e => normalizeMessageId(e.id) === id), '该邮件已关联至其他分组')
        if (a.action === 'submit') {
          const state = editorialState(meta,await loadSettings(root))
          check(!state.closed && !state.waiting && owner.status !== '已拒绝','当前状态不能标记回稿，请仅关联邮件')
          if (owner.status !== '已回稿') editReviewer(meta,{ reviewer_id:owner.reviewer_id, status:'已回稿', submitted:date?.slice(0,10) || todayString() })
        }
        await writeManuscript(path, meta, appendProgressLine(body, todayString()+' · 确认邮件：'+(subject || id)+(a.action === 'submit'?' · '+(owner.name || owner.email)+' 已回稿':'')))
        item.manuscript_id = a.manuscript_id
      }
      item.result = a.action
    }
    return { result: enqueue ? '待确认' : item.result }
  })
}

export function changeMail(root, a, detach = false) {
  return withMail(root,items=>linkMail(root,a,detach,items))
}

async function linkMail(root,a,detach,items) {
  const id = String(a.manuscript_id || '').trim()
  const mid = normalizeMessageId(a.message_id)
  const folder = String(a.folder || '').trim()
  check(id && mid && (detach || folder), '请检查稿号、邮件 ID 和文件夹')
  const { meta, body, file } = await readManuscript(root, id)
  let removed = false
  let note = ''
  if (detach) {
    for (const group of [meta,...meta.reviewers]) {
      const n = group.emails.length
      group.emails = group.emails.filter(e => normalizeMessageId(e.id) !== mid)
      if (group.emails.length !== n) removed = true
    }
    if (removed) note = '移除邮件关联：' + mid
  } else if (!hasMail(meta,mid)) {
    await checkOwner(root,mid,id)
    const entry = items.find(i=>i.id===mid)
    check(!entry || (entry.result && entry.result !== 'ignore' && entry.manuscript_id===id),'邮件已忽略或待人工确认')
    const subject = String(a.subject || '').trim()
    meta.emails.push({ id:mid, folder, subject, date:String(a.date || todayString()),
      direction:a.direction === 'outbound' ? 'outbound' : 'inbound' })
    note = '关联邮件：' + (subject || mid)
  }
  if (note) await writeManuscript(file,meta,appendProgressLine(body,todayString()+' · '+note))
  const email_count = [meta,...meta.reviewers].reduce((n,r)=>n+r.emails.length,0)
  return detach ? { manuscript_id:id, removed, email_count } : { manuscript_id:id, email_count }
}

// Only the host can choose the source, destination and operation. Never replay a stale reference.
export async function fileInboxMail(options,a,call) {
  const {root,account,folderPrefix} = options
  const id = String(a.manuscript_id || '').trim()
  const mid = normalizeMessageId(a.message_id)
  check(options.autoFile && options.flatFolders && account && id && mid && a.reference,'缺少自动归档配置或邮件标识')
  const ids=await manuscriptIds(root)
  check(flatFolderAllowed(id,folderPrefix) && ids.includes(id),'稿号不匹配或目录不可用')
  const {meta} = await readManuscript(root,id)
  const search = async folder=>{
    const page = await call('mcp__thunderbird__search_live_email',{account,folder,limit:100})
    check(page?.account===account && page.folder===folder && Array.isArray(page.results),'账号或目录不匹配')
    const hits = page.results.filter(m=>normalizeMessageId(m.message_id)===mid)
    check(hits.length===1 && typeof hits[0].unread==='boolean','邮件已移动、重复或无法核对已读状态')
    return hits[0]
  }
  const source = await search('INBOX')
  check(source.reference===a.reference,'原邮件引用已失效')
  check(!subjectConflict(source.subject,id,ids),'邮件主题包含其他稿号或修订后缀，请人工确认')
  check(!meta.rounds?.length || (meta.started && source.date?.slice(0,10)>=meta.started),'非本轮邮件，请人工确认')
  const taken = await withMail(root,async items=>items.some(i=>i.id===mid) ||
    (await ownersOf(root,new Set([mid]))).has(mid))
  if (taken) return '已有归属或人工处理记录，未移动'
  await ensureFolder(call,account,id)
  const saved=await moveInbox(call,account,source,id)
  try {
    const result = await syncFolders(root,folderPrefix,[{folder:id,manuscript_id:id,emails:[saved]}])
    check(!result.errors.length && result.attached===1,result.errors.join('；') || '本地关联待核对')
    return '已移动并关联至 '+id+'，保留'+(saved.unread?'未读':'已读')+'状态'
  } catch(e) {
    throw new Error('已执行移动，请核对 '+id+' 并同步，不要重试移动：'+e.message)
  }
}

// Resolve folder ownership before any write so ordering cannot decide a conflict.
export async function syncFolders(root,prefix,folders,dryRun=false,reconcile=false) {
  check(Array.isArray(folders),'缺少文件夹列表')
  const result = {scanned_folders:folders.length,attached:0,updated:0,queued:0,skipped_dup:0,errors:[],details:[]}
  const scanned = new Set(folders.map(f=>f?.folder))
  const incoming = new Map()
  const batches = new Map()
  for (const entry of folders) {
    const folder = String(entry?.folder || '').trim()
    const mapped = folder.startsWith(prefix+'.') || folder.startsWith(prefix+'/')
    const explicit = String(entry?.manuscript_id || '').trim()
    const id = mapped ? folder.slice(prefix.length+1) : explicit
    if (!folder || !id || id.includes('/') || (explicit && explicit!==id) || !Array.isArray(entry.emails)) {
      result.errors.push('文件夹与稿号不匹配：'+folder)
      continue
    }
    if (!batches.has(id)) batches.set(id,new Map())
    for (const mail of entry.emails) {
      const mid = normalizeMessageId(mail?.message_id)
      if (!mid) { result.errors.push(folder+' 跳过缺少 Message-ID 的邮件'); continue }
      if (!incoming.has(mid)) incoming.set(mid,new Set())
      incoming.get(mid).add(id)
      const batch = batches.get(id)
      if (batch.has(mid)) { result.skipped_dup++; continue }
      batch.set(mid,{folder,mail})
    }
  }
  if (!batches.size) return result
  return withMail(root, async items=>{
    const canCorrect = reconcile && !dryRun && !result.errors.length
    const owners = await ownersOf(root,incoming)
    const queue = new Map(items.map(item=>[item.id,item]))
    for (const [id,batch] of batches) {
      try {
        const {meta,file,body} = await readManuscript(root,id)
        const groups = [meta,...meta.reviewers]
        const current = new Map()
        for (const group of groups) for (const mail of group.emails) {
          current.set(normalizeMessageId(mail.id),{group,mail})
        }
        let attached=0, updated=0, dup=0
        const additions=[]
        const corrections=[]
        for (const [mid,{folder,mail}] of batch) {
          const existing = owners.get(mid)
          const decision = queue.get(mid)
          if (decision && (!decision.result || decision.result==='ignore')) { dup++; continue }
          let previous
          if (existing && (existing.size>1 || !existing.has(id))) {
            const oldId = [...existing][0]
            if (canCorrect && existing.size===1 && incoming.get(mid).size===1 && !decision && batches.has(oldId)) {
              const old = await readManuscript(root,oldId)
              const groups = [old.meta,...old.meta.reviewers]
              if (groups.some(g=>g.emails.some(m=>normalizeMessageId(m.id)===mid && (scanned.has(m.folder) || m.folder==='INBOX'))))
                previous = oldId
            }
            if (!previous) {
              result.errors.push(folder+' 中有邮件已关联 '+[...existing].join('、')+'，保留原归属：'+mid)
              continue
            }
          }
          const prior = current.get(mid)
          if (existing && !prior && !previous) { dup++; continue } // immutable archive during sync
          const date = String(mail.date || '').slice(0,10)
          const rec = {id:mid,folder,date,subject:String(mail.subject || '').slice(0,200),
            direction:mail.direction==='outbound'?'outbound':'inbound'}
          const targets = incoming.get(mid)
          if (!existing && targets.size>1) {
            const folders = Object.fromEntries([...targets].map(key=>[key,batches.get(key).get(mid).folder]))
            const item = {...rec,folders,reason:'多个稿件文件夹含相同邮件：'+[...targets].join('、')}
            additions.push(item)
            continue
          }
          const crowd = addresses([mail.from,mail.to,mail.cc].join(' '))
          const matches = meta.reviewers.filter(r=>r.email && crowd.has(r.email.trim().toLowerCase()))
          const reviewer = matches.length===1 ? matches[0] : null
          if (prior) {
            // Keep human assignments; enrich a previous automatic INBOX link only.
            if (decision || prior.group!==meta) {
              if (prior.mail.folder==='INBOX' && targets.size===1) {
                prior.mail.folder=folder
                updated++
              } else dup++
              continue
            }
            if (!reviewer) {
              if (prior.mail.folder === folder) { dup++; continue }
              prior.mail.folder = folder
              updated++
              continue
            }
            meta.emails = meta.emails.filter(e=>e!==prior.mail)
            reviewer.emails.push({...prior.mail,folder})
            updated++
            continue
          }
          if (meta.rounds?.length && (!date || !meta.started || date<meta.started)) {
            result.errors.push(folder+' 邮件早于本轮或日期不明，未自动写入当前轮：'+mid)
            continue
          }
          const owner = reviewer || meta
          if (previous) corrections.push({previous,mid})
          owner.emails.push(rec)
          attached++
        }
        if (!dryRun && (attached || updated)) {
          const note = todayString()+' · 文件夹同步：新增 '+attached+' 封，更新 '+updated+' 封'
          await writeManuscript(file,meta,appendProgressLine(body,note))
          // Persist the new link first so an interrupted correction never loses the old record.
          for (const {previous,mid} of corrections) {
            try {
              const old = await readManuscript(root,previous)
              for (const group of [old.meta,...old.meta.reviewers])
                group.emails = group.emails.filter(m=>normalizeMessageId(m.id)!==mid)
              await writeManuscript(old.file,old.meta,appendProgressLine(old.body,todayString()+' · 邮箱纠正归属至 '+id+'：'+mid))
              const detail = result.details.find(d=>d.manuscript_id===previous)
              if (detail) detail.total--
              result.corrected = (result.corrected || 0)+1
            } catch(e) {
              result.errors.push('已关联 '+id+'，旧稿 '+previous+' 的关联清理失败，请核对 '+mid+'：'+e.message)
            }
          }
        }
        for (const item of additions) queue.set(item.id,item)
        if (!dryRun) items.push(...additions)
        result.attached+=attached
        result.updated+=updated
        result.skipped_dup+=dup
        result.queued+=additions.length
        result.details.push({manuscript_id:id,attached,updated,dup,queued:additions.length,
          total:groups.reduce((n,g)=>n+g.emails.length,0)})
      } catch (e) {
        result.errors.push(id+' 同步失败：'+e.message)
      }
    }
    return result
  })
}

export function folderId(folder,prefix) {
  return folder.startsWith(prefix+'.') || folder.startsWith(prefix+'/') ? folder.slice(prefix.length+1) : folder
}

export async function fileLinkedInbox(root,call,account,ids,targets,entries,report,selected=null) {
  const seen=new Set(entries.flatMap(e=>e.emails.map(m=>normalizeMessageId(m.message_id))))
  const candidates=new Map()
  for (const [id,target] of targets) {
    const {meta}=await readManuscript(root,id)
    if (meta.manuscript_id!==id) {
      report.errors.push(id+' 稿号与文件名不一致，跳过归档')
      continue
    }
    for (const group of [meta,...meta.reviewers]) for (const m of group.emails) {
      const mid=normalizeMessageId(m.id)
      if (!mid || (selected && !selected.has(mid)) || seen.has(mid) || m.folder!=='INBOX' || m.direction==='outbound' || /@example\.invalid>?$/i.test(mid)) continue
      candidates.set(mid,{id,target,m,version:revision(meta)})
    }
  }
  if (!candidates.size) return
  const owners=await ownersOf(root,candidates)
  const decisions=new Map((await mailDecisions(root)).map(d=>[d.id,d]))
  const cache=new Map()
  for (const [mid,{id,target,m,version}] of candidates) {
    const decision=decisions.get(mid)
    if (decision && (!decision.result || decision.result==='ignore' || decision.manuscript_id!==id)) continue
    try {
      check(owners.get(mid)?.size===1 && owners.get(mid).has(id),'关联不唯一')
      const source=await locateMail(call,account,id,{...m,mid},cache,true)
      check(decision || !subjectConflict(source.subject,id,ids),'主题与稿号冲突')
      if (selected) {
        const expected=selected.get(mid)
        check(expected.reference && expected.reference===source.reference && expected.subject===source.subject &&
          expected.unread===source.unread && expected.id===id,'邮件或归属已变化，未移动')
      }
      check(revision((await readManuscript(root,id)).meta)===version,'稿件已修改，请重新同步')
      const saved=await moveInbox(call,account,source,target.folder)
      target.emails.push({...saved,direction:m.direction})
      report.filed++
    } catch(e) {
      report.errors.push(id+' 收件箱归档：'+e.message)
    }
  }
}

const syncing=new Set()
export async function withMailboxSync(root,work) {
  check(!syncing.has(root),'邮件整理或同步正在进行中')
  syncing.add(root)
  try { return await work() } finally { syncing.delete(root) }
}

export async function syncMailbox(options,call,account,prefix) {
  const {root,flatFolders,autoFile}=options
  return withMailboxSync(root,async()=>{

    const ids=flatFolders ? (await manuscriptIds(root)).filter(id=>flatFolderAllowed(id,prefix)) : []
    return await syncThunderbird(call,account,prefix,flatFolders ? new Set(ids) : null,async(entries,complete,available,verified)=>{
      if (!flatFolders || account!==options.account || prefix!==options.folderPrefix)
        return syncFolders(root,prefix,entries)
      const report={created:[],missing:[],filed:0,orphans:[],errors:[]}
      const known=new Set(ids.map(id=>id.toLowerCase()))
      const names=new Map()
      for (const folder of available) {
        const id=folderId(folder,prefix)
        if (!flatFolderAllowed(id,prefix) || !id || /[\\:*?"<>|]/.test(id)) continue
        const key=id.toLowerCase()
        if (!names.has(key)) names.set(key,[])
        names.get(key).push(folder)
        if (id!==prefix && !known.has(key) && (folder!==id || /^(?=.*\d)[a-z0-9]+(?:[-_.][a-z0-9]+)+$/i.test(id)))
          report.orphans.push({folder,id})
      }
      const full=complete && entries.every(e=>e.emails.every(m=>normalizeMessageId(m.message_id)))
      const writable=autoFile && full && verified===account && available.some(f=>/^inbox$/i.test(f))
      if (autoFile && !writable) report.errors.push('账号、收件箱或扫描结果未完整核实，已跳过邮箱写入')
      const targets=new Map()
      let ambiguous=false
      for (const id of ids) {
        const matches=names.get(id.toLowerCase()) || []
        if (matches.length) {
          const entry=entries.find(e=>e.folder===matches[0])
          if (matches.length>1 || folderId(matches[0],prefix)!==id) {
            ambiguous=true
            report.errors.push(id+' 存在多个目录或大小写不一致，请核对')
          } else if (entry) targets.set(id,entry)
          continue
        }
        if (!writable) { report.missing.push(id); continue }
        try {
          check((await readManuscript(root,id)).meta.manuscript_id===id,'稿号与文件名不一致')
          const result=await ensureFolder(call,account,id)
          check(result.created,'目录已存在但未列出，请刷新后重新同步')
          report.created.push(id)
          if (result.subscribed===false) report.errors.push(id+' 已创建，请手动订阅')
          const entry={folder:id,manuscript_id:id,emails:[]}
          entries.push(entry)
          targets.set(id,entry)
        } catch(e) {
          report.missing.push(id)
          report.errors.push(id+' 补建失败：'+e.message)
        }
      }
      if (writable && !ambiguous) await fileLinkedInbox(root,call,account,ids,targets,entries,report)
      const local=entries.filter(e=>ids.includes(folderId(e.folder,prefix)))
      const result=await syncFolders(root,prefix,local,false,full && !ambiguous)
      return {...result,...report,errors:[...report.errors,...result.errors]}
    })
  })
}
