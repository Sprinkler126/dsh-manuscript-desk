import { join } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { atomic, locked, optional, conflict } from './storage.js'
import { loadSettings, manuscriptIds, todayString, readManuscript, writeManuscript, appendProgressLine, normalizeMessageId } from './ops.js'
import { check, editorialState, editReviewer } from './workflow.js'
import { addresses } from './thunderbird.js'

function hasMail(meta, id) {
  return [...(meta.rounds || []), meta].some(round =>
    [round, ...(round.reviewers || [])].some(group => group.emails?.some(e => normalizeMessageId(e.id) === id)))
}

const queueFile = root => join(root, 'mail-review.json')
export async function pending(root) {
  return JSON.parse(await optional(queueFile(root), '[]')).filter(x => !x.result)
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

async function ownersOf(root, wanted) {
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

// Resolve folder ownership before any write so ordering cannot decide a conflict.
export async function syncFolders(root,prefix,folders,dryRun=false) {
  check(Array.isArray(folders),'缺少文件夹列表')
  const result = {scanned_folders:folders.length,attached:0,updated:0,queued:0,skipped_dup:0,errors:[],details:[]}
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
        for (const [mid,{folder,mail}] of batch) {
          const existing = owners.get(mid)
          const decision = queue.get(mid)
          if (decision && (!decision.result || decision.result==='ignore')) { dup++; continue }
          if (existing && (existing.size>1 || !existing.has(id))) {
            result.errors.push(folder+' 中有邮件已关联 '+[...existing].join('、')+'，保留原归属：'+mid)
            continue
          }
          const prior = current.get(mid)
          if (existing && !prior) { dup++; continue } // immutable archive during sync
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
          owner.emails.push(rec)
          attached++
        }
        if (!dryRun && (attached || updated)) {
          const note = todayString()+' · 文件夹同步：新增 '+attached+' 封，更新 '+updated+' 封'
          await writeManuscript(file,meta,appendProgressLine(body,note))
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
