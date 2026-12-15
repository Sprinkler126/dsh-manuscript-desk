/**
 * Host-side HTTP API for the manuscript panel: /manuscript-desk/* JSON
 * routes over the shared ops module, mirroring the taskboard route style.
 * Reads are always safe; writes are limited to status/due/notes and email
 * attach/detach — the same mutations the model tools expose.
 * @module dsh-manuscript-desk/routes
 */
import {
  DEFAULT_STATUSES,
  readManuscript,
  writeManuscript,
  listManuscripts,
  appendProgressLine,
  todayString,
  loadStatuses,
  loadAllStatuses,
  saveSettings,
  deleteManuscript,
} from './ops.js'

export const ROUTE_PREFIX = '/manuscript-desk'

const MAX_BODY_BYTES = 1024 * 1024

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(body)
}

function sendOk(res, value) { sendJson(res, 200, { ok: true, value }) }

function sendErr(res, status, code, message) {
  sendJson(res, status, { ok: false, error: { code, message } })
}

async function readBody(req, limit = MAX_BODY_BYTES) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.length
    if (total > limit) throw Object.assign(new Error('request body too large'), { statusCode: 413 })
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function parseJsonBody(raw) {
  if (!raw) return {}
  try { return JSON.parse(raw) } catch { throw Object.assign(new Error('invalid JSON body'), { statusCode: 400 }) }
}

function normalizeId(v) { return String(v ?? '').trim() }
function normalizeMessageId(v) {
  const raw = normalizeId(v)
  return raw === '' ? '' : (raw.startsWith('<') ? raw : `<${raw}>`)
}

/** Sanitize reviewer array from the panel; preserve nested emails when omitted. */
function normalizeReviewersInput(raw, existing) {
  if (!Array.isArray(raw)) return null
  const out = []
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i]
    if (!r || typeof r !== 'object') continue
    const name = normalizeId(r.name)
    const email = normalizeId(r.email)
    if (!name && !email) continue
    const prev = existing.find(x => (name && x.name === name) || (email && x.email === email)) || existing[i]
    out.push({
      name,
      affiliation: normalizeId(r.affiliation),
      email,
      status: normalizeId(r.status) || '邀请中',
      invited_date: normalizeId(r.invited_date),
      due_date: normalizeId(r.due_date),
      emails: Array.isArray(r.emails) ? r.emails : (prev && Array.isArray(prev.emails) ? prev.emails : []),
    })
  }
  return out
}

/** Default statuses shown as board columns (kept for backwards compatibility). */
export const BOARD_COLUMNS = DEFAULT_STATUSES

