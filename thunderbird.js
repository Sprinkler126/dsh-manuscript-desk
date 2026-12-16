import { normalizeMessageId } from './ops.js'
import { check } from './workflow.js'

export function hostTools(ctx) {
  const getTools = () => (ctx.tools ?? ctx.get?.('tools'))
  /** Invoke a registered tool (MCP or local) directly from the host route. */
  return async (name, args) => {
    const tools = getTools()
    const def = tools?.get?.(name)
    if (!def || typeof def.execute !== 'function') {
      throw new Error(`工具不可用：${name}（请确认 thunderbird MCP 已连接）`)
    }
    const value = await def.execute(args, { signal: AbortSignal.timeout(180000) })
    if (value?.isError) throw new Error(value.content?.find(b=>b.type==='text')?.text || name+' 执行失败')
    // MCP tools return { content: [{ type: 'text', text: <JSON> }], structuredContent? }
    if (value?.structuredContent != null) return value.structuredContent
    if (Array.isArray(value?.content)) {
      const tx = value.content.find(b => b && b.type === 'text')?.text
      if (typeof tx === 'string') {
        try { return JSON.parse(tx) } catch { return tx }
      }
    }
    return value
  }
}

// Host-visible MCP tools only. The scheduled assistant runs in a different session.
export function addresses(header) {
  const value=String(header || '').toLowerCase().replace(/\bmailto:/g,'')
  // Ignore quoted display names. Keep apostrophes and plus tags in mailbox names.
  const raw=value.replace(/"(?:[^"\\]|\\.)*"\s*(?=<)/g,'')
  return new Set(raw.match(/[^\s,;<>":()@]+@[^\s,;<>":()@]+/g) || [])
}

export function subjectTokens(subject) {
  return new Set(String(subject || '').toLowerCase().match(/[a-z0-9]+(?:[._-][a-z0-9]+)*/g) || [])
}

export function subjectHasId(subject,id) {
  return subjectTokens(subject).has(id.toLowerCase())
}

// Refuse conflicting IDs and prefix-only matches (e.g. J-10 vs J-100 or J-10.R1).
export function subjectConflict(subject,id,ids) {
  const wanted=id.toLowerCase()
  const tokens=subjectTokens(subject)
  if (ids.some(other=>other!==id && /\d/.test(other) && tokens.has(other.toLowerCase()))) return true
  if (!/\d/.test(wanted) || tokens.has(wanted)) return false
  return [...tokens].some(t=>t.startsWith(wanted))
}

// IMAP returns newest UIDs, which need not be ordered by the Date header.
// Split both halves of a truncated search. A single day cannot be split further.
export async function readFolder(call, account, folder, errors, window=null) {
  const windows = [window || {}]
  const headers = new Map()
  let expected
  for (let i=0; windows.length && i<15; i++) {
    const range = windows.shift()
    let page
    try {
      page = await call('mcp__thunderbird__search_live_email',{account,folder,limit:100,...range})
      if (!Array.isArray(page?.results)) throw new Error('缺少 results 列表')
      if (window && (page.account!==account || page.folder!==folder ||
          page.results.some(m=>(m.account_id && m.account_id!==account) || (m.folder && m.folder!==folder))))
        throw new Error('未核实收件箱账号和目录')
      if ((page.account && page.account!==account) || (page.folder && page.folder!==folder))
        throw new Error('返回的邮箱账号或文件夹不匹配')
    } catch (e) {
      if (!i) throw e
      errors.push(folder+' 分段读取失败：'+e.message)
      continue
    }
    if (!i) expected=page.matched
    for (const warning of page.diagnostics?.warnings || []) errors.push(folder+'：'+warning)
    for (const mail of page.results) headers.set(mail.uid ?? mail.reference ?? (window ? mail : mail.message_id ?? mail),mail)
    if (!page.truncated && !(page.matched>page.results.length)) continue
    const dates = page.results.map(m=>m.date?.slice(0,10)).filter(d=>Number.isFinite(Date.parse(d))).sort()
    let pivot = dates[Math.floor(dates.length/2)]
    if (pivot && range.until && pivot>=range.until) pivot=new Date(Date.parse(range.until)-86400000).toISOString().slice(0,10)
    if (!pivot || (range.since && pivot<range.since)) {
      errors.push(folder+' 单日超过 100 封或缺少可分段日期，结果可能不完整')
      continue
    }
    const next = new Date(Date.parse(pivot)+86400000).toISOString().slice(0,10)
    windows.push({...range,until:pivot},{...range,since:next})
  }
  if (windows.length || headers.size<expected) errors.push(folder+' 未完整读取，已取 '+headers.size+' 封，匹配 '+(expected ?? '未知'))
  return [...headers.values()]
}

// A bare manuscript ID must never turn a system mailbox into a manuscript.
export function flatFolderAllowed(id,prefix) {
  return !/^(inbox|sent|sent mail|sent items|drafts|trash|deleted items|junk|spam|archives?|outbox|all mail)$/i.test(id)
    && !id.includes('/') && !id.startsWith(prefix+'.')
}

