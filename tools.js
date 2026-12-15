/**
 * Model-facing manuscript tools, thin wrappers over ops.js so the HTTP
 * panel routes share one implementation with the agent tools.
 * @module dsh-manuscript-desk/tools
 */
import { join as pathJoin } from 'node:path'
import { existsSync } from 'node:fs'
import {
  DEFAULT_STATUSES,
  ensureDir,
  readManuscript,
  writeManuscript,
  listManuscripts,
  appendProgressLine,
  todayString,
  loadStatuses,
  loadAllStatuses,
} from './ops.js'

function textBlock(text) { return [{ type: 'text', text }] }
function normalizeId(v) { return String(v ?? '').trim() }
function normalizeMessageId(v) {
  let raw = normalizeId(v)
  // unescape HTML entities that may come from XML/attribute contexts
  raw = raw.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  return raw === '' ? '' : (raw.startsWith('<') ? raw : `<${raw}>`)
}

export function registerManuscriptTools(ctx, options) {
  const { root } = options
  const disposers = []
  const reg = (def) => disposers.push(ctx.tools.register(def))

  reg({
    name: 'ms_new',
    description: '新建一篇稿件笔记。自动生成文件并写入初始元数据。',
    parameters: {
      type: 'object',
      properties: {
        manuscript_id: { type: 'string', description: '稿号，如 MS-2026-001。需唯一，作为文件名。' },
        title: { type: 'string', description: '稿件标题。' },
        authors: { type: 'string', description: '作者，多位用分号分隔。' },
        due: { type: 'string', description: '初审截止日期，ISO 格式 YYYY-MM-DD。' },
        status: { type: 'string', description: `初始状态，默认"初审"。可选：${DEFAULT_STATUSES.join('/')}（可在工作台「状态管理」中自定义）。` },
        journal: { type: 'string', description: '期刊名。可选。' },
        category: { type: 'string', description: '稿件类别。可选。' },
        tags: { type: 'string', description: '标签，用逗号或分号分隔。可选。' },
      },
      required: ['manuscript_id', 'title'],
    },
    output: {
      schema: { type: 'object', properties: { manuscript_id: { type: 'string' }, file: { type: 'string' } }, required: ['manuscript_id', 'file'] },
      render(_a, v) { return textBlock(`稿件已创建：${v.manuscript_id}\n文件：${v.file}`) },
    },
    async execute(args) {
      const a = args ?? {}
      const id = normalizeId(a.manuscript_id)
      const title = normalizeId(a.title)
      if (!id) throw new Error('manuscript_id 必填')
      if (!title) throw new Error('title 必填')
      const statuses = await loadStatuses(root)
      const status = statuses.includes(a.status) ? a.status : (statuses[0] || DEFAULT_STATUSES[0])
      const dir = await ensureDir(root)
      const file = pathJoin(dir, `${id}.md`)
      if (existsSync(file)) throw new Error(`稿件 ${id} 已存在`)
      const extraTags = normalizeId(a.tags).split(/[,，;；]/).map(t => t.trim()).filter(Boolean)
      const meta = {
        type: 'manuscript',
        manuscript_id: id,
        title,
        authors: normalizeId(a.authors),
        status,
        due: normalizeId(a.due),
        journal: normalizeId(a.journal),
        category: normalizeId(a.category),
        reviewers: [],
        tags: [...new Set(['manuscript', ...extraTags.filter(t => t !== 'manuscript')])],
        emails: [],
      }
      const body = `\n# ${id} ${title}\n\n## 概览\n\n- 稿号：\`${id}\`\n- 状态：${status}\n- 截止：${meta.due || '待定'}\n- 作者：${meta.authors || '待填'}\n\n## 进度记录\n\n- ${todayString()} · 初稿录入。\n`
      await writeManuscript(file, meta, body)
      return { manuscript_id: id, file }
    },
  })

  reg({
    name: 'ms_list',
    description: '列出稿件库中的所有稿件，可按状态筛选。',
    parameters: {
      type: 'object',
      properties: {
        status: { type: 'string', description: `可选，按状态筛选。可选值：${DEFAULT_STATUSES.join('/')}（可在工作台「状态管理」中自定义）。空=全部。` },
        overdue_only: { type: 'boolean', description: '仅列出截止日期已过的稿件（today > due）。' },
      },
    },
    output: {
      schema: { type: 'array', items: { type: 'object' } },
      render(_a, value) {
        const rows = Array.isArray(value) ? value : []
        if (rows.length === 0) return textBlock('（无匹配稿件）')
        const lines = [
          '稿号 | 标题 | 状态 | 截止 | 邮件数',
          '--- | --- | --- | --- | ---',
          ...rows.map(r => `${r.manuscript_id} | ${r.title} | ${r.status} | ${r.due || '-'} | ${r.email_count}`),
        ]
        return textBlock(lines.join('\n'))
      },
    },
    async execute(args) {
      const a = args ?? {}
      let rows = await listManuscripts(root)
      if (a.status) rows = rows.filter(m => m.status === a.status)
      if (a.overdue_only === true) {
        const today = todayString()
        rows = rows.filter(m => m.due && m.due < today)
      }
      rows.sort((x, y) => (x.due || '9999').localeCompare(y.due || '9999'))
      return rows
    },
  })

  reg({
    name: 'ms_get',
    description: '读取一篇稿件的完整元数据，包括已关联邮件清单。',
    parameters: {
      type: 'object',
      properties: { manuscript_id: { type: 'string', description: '稿号。' } },
      required: ['manuscript_id'],
    },
    output: {
      schema: { type: 'object' },
      render(_a, v) {
        const reviewers = Array.isArray(v.reviewers)
          ? v.reviewers.map(r => typeof r === 'string' ? r : [r.name || r.email || '未命名', r.status].filter(Boolean).join(' / ')).join('; ') || '-'
          : '-'
        const rvEmailGroups = (Array.isArray(v.reviewers) ? v.reviewers : []).filter(r => Array.isArray(r.emails) && r.emails.length > 0)
        const rvEmailCount = rvEmailGroups.reduce((n, r) => n + r.emails.length, 0)
        const lines = [
          `# ${v.manuscript_id} ${v.title}`,
          `状态：${v.status}  截止：${v.due || '-'}`,
          `作者：${v.authors || '-'}`,
          v.journal ? `期刊：${v.journal}` : null,
          v.category ? `类别：${v.category}` : null,
          Array.isArray(v.tags) && v.tags.filter(t => t !== 'manuscript').length
            ? `标签：${v.tags.filter(t => t !== 'manuscript').join('、')}`
            : null,
          `审稿人：${reviewers}`,
          '',
          `## 已关联邮件（${v.emails.length + rvEmailCount}）`,
          `### 稿件往来（${v.emails.length}）`,
        ].filter(x => x !== null)
        for (const em of v.emails) {
          lines.push(`- [${em.date || '-'}] ${em.subject || em.id} (${em.direction || '-'})  id:${em.id}  folder:${em.folder}`)
        }
        for (const r of rvEmailGroups) {
          lines.push('', `### ${r.name || r.email || '审稿人'} 往来（${r.emails.length}）`)
          for (const em of r.emails) {
            lines.push(`- [${em.date || '-'}] ${em.subject || em.id} (${em.direction || '-'})  id:${em.id}  folder:${em.folder}`)
          }
        }
        return textBlock(lines.join('\n'))
      },
    },
    async execute(args) {
      const id = normalizeId(args?.manuscript_id)
      const { meta, body } = await readManuscript(root, id)
      const reviewers = Array.isArray(meta.reviewers) ? meta.reviewers : []
      const emails = Array.isArray(meta.emails) ? meta.emails : []
      const emailCount = emails.length + reviewers.reduce((n, r) => n + (Array.isArray(r.emails) ? r.emails.length : 0), 0)
      return {
        manuscript_id: meta.manuscript_id || id,
        title: meta.title || '',
        authors: meta.authors || '',
        status: meta.status || '',
        due: meta.due || '',
        journal: meta.journal || '',
        category: meta.category || '',
        tags: Array.isArray(meta.tags) ? meta.tags : [],
        reviewers,
        emails,
        email_count: emailCount,
        body_preview: body.split('\n').slice(0, 20).join('\n'),
      }
    },
  })

  reg({
    name: 'ms_update_status',
    description: `更新稿件状态和/或截止日期，并自动追加进度记录行。状态可选：${DEFAULT_STATUSES.join('/')}（可在工作台「状态管理」中自定义）。`,
    parameters: {
      type: 'object',
      properties: {
        manuscript_id: { type: 'string', description: '稿号。' },
        status: { type: 'string', description: `新状态。可选：${DEFAULT_STATUSES.join('/')}（可在工作台「状态管理」中自定义）。` },
        due: { type: 'string', description: '新截止日期，YYYY-MM-DD。可选。' },
        note: { type: 'string', description: '追加到进度记录的备注文字。可选。' },
      },
      required: ['manuscript_id'],
    },
    output: {
      schema: { type: 'object', properties: { manuscript_id: { type: 'string' }, status: { type: 'string' }, due: { type: 'string' } }, required: ['manuscript_id', 'status'] },
      render(_a, v) { return textBlock(`${v.manuscript_id} 状态已更新为「${v.status}」`) },
    },
    async execute(args) {
      const a = args ?? {}
      const id = normalizeId(a.manuscript_id)
      const { meta, body, file } = await readManuscript(root, id)
      const oldStatus = meta.status
      const statuses = await loadAllStatuses(root)
      let changed = false
      if (typeof a.status === 'string' && statuses.includes(a.status) && meta.status !== a.status) {
        meta.status = a.status; changed = true
      }
      const due = normalizeId(a.due)
      if (due) { meta.due = due; changed = true }
      const note = normalizeId(a.note)
      if (!changed && !note) throw new Error('至少需要提供 status、due 或 note 之一')
      const line = note || (meta.status !== oldStatus ? `状态更新：${oldStatus} → ${meta.status}` : '备注更新')
      await writeManuscript(file, meta, appendProgressLine(body, `${todayString()} · ${line}`))
      return { manuscript_id: id, status: meta.status, due: meta.due || '' }
    },
  })

  reg({
    name: 'ms_attach_email',
    description: '将一封邮件关联到稿件。通过 Message-ID + 文件夹路径标识邮件；自动去重。',
    parameters: {
      type: 'object',
      properties: {
        manuscript_id: { type: 'string', description: '稿号。' },
        message_id: { type: 'string', description: 'RFC 2822 Message-ID（含或不含角括号均可）。' },
        folder: { type: 'string', description: 'Thunderbird 文件夹路径，如 INBOX。' },
        subject: { type: 'string', description: '邮件主题，仅作为显示标签，不用于查找。' },
        date: { type: 'string', description: '邮件日期，YYYY-MM-DD。' },
        direction: { type: 'string', description: '"inbound"（收件）或 "outbound"（发件）。' },
      },
      required: ['manuscript_id', 'message_id', 'folder'],
    },
    output: {
      schema: { type: 'object', properties: { manuscript_id: { type: 'string' }, email_count: { type: 'number' } }, required: ['manuscript_id', 'email_count'] },
      render(_a, v) { return textBlock(`邮件已关联到 ${v.manuscript_id}，当前共 ${v.email_count} 封。`) },
    },
    async execute(args) {
      const a = args ?? {}
      const id = normalizeId(a.manuscript_id)
      const mid = normalizeMessageId(a.message_id)
      const folder = normalizeId(a.folder)
      if (!id || !mid || !folder) throw new Error('manuscript_id、message_id、folder 均必填')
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
      return { manuscript_id: id, email_count: meta.emails.length }
    },
  })

  reg({
    name: 'ms_detach_email',
    description: '从稿件中移除一封邮件的关联（按 Message-ID 匹配）。',
    parameters: {
      type: 'object',
      properties: {
        manuscript_id: { type: 'string', description: '稿号。' },
        message_id: { type: 'string', description: 'RFC 2822 Message-ID。' },
      },
      required: ['manuscript_id', 'message_id'],
    },
    output: {
      schema: { type: 'object', properties: { manuscript_id: { type: 'string' }, removed: { type: 'boolean' }, email_count: { type: 'number' } }, required: ['manuscript_id', 'removed', 'email_count'] },
      render(_a, v) {
        return textBlock(v.removed
          ? `已从 ${v.manuscript_id} 移除该邮件关联。当前 ${v.email_count} 封。`
          : `未找到该邮件关联（${v.manuscript_id}）。`)
      },
    },
    async execute(args) {
      const a = args ?? {}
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
      return { manuscript_id: id, removed, email_count: meta.emails.length }
    },
  })

  // ---- ms_sync_folders -------------------------------------------------------
  disposers.push(ctx.tools.register({
    name: 'ms_sync_folders',
    description: '把 Thunderbird 中每篇稿件对应的一层文件夹（如 Manuscripts.MS-2026-001）里的邮件批量挂载到稿件。邮件按收发地址自动聚类：from/to/cc 命中某位审稿人的邮箱 → 归到该审稿人的 emails；否则（包括自发自收、不属于具体审稿人的邮件）→ 归到稿件层的 emails。调用方先用 mcp__thunderbird__imap_list_folders 和 mcp__thunderbird__search_live_email 收集邮件头（含 from/to/cc），再通过 folders 参数传入；本工具负责去重、归类并写入稿件库，自身不访问网络或邮件。已关联的邮件自动跳过。',
    parameters: {
      type: 'object',
      properties: {
        folders: {
          type: 'array',
          description: '每个稿件文件夹一项。',
          items: {
            type: 'object',
            properties: {
              folder: { type: 'string', description: 'IMAP 文件夹路径，如 Manuscripts.MS-2026-001。' },
              manuscript_id: { type: 'string', description: '稿号；缺省时从文件夹名前缀后解析。' },
              emails: {
                type: 'array',
                description: '该文件夹内的邮件头列表（来自 search_live_email 的 results）。',
                // emails item schema continues below
                items: {
                  type: 'object',
                  properties: {
                    message_id: { type: 'string', description: 'RFC 2822 Message-ID。' },
                    subject: { type: 'string', description: '邮件主题。' },
                    date: { type: 'string', description: 'ISO 日期。' },
                    direction: { type: 'string', description: 'inbound 或 outbound，缺省 inbound。' },
                    from: { type: 'string', description: '发件人（含显示名与地址）。用于按审稿人邮箱自动归类。' },
                    to: { type: 'string', description: '收件人。用于按审稿人邮箱自动归类。' },
                    cc: { type: 'string', description: '抄送。用于按审稿人邮箱自动归类。' },
                  },
                  required: ['message_id'],
                },
              },
            },
            required: ['folder', 'emails'],
          },
        },
        folder_prefix: { type: 'string', description: '文件夹前缀，用于从文件夹名解析稿号，默认 Manuscripts。' },
        dry_run: { type: 'boolean', description: '仅预览，不写入文件。默认 false。' },
      },
      required: ['folders'],
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          scanned_folders: { type: 'number' },
          attached: { type: 'number' },
          skipped_dup: { type: 'number' },
          errors: { type: 'array', items: { type: 'string' } },
          details: { type: 'array', items: { type: 'object' } },
        },
        required: ['scanned_folders', 'attached', 'skipped_dup', 'errors', 'details'],
      },
      render(_a, v) {
        const lines = [
          `同步完成：扫描 ${v.scanned_folders} 个文件夹，新挂载 ${v.attached} 封，跳过重复 ${v.skipped_dup} 封`,
        ]
        for (const d of v.details) {
          lines.push(`  ${d.manuscript_id}${d.reviewer ? ' / ' + d.reviewer : ''}：+${d.attached} 封（共 ${d.total} 封）`)
        }
        if (v.errors.length > 0) {
          lines.push('错误：')
          for (const e of v.errors) lines.push(`  ⚠ ${e}`)
        }
        return textBlock(lines.join('\n'))
      },
    },
    async execute(args) {
      const a = args ?? {}
      const prefix = normalizeId(a.folder_prefix) || 'Manuscripts'
      const dryRun = a.dry_run === true
      const folderEntries = Array.isArray(a.folders) ? a.folders : []

      let totalAttached = 0
      let totalDup = 0
      const errors = []
      const details = []

      /** One-level folder convention: Manuscripts.MS-2026-001 (slash tolerated). */
      const parseManuscriptId = (folder, entry) => {
        const explicit = normalizeId(entry.manuscript_id)
        if (explicit) return explicit
        let rest = ''
        const dot = `${prefix}.`
        const slash = `${prefix}/`
        if (folder.startsWith(dot)) rest = folder.slice(dot.length)
        else if (folder.startsWith(slash)) rest = folder.slice(slash.length)
        else {
          const at = folder.indexOf(dot)
          if (at >= 0) rest = folder.slice(at + dot.length)
          else {
            const at2 = folder.indexOf(slash)
            if (at2 >= 0) rest = folder.slice(at2 + slash.length)
          }
        }
        return rest.split(/[./]/).filter(Boolean)[0] || ''
      }

      for (const entry of folderEntries) {
        const folder = normalizeId(entry.folder)
        const msId = parseManuscriptId(folder, entry)
        if (!folder || !msId) { errors.push(`invalid entry: ${JSON.stringify(entry)}`); continue }

        const emails = Array.isArray(entry.emails) ? entry.emails : []
        let attached = 0
        let dup = 0

        let msData
        try {
          msData = await readManuscript(root, msId)
        } catch {
          errors.push(`稿件 ${msId} 不存在，跳过（先建稿再同步）`)
          continue
        }
        const meta = dryRun ? structuredClone(msData.meta) : msData.meta
        const body = msData.body
        const file = msData.file
        if (!Array.isArray(meta.emails)) meta.emails = []
        if (!Array.isArray(meta.reviewers)) meta.reviewers = []

        // Reviewer classification by address: from/to/cc contains a reviewer email.
        const reviewersByEmail = meta.reviewers
          .filter(r => r && typeof r.email === 'string' && r.email.trim() !== '')
          .map(r => ({ rv: r, email: r.email.trim().toLowerCase() }))

        for (const em of emails) {
          const mid = normalizeMessageId(em.message_id ?? '')
          if (!mid) continue
          const rec = {
            id: mid,
            folder,
            subject: (em.subject ?? '').slice(0, 200),
            date: (em.date ?? '').slice(0, 10),
            direction: em.direction === 'outbound' ? 'outbound' : 'inbound',
          }
          const crowd = `${em.from ?? ''} ${em.to ?? ''} ${em.cc ?? ''}`.toLowerCase()
          const match = reviewersByEmail.find(x => x.email && crowd.includes(x.email))
          const rv = match ? match.rv : null

          if (rv) {
            if (!Array.isArray(rv.emails)) rv.emails = []
            if (rv.emails.some(e => (typeof e.id === 'string' ? e.id : '') === mid)) { dup++; continue }
            // move from manuscript-level / other reviewers to the matched reviewer
            meta.emails = meta.emails.filter(e => (typeof e.id === 'string' ? e.id : '') !== mid)
            for (const other of meta.reviewers) {
              if (other !== rv && Array.isArray(other.emails)) {
                other.emails = other.emails.filter(e => (typeof e.id === 'string' ? e.id : '') !== mid)
              }
            }
            rv.emails.push(rec)
            attached++
          } else {
            if (meta.emails.some(e => (typeof e.id === 'string' ? e.id : '') === mid)) { dup++; continue }
            // not tied to a specific reviewer (incl. self-sent mail): manuscript-level
            for (const other of meta.reviewers) {
              if (Array.isArray(other.emails)) {
                other.emails = other.emails.filter(e => (typeof e.id === 'string' ? e.id : '') !== mid)
              }
            }
            meta.emails.push(rec)
            attached++
          }
        }

        if (!dryRun && attached > 0) {
          const note = `文件夹同步：${folder} 新增 ${attached} 封`
          await writeManuscript(file, meta, appendProgressLine(body, `${todayString()} · ${note}`))
        }

        totalAttached += attached
        totalDup += dup
        const total = meta.emails.length + meta.reviewers.reduce((n, r) => n + (Array.isArray(r.emails) ? r.emails.length : 0), 0)
        details.push({
          manuscript_id: msId,
          folder,
          attached,
          dup,
          total,
        })
      }

      return {
        scanned_folders: folderEntries.length,
        attached: totalAttached,
        skipped_dup: totalDup,
        errors,
        details,
      }
    },
  }))

  return () => { for (const dispose of disposers) dispose() }
}
