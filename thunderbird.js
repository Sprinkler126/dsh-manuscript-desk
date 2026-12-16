// Host-visible MCP tools only. The scheduled assistant runs in a different session.
export function addresses(header) {
  return new Set(String(header || '').toLowerCase().match(/[^\s,;<>"]+@[^\s,;<>"]+/g) || [])
}

// IMAP returns newest UIDs, which need not be ordered by the Date header.
// Split both halves of a truncated search. A single day cannot be split further.
async function readFolder(call, account, folder, errors) {
  const windows = [{}]
  const headers = new Map()
  let expected
  for (let i=0; windows.length && i<15; i++) {
    const range = windows.shift()
    let page
    try {
      page = await call('mcp__thunderbird__search_live_email',{account,folder,limit:100,...range})
      if (!Array.isArray(page?.results)) throw new Error('缺少 results 列表')
      if ((page.account && page.account!==account) || (page.folder && page.folder!==folder))
        throw new Error('返回的邮箱账号或文件夹不匹配')
    } catch (e) {
      if (!i) throw e
      errors.push(folder+' 分段读取失败：'+e.message)
      continue
    }
    if (!i) expected=page.matched
    for (const warning of page.diagnostics?.warnings || []) errors.push(folder+'：'+warning)
    for (const mail of page.results) headers.set(mail.uid ?? mail.message_id ?? mail,mail)
    if (!page.truncated) continue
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

export async function syncThunderbird(call, account, prefix) {
  const listing = await call('mcp__thunderbird__imap_list_folders', { account })
  if (listing?.account_id && listing.account_id!==account) throw new Error('Thunderbird 返回的账号与配置不一致')
  if (!Array.isArray(listing?.folders)) throw new Error('Thunderbird 未返回文件夹列表，请检查账号和 MCP 配置')
  const folders = listing.folders.map(f => typeof f === 'string' ? f : f?.folder)
    .filter(f => f && (f.startsWith(prefix + '.') || f.startsWith(prefix + '/')))
  const errors = []
  if (!folders.length) errors.push('没有匹配的文件夹，请检查账号和前缀 '+prefix)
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
      entries.push({folder, emails})
    } catch (e) {
      errors.push('搜索 '+folder+' 失败：'+e.message)
    }
  }
  if (folders.length && !entries.length) throw new Error(errors.join('；'))
  const result = await call('ms_sync_folders',{folders:entries,folder_prefix:prefix})
  return {...result, errors:[...(result.errors || []),...errors], folders}
}