// Resolve known Message-IDs without enumerating a busy inbox.
export async function locateMail(call,account,id,m,cache=new Map(),strict=false) {
  check(m.folder,'缺少邮件文件夹，请先同步')
  const subject=m.subject || ''
  const key=subject.toLowerCase().includes(id.toLowerCase()) ? id : subject.slice(0,100)
  const date=/^\d{4}-\d{2}-\d{2}$/.test(m.date) ? {since:m.date,until:m.date} : null
  const filters=[]
  if (key) filters.push({subject:key})
  if (date) filters.push(date)
  if (key && date) filters.push({...date,subject:subject.slice(0,100)})
  check(filters.length,'缺少可用于定位的邮件主题和日期，请同步邮件')
  for (const filter of filters) {
    const params={account,folder:m.folder,limit:100,...filter}
    const cacheKey=JSON.stringify(params)
    if (!cache.has(cacheKey)) {
      const page=await call('mcp__thunderbird__search_live_email',params)
      check(page?.account===account && page.folder===m.folder && Array.isArray(page.results),'邮箱搜索返回的账号或目录不匹配')
      if (strict && (page.truncated || page.diagnostics?.warnings?.length || page.matched>page.results.length)) continue
      cache.set(cacheKey,page.results)
    }
    const hits=cache.get(cacheKey).filter(h=>normalizeMessageId(h.message_id)===m.mid)
    check(hits.length<=1,'同一目录存在重复 Message-ID，请核对：'+subject)
    if (hits[0]?.reference) return hits[0]
  }
  throw new Error('找不到对应 Message-ID，请核对归属后同步：'+subject)
}

export async function ensureFolder(call,account,name) {
  const result=await call('mcp__thunderbird__create_folder',{account,name})
  check(result?.folder===name && typeof result.created==='boolean','Thunderbird 未确认目标目录 '+name)
  return result
}

export async function moveInbox(call,account,source,destination) {
  check(source.reference && typeof source.unread==='boolean','无法核对原邮件或已读状态')
  const moved=await call('mcp__thunderbird__organize_emails',{
    references:[source.reference],action:'move',destination,dry_run:false,
  })
  const receipt=moved?.results?.[0]
  check(moved?.complete && receipt?.status==='completed' && receipt.reference===source.reference &&
    receipt.account_id===account && receipt.destination===destination && receipt.source==='INBOX',
    '移动未确认，请核对邮箱后同步：'+(receipt?.detail || source.message_id))
  try {
    const saved=await locateMail(call,account,destination,{folder:destination,mid:normalizeMessageId(source.message_id),
      subject:source.subject,date:source.date?.slice(0,10)},new Map(),true)
    check(saved.unread===source.unread,'已读状态与移动前不一致')
    return saved
  } catch(e) {
    throw new Error('已执行移动，请核对 '+destination+' 并同步，不要重试移动：'+e.message)
  }
}

export async function syncThunderbird(call, account, prefix, flatIds = null, apply = null) {
  const listing = await call('mcp__thunderbird__imap_list_folders', { account })
  if (listing?.account_id && listing.account_id!==account) throw new Error('Thunderbird 返回的账号与配置不一致')
  if (!Array.isArray(listing?.folders)) throw new Error('Thunderbird 未返回文件夹列表，请检查账号和 MCP 配置')
  check(!listing.truncated && !listing.diagnostics?.warnings?.length,'Thunderbird 文件夹列表可能不完整，请核对账号后重试')
  const available = listing.folders.map(f => typeof f === 'string' ? f : f?.folder)
  check(available.every(f=>typeof f==='string' && f),'Thunderbird 目录列表不完整')
  const folders = available
    .filter(f => f && (flatIds?.has(f) || f.startsWith(prefix + '.') || f.startsWith(prefix + '/')))
  const errors = []
  if (!folders.length && (!apply || !flatIds)) errors.push(flatIds ? '没有匹配的文件夹，请核对邮箱账号和稿号' : '没有匹配的文件夹，请检查账号和前缀 '+prefix)
  const verified=listing.account_id===account && !listing.folders.some(f=>f?.account_id && f.account_id!==account)
  let own = []
  try {
    const { accounts } = await call('mcp__thunderbird__list_accounts', {})
    const acc = accounts?.find(x => x.account_id === account)
    if (!acc?.from_email) throw new Error('没有找到发件地址')
    own = [acc.from_email,...(acc.aliases || [])].map(s => s.trim().toLowerCase())
  } catch (e) {
    errors.push('邮件方向按收件处理：'+e.message)
  }

  const entries = []
  for (const folder of folders) {
    try {
      const headers = await readFolder(call,account,folder,errors)
      const emails = headers.map(({message_id,subject,date,from,to,cc}) => {
        const senders = addresses(from)
        const direction = own.some(addr => senders.has(addr)) ? 'outbound' : 'inbound'
        return {message_id,subject,date,from,to,cc,direction}
      })
      entries.push({folder, emails, manuscript_id:flatIds?.has(folder) ? folder : undefined})
    } catch (e) {
      errors.push('搜索 '+folder+' 失败：'+e.message)
    }
  }
  if (folders.length && !entries.length) throw new Error(errors.join('；'))
  const result = apply ? await apply(entries,errors.length===0,available,verified ? account : null)
    : await call('ms_sync_folders',{folders:entries,folder_prefix:prefix})
  return {...result, errors:[...(result.errors || []),...errors], folders}
}
