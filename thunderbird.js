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

function subjectTokens(subject) {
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
export async function readFolder(call, account, folder, errors) {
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

// A bare manuscript ID must never turn a system mailbox into a manuscript.
export function flatFolderAllowed(id,prefix) {
  return !/^(inbox|sent|sent mail|sent items|drafts|trash|deleted items|junk|spam|archives?|outbox|all mail)$/i.test(id)
    && !id.includes('/') && !id.startsWith(prefix+'.')
}

export async function syncThunderbird(call, account, prefix, flatIds = null, apply = null) {
  const listing = await call('mcp__thunderbird__imap_list_folders', { account })
  if (listing?.account_id && listing.account_id!==account) throw new Error('Thunderbird 返回的账号与配置不一致')
  if (!Array.isArray(listing?.folders)) throw new Error('Thunderbird 未返回文件夹列表，请检查账号和 MCP 配置')
  const folders = listing.folders.map(f => typeof f === 'string' ? f : f?.folder)
    .filter(f => f && (flatIds?.has(f) || f.startsWith(prefix + '.') || f.startsWith(prefix + '/')))
  const errors = []
  if (!folders.length) errors.push(flatIds ? '没有匹配的文件夹，请核对邮箱账号和稿号' : '没有匹配的文件夹，请检查账号和前缀 '+prefix)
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
  const result = apply ? await apply(entries,errors.length===0)
    : await call('ms_sync_folders',{folders:entries,folder_prefix:prefix})
  return {...result, errors:[...(result.errors || []),...errors], folders}
}