/** Register panel routes on ctx.webServer; returns the disposal. */
export function registerPanelRoutes(ctx, options) {
  const { root } = options
  const webServer = ctx.webServer
  if (webServer === undefined) {
    ctx.logger.warn('manuscript-desk: webServer unavailable; panel API disabled')
    return () => {}
  }
  const disposers = []
  const reg = (route) => disposers.push(webServer.register(route))

  const getTools = () => (ctx.tools ?? ctx.get?.('tools'))
  /** Invoke a registered tool (MCP or local) directly from the host route. */
  const callTool = async (name, args) => {
    const tools = getTools()
    const def = tools?.get?.(name)
    if (!def || typeof def.execute !== 'function') {
      throw new Error(`工具不可用：${name}（请确认 thunderbird MCP 已连接）`)
    }
    const value = await def.execute(args, { signal: AbortSignal.timeout(180000) })
    // MCP tools return { content: [{ type: 'text', text: <JSON> }], structuredContent? }
    if (value && typeof value === 'object' && Array.isArray(value.content)) {
      if (value.structuredContent !== undefined) return value.structuredContent
      const tx = value.content.find(b => b && b.type === 'text')?.text
      if (typeof tx === 'string') {
        try { return JSON.parse(tx) } catch { return tx }
      }
    }
    return value
  }

  // GET /manuscript-desk/board — full board snapshot (columns + rows).
  reg({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/board`,
    handler: async (_req, res) => {
      const rows = await listManuscripts(root)
      const configured = await loadStatuses(root)
      const extras = [...new Set(rows.map(r => r.status).filter(s => s && !configured.includes(s)))]
      const statuses = [...configured, ...extras]
      const columns = statuses.map(status => ({
        status,
        manuscripts: rows.filter(r => r.status === status),
      }))
      sendOk(res, { columns, rows, today: todayString(), statuses })
    },
  })

  // GET/POST /manuscript-desk/settings — customizable board statuses.
  reg({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/settings`,
    handler: async (req, res) => {
      if (req.method === 'GET') {
        return sendOk(res, { statuses: await loadStatuses(root) })
      }
      if (req.method !== 'POST') return sendErr(res, 405, 'method_not_allowed', 'GET or POST only')
      try {
        const a = parseJsonBody(await readBody(req))
        let statuses = Array.isArray(a.statuses)
          ? a.statuses.map(s => normalizeId(s)).filter(Boolean)
          : null
        if (!statuses || statuses.length === 0) {
          return sendErr(res, 400, 'bad_request', 'statuses must be a non-empty array')
        }
        statuses = [...new Set(statuses)]
        if (statuses.length > 30) return sendErr(res, 400, 'bad_request', 'too many statuses')
        // Rename migration: move manuscripts whose status matches a renamed stage.
        const renames = Array.isArray(a.renames)
          ? a.renames.filter(r => r && typeof r.from === 'string' && typeof r.to === 'string' && r.from !== r.to)
          : []
        // Removed-status migration: move manuscripts to a still-existing status.
        const migrationMap = new Map()
        const rawMigrations = Array.isArray(a.migrations) ? a.migrations : []
        for (const m of rawMigrations) {
          if (!m || typeof m.from !== 'string' || typeof m.to !== 'string') continue
          const from = normalizeId(m.from)
          const to = normalizeId(m.to)
          if (!from || !to || from === to) continue
          if (!statuses.includes(to)) {
            return sendErr(res, 400, 'bad_request', `迁移目标状态不存在：${to}`)
          }
          migrationMap.set(from, to)
        }
        const migrateStatus = async (from, to, label) => {
          const rows = await listManuscripts(root)
          for (const row of rows) {
            if (row.status !== from) continue
            try {
              const { meta, body, file } = await readManuscript(root, row.id)
              meta.status = to
              await writeManuscript(file, meta, appendProgressLine(body, `${todayString()} · ${label}：${from} → ${to}`))
            } catch { /* skip unreadable */ }
          }
        }
        for (const rename of renames) await migrateStatus(rename.from, rename.to, '状态重命名')
        for (const [from, to] of migrationMap) await migrateStatus(from, to, '删除状态迁移')
        await saveSettings(root, { statuses })
        return sendOk(res, { statuses })
      } catch (error) {
        const status = error?.statusCode ?? 500
        return sendErr(res, status, 'settings_failed', error instanceof Error ? error.message : String(error))
      }
    },
  })

  // GET /manuscript-desk/manuscripts/:id — one manuscript with emails and progress preview.
  reg({
    kind: 'prefix',
    path: `${ROUTE_PREFIX}/manuscripts`,
    handler: async (req, res) => {
      const target = new URL(req.url ?? '/', 'http://x')
      const parts = target.pathname.split('/').filter(Boolean)
      const id = parts[2]
      if (!id) return sendErr(res, 400, 'bad_request', 'missing manuscript id')
      try {
        const { meta, body } = await readManuscript(root, decodeURIComponent(id))
        sendOk(res, {
          manuscript_id: meta.manuscript_id || decodeURIComponent(id),
          title: meta.title || '',
          authors: meta.authors || '',
          status: meta.status || '',
          due: meta.due || '',
          journal: meta.journal || '',
          category: meta.category || '',
          tags: Array.isArray(meta.tags) ? meta.tags : [],
          reviewers: Array.isArray(meta.reviewers) ? meta.reviewers : [],
          emails: Array.isArray(meta.emails) ? meta.emails : [],
          body,
          body_preview: body.split('\n').slice(0, 40).join('\n'),
        })
      } catch {
        return sendErr(res, 404, 'not_found', `manuscript ${id} not found`)
      }
    },
  })

  // POST /manuscript-desk/manuscripts/:id — update status/due/note.
  reg({
    kind: 'prefix',
    path: `${ROUTE_PREFIX}/update`,
    handler: async (req, res) => {
      if (req.method !== 'POST') return sendErr(res, 405, 'method_not_allowed', 'POST only')
      const target = new URL(req.url ?? '/', 'http://x')
      const parts = target.pathname.split('/').filter(Boolean)
      const id = parts[2]
      if (!id) return sendErr(res, 400, 'bad_request', 'missing manuscript id')
      try {
        const raw = await readBody(req)
        const a = parseJsonBody(raw)
        const { meta, body, file } = await readManuscript(root, decodeURIComponent(id))
        const oldStatus = meta.status
        const statuses = await loadAllStatuses(root)
        let changed = false
        let reviewersChanged = false
        if (typeof a.status === 'string' && statuses.includes(a.status)) {
          if (meta.status !== a.status) { meta.status = a.status; changed = true }
        }
        if (typeof a.title === 'string' && a.title.trim() !== '') {
          if (meta.title !== a.title.trim()) { meta.title = a.title.trim(); changed = true }
        }
        if (typeof a.authors === 'string') {
          const v = a.authors.trim()
          if ((meta.authors || '') !== v) { meta.authors = v; changed = true }
        }
        if (a.due !== undefined) {
          const v = normalizeId(a.due)
          if ((meta.due || '') !== v) { meta.due = v; changed = true }
        }
        if (typeof a.journal === 'string') {
          const v = a.journal.trim()
          if ((meta.journal || '') !== v) { meta.journal = v; changed = true }
        }
        if (typeof a.category === 'string') {
          const v = a.category.trim()
          if ((meta.category || '') !== v) { meta.category = v; changed = true }
        }
        if (Array.isArray(a.reviewers)) {
          const next = normalizeReviewersInput(a.reviewers, Array.isArray(meta.reviewers) ? meta.reviewers : [])
          if (next) { meta.reviewers = next; reviewersChanged = true; changed = true }
        }
        if (a.tags !== undefined) {
          const tags = Array.isArray(a.tags)
            ? a.tags.map(t => normalizeId(t)).filter(Boolean)
            : (typeof a.tags === 'string'
                ? a.tags.split(/[,，;；]/).map(t => t.trim()).filter(Boolean)
                : null)
          if (tags !== null) {
            // keep the internal `manuscript` marker
            const merged = new Set(['manuscript', ...tags])
            meta.tags = [...merged]
            changed = true
          }
        }
        const note = normalizeId(a.note)
        if (!changed && !note) return sendErr(res, 400, 'bad_request', '没有可更新的字段（status / due / tags / reviewers / note 至少提供一个）')
        const line = note || (meta.status !== oldStatus
          ? `状态更新：${oldStatus} → ${meta.status}`
          : (reviewersChanged
              ? `审稿人更新：${(meta.reviewers ?? []).map(r => r.name || r.email).join('、') || '—'}`
              : `元数据更新（标签：${(meta.tags ?? []).filter(t => t !== 'manuscript').join('/') || '—'}）`))
        await writeManuscript(file, meta, appendProgressLine(body, `${todayString()} · ${line}`))
        sendOk(res, {
          manuscript_id: meta.manuscript_id,
          status: meta.status,
          due: meta.due || '',
          journal: meta.journal || '',
          category: meta.category || '',
          tags: Array.isArray(meta.tags) ? meta.tags : [],
        })
      } catch (error) {
        const status = error?.statusCode ?? 500
        return sendErr(res, status, 'update_failed', error instanceof Error ? error.message : String(error))
      }
    },
  })

  // POST /manuscript-desk/delete — permanently remove one manuscript note.
  reg({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/delete`,
    handler: async (req, res) => {
      if (req.method !== 'POST') return sendErr(res, 405, 'method_not_allowed', 'POST only')
      try {
        const a = parseJsonBody(await readBody(req))
        const id = normalizeId(a.manuscript_id)
        if (!id) return sendErr(res, 400, 'bad_request', 'manuscript_id 必填')
        const result = await deleteManuscript(root, id)
        return sendOk(res, { manuscript_id: result.manuscript_id })
      } catch (error) {
        const status = error?.statusCode ?? 500
        return sendErr(res, status, 'delete_failed', error instanceof Error ? error.message : String(error))
      }
    },
  })

  // POST /manuscript-desk/new — create a manuscript and its Thunderbird folder.
  reg({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/new`,
    handler: async (req, res) => {
      if (req.method !== 'POST') return sendErr(res, 405, 'method_not_allowed', 'POST only')
      try {
        const a = parseJsonBody(await readBody(req))
        const id = normalizeId(a.manuscript_id)
        const title = normalizeId(a.title)
        if (!id || !title) return sendErr(res, 400, 'bad_request', 'manuscript_id 和 title 必填')
        // Reject duplicates early for a clear message.
        try {
          await readManuscript(root, id)
          return sendErr(res, 409, 'already_exists', `稿件 ${id} 已存在`)
        } catch { /* not found: ok */ }

        const statuses = await loadStatuses(root)
        const created = await callTool('ms_new', {
          manuscript_id: id,
          title,
          authors: normalizeId(a.authors),
          due: normalizeId(a.due),
          status: statuses.includes(a.status) ? a.status : (statuses[0] || '初审'),
          journal: normalizeId(a.journal),
          category: normalizeId(a.category),
          tags: normalizeId(a.tags),
        })

        // Best-effort: create the manuscript's Thunderbird folder.
        const prefix = options.folderPrefix || 'Manuscripts'
        const folderName = `${prefix}.${id}`
        let folderCreated = false
        let folderWarning = null
        try {
          await callTool('mcp__thunderbird__create_folder', { name: folderName, account: options.account || 'account1' })
          folderCreated = true
        } catch (e) {
          folderWarning = `Thunderbird 文件夹 ${folderName} 创建失败：${e instanceof Error ? e.message : String(e)}`
        }

        return sendOk(res, {
          manuscript_id: id,
          file: created?.file,
          folder: folderName,
          folder_created: folderCreated,
          warning: folderWarning,
        })
      } catch (error) {
        return sendErr(res, 500, 'create_failed', error instanceof Error ? error.message : String(error))
      }
    },
  })

  // POST /manuscript-desk/attach — attach an email to a manuscript.
  reg({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/attach`,
    handler: async (req, res) => {
      if (req.method !== 'POST') return sendErr(res, 405, 'method_not_allowed', 'POST only')
      try {
        const a = parseJsonBody(await readBody(req))
        const id = normalizeId(a.manuscript_id)
        const mid = normalizeMessageId(a.message_id)
        const folder = normalizeId(a.folder)
        if (!id || !mid || !folder) return sendErr(res, 400, 'bad_request', 'manuscript_id, message_id, folder required')
        const { meta, body, file } = await readManuscript(root, id)
        if (!Array.isArray(meta.emails)) meta.emails = []
        const dup = meta.emails.some(e => (e.id || '') === mid && (e.folder || '') === folder)
        if (!dup) {
          meta.emails.push({
            id: mid,
            folder,
            subject: normalizeId(a.subject),
            date: normalizeId(a.date) || todayString(),
            direction: a.direction === 'outbound' ? 'outbound' : 'inbound',
          })
          const subject = normalizeId(a.subject) || mid
          await writeManuscript(file, meta, appendProgressLine(body, `${todayString()} · 关联邮件：${subject}`))
        }
        return sendOk(res, { manuscript_id: id, email_count: meta.emails.length })
      } catch (error) {
        return sendErr(res, 404, 'attach_failed', error instanceof Error ? error.message : String(error))
      }
    },
  })

  // POST /manuscript-desk/detach — remove an email association.
  reg({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/detach`,
    handler: async (req, res) => {
      if (req.method !== 'POST') return sendErr(res, 405, 'method_not_allowed', 'POST only')
      try {
        const a = parseJsonBody(await readBody(req))
        const id = normalizeId(a.manuscript_id)
        const mid = normalizeMessageId(a.message_id)
        const { meta, body, file } = await readManuscript(root, id)
        if (!Array.isArray(meta.emails)) meta.emails = []
        const before = meta.emails.length
        meta.emails = meta.emails.filter(e => (e.id || '') !== mid)
        const removed = meta.emails.length < before
        if (removed) {
          await writeManuscript(file, meta, appendProgressLine(body, `${todayString()} · 移除邮件关联：${mid}`))
        }
        return sendOk(res, { manuscript_id: id, removed, email_count: meta.emails.length })
      } catch (error) {
        return sendErr(res, 404, 'detach_failed', error instanceof Error ? error.message : String(error))
      }
    },
  })

  // POST /manuscript-desk/sync — scan Thunderbird Manuscripts.* folders and sync mails.
  reg({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/sync`,
    handler: async (req, res) => {
      if (req.method !== 'POST') return sendErr(res, 405, 'method_not_allowed', 'POST only')
      try {
        const a = parseJsonBody(await readBody(req))
        const account = normalizeId(a.account) || options.account || 'account1'
        const prefix = normalizeId(a.folder_prefix) || options.folderPrefix || 'Manuscripts'

        const listResp = await callTool('mcp__thunderbird__imap_list_folders', { account })
        const allFolders = Array.isArray(listResp?.folders)
          ? listResp.folders.map(f => (typeof f === 'string' ? f : f?.folder)).filter(Boolean)
          : []
        const targetFolders = allFolders.filter(f => f.startsWith(`${prefix}.`) || f.startsWith(`${prefix}/`))

        // Best-effort own-address lookup to tag outbound mail.
        let own = []
        try {
          const accs = await callTool('mcp__thunderbird__list_accounts', {})
          const acc = Array.isArray(accs?.accounts) ? accs.accounts.find(x => x.account_id === account) : null
          if (acc) {
            own = [acc.from_email, ...(Array.isArray(acc.aliases) ? acc.aliases : [])]
              .filter(Boolean).map(s => String(s).toLowerCase())
          }
        } catch { /* optional */ }

        const folderEntries = []
        const errors = []
        for (const folder of targetFolders) {
          try {
            const sr = await callTool('mcp__thunderbird__search_live_email', { account, folder, limit: 100 })
            const results = Array.isArray(sr?.results) ? sr.results : []
            folderEntries.push({
              folder,
              emails: results.map(r => ({
                message_id: r.message_id,
                subject: r.subject,
                date: r.date,
                direction: own.some(addr => String(r.from || '').toLowerCase().includes(addr)) ? 'outbound' : 'inbound',
                from: r.from || '',
                to: r.to || '',
                cc: r.cc || '',
              })),
            })
          } catch (e) {
            errors.push(`搜索 ${folder} 失败：${e instanceof Error ? e.message : String(e)}`)
          }
        }

        const tools = getTools()
        const syncDef = tools?.get?.('ms_sync_folders')
        if (!syncDef || typeof syncDef.execute !== 'function') {
          return sendErr(res, 500, 'sync_unavailable', 'ms_sync_folders 工具不可用')
        }
        const result = await syncDef.execute({ folders: folderEntries }, { signal: AbortSignal.timeout(60000) })
        return sendOk(res, {
          ...result,
          errors: [...(Array.isArray(result?.errors) ? result.errors : []), ...errors],
          folders: targetFolders,
        })
      } catch (error) {
        return sendErr(res, 500, 'sync_failed', error instanceof Error ? error.message : String(error))
      }
    },
  })

  return () => { for (const dispose of disposers) dispose() }
}
