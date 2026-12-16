import { join } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { atomic, locked, optional, conflict } from './storage.js'
import { loadSettings, manuscriptIds, todayString, readManuscript, writeManuscript, appendProgressLine, normalizeMessageId } from './ops.js'
import { check, editorialState, editReviewer } from './workflow.js'
import { flatFolderAllowed, addresses, subjectConflict } from './thunderbird.js'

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
  const folder = await call('mcp__thunderbird__create_folder',{account,name:id})
  check(folder?.folder===id && typeof folder.created==='boolean','未确认目标目录')
  const move = await call('mcp__thunderbird__organize_emails',{
    references:[source.reference],action:'move',destination:id,dry_run:false,
  })
  const receipt = move?.results?.[0]
  check(move?.complete && receipt?.status==='completed' && receipt.reference===source.reference &&
    receipt.account_id===account && receipt.destination===id && receipt.source==='INBOX',
    '移动未确认，请核对邮箱后同步：'+(receipt?.detail || mid))
  try {
    const saved = await search(id)
    check(saved.unread===source.unread,'已读状态与移动前不一致')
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
              if (groups.some(g=>g.emails.some(m=>normalizeMessageId(m.id)===mid && scanned.has(m.folder))))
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
            if (decision || prior.group!==meta) { dup++; continue }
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
