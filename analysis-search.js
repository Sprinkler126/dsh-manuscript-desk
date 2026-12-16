import { manuscriptIds, normalizeMessageId } from './ops.js'
import { addresses, subjectConflict, subjectHasId } from './thunderbird.js'
import { ownersOf, mailDecisions } from './mail.js'
import { check, validateDate } from './workflow.js'

// Search only through the job's own manuscript and server-selected mailbox folders.
function linkedMail(meta) {
  const links=new Map()
  for (const [i,round] of [...(meta.rounds || []),meta].entries()) {
    for (const group of [round,...(round.reviewers || [])]) {
      for (const m of group.emails || []) {
        const mid=normalizeMessageId(m.id)
        if (!mid || !m.folder || /^<demo-[^@]+@example\.invalid>$/i.test(mid)) continue
        links.set(mid,{mid,folder:m.folder,date:m.date,subject:m.subject || '',direction:m.direction,
          contact:group.email || '',round:i+1})
      }
    }
  }
  return links
}

export function threadIds(m) {
  return [m.in_reply_to,...(Array.isArray(m.references)?m.references:[])]
    .map(normalizeMessageId).filter(Boolean).slice(-30)
}

export async function allowedSources(root,id,rows) {
  const owners=await ownersOf(root,new Set(rows.map(m=>m.mid)))
  const excluded=new Set((await mailDecisions(root)).filter(x=>!x.result || x.result==='ignore' || x.manuscript_id!==id).map(x=>x.id))
  return rows.filter(m=>{
    const ids=owners.get(m.mid)
    return !excluded.has(m.mid) && (!ids || (ids.size===1 && ids.has(id)))
  })
}

export async function findRelated(options,a,job,meta,call) {
  const {account,root}=options
  const {manuscript_id:id,index,scope='linked'}=a
  const anchor=job.mails[index-1]
  const ids=await manuscriptIds(root)
  const linked=linkedMail(meta)
  const excluded=new Set(job.mails.map(m=>m.mid))
  const contact=String(a.contact || '').trim().toLowerCase()
  const keyword=String(a.keyword || '').trim().toLowerCase()
  const known=addresses(anchor.from)
  for (const round of [...(meta.rounds || []),meta])
    for (const r of round.reviewers || []) if (r.email) known.add(r.email.trim().toLowerCase())
  check(!contact || known.has(contact),'只能查询本封发件人或本稿历轮审稿人的完整邮箱')
  if (a.until) validateDate(a.until)
  const rows=[]
  let truncated=false
  if (scope==='linked') {
    for (const m of linked.values()) {
      if (contact && m.contact.toLowerCase()!==contact) continue
      if (a.until && m.date>a.until) continue
      rows.push(m)
    }
  } else {
    check(scope==='sent' || scope==='inbox','请选择 linked、inbox 或 sent')
    const sent=scope==='sent'
    let folder='INBOX'
    if (sent) {
      const listing=await call('mcp__thunderbird__list_accounts',{})
      folder=listing?.accounts?.find(x=>x.account_id===account)?.sent_folder
      check(folder && folder.toUpperCase()!=='INBOX','无法确认当前账号的已发送目录，请检查 Thunderbird 配置')
    }
    const filter=contact ? (sent?{recipient:contact}:{sender:contact}) : {subject:id}
    if (a.until) filter.until=a.until
    const page=await call('mcp__thunderbird__search_live_email',{account,folder,limit:40,...filter})
    check(page?.account===account && page.folder===folder && Array.isArray(page.results),'往来搜索返回了错误的账号或文件夹')
    truncated=!!page.truncated || !!page.diagnostics?.warnings?.length
    const parents=new Set(job.parents?.[index-1] || [])
    for (const h of page.results) {
      const mid=normalizeMessageId(h.message_id)
      if (!mid || !h.reference || (h.folder && h.folder!==folder) || (h.account && h.account!==account)) continue
      const participants=addresses(sent?[h.to,h.cc].join(' '):h.from)
      if (contact && !participants.has(contact)) continue
      const inThread=parents.has(mid) || threadIds(h).includes(anchor.mid)
      if (!linked.has(mid) && !inThread && !subjectHasId(h.subject,id)) continue
      rows.push({mid,folder,reference:h.reference,subject:h.subject || '',date:h.date?.slice(0,10),
        contact:contact || [...participants].find(x=>known.has(x)) || '',direction:sent?'outbound':'inbound',
        round:linked.get(mid)?.round,match:linked.has(mid)?'稿件关联':inThread?'邮件回复链':'完整稿号'})
    }
  }
  const candidates=rows.filter(m=>!excluded.has(m.mid) && !subjectConflict(m.subject,id,ids) &&
    m.subject.toLowerCase().includes(keyword))
  const matches=await allowedSources(root,id,candidates)
  matches.sort((x,y)=>String(y.date || '').localeCompare(String(x.date || '')))
  const unique=[...new Map(matches.map(m=>[m.mid,m])).values()]
  return {rows:unique.slice(0,6),truncated:truncated || unique.length>6}
}
