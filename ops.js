import { enabled, plan } from './ae.js'
import { atomic, locked, optional, digest, conflict } from './storage.js'
/**
 * Vault operations shared by the agent tools and the HTTP panel routes.
 * File format: Markdown + YAML frontmatter (block style, recursive parser).
 *
 * Frontmatter schema (v2, adds reviewer level):
 *   type, manuscript_id, title, authors, status, due, journal, category,
 *   tags[] (string list), emails[] ({id,folder,subject,date,direction}),
 *   reviewers[] ({name, affiliation, email, status, invited_date, due_date,
 *                 emails[] same shape as manuscript-level emails}).
 * @module dsh-manuscript-desk/ops
 */
import { readFile, readdir, mkdir, unlink } from 'node:fs/promises'
import { join, resolve, sep, dirname } from 'node:path'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'

export const DEFAULT_STATUSES = ['初审', '外审', '返修', '终审', '录用', '退稿']
export const VALID_STATUSES = DEFAULT_STATUSES
export const REVIEWER_STATUSES = ['邀请中', '已接受', '已拒绝', '已回稿', '逾期']
const MANUSCRIPTS_DIR = 'Manuscripts'
const SETTINGS_FILE = 'settings.json'
const EMAIL_AUTOMATION_FILE = 'email-automation.json'

/** Read the vault settings (status list), falling back to defaults. */
export async function loadSettings(root) {
  const raw = await optional(join(root, SETTINGS_FILE), '{}')
  const data = JSON.parse(raw)
  const statuses = data.statuses ?? DEFAULT_STATUSES
  if (!Array.isArray(statuses) || !statuses.length || statuses.some(x => typeof x !== 'string' || !x.trim()))
    throw new Error('settings.json 中的状态列表无效')
  const closed = data.closed ?? statuses.filter(x => isClosedStatus(x))
  if (!Array.isArray(closed)) throw new Error('结稿状态配置无效')
  return { statuses: [...new Set(statuses)], closed, revision: digest(raw) }
}

export async function saveSettings(root, settings) {
  await mkdir(root, { recursive: true })
  const { statuses, closed } = settings
  await atomic(join(root, SETTINGS_FILE), JSON.stringify({ statuses, closed }, null, 2) + '\n')
}

/** Configured board stages, in display order. */
export async function loadStatuses(root) {
  return (await loadSettings(root)).statuses
}

/** Configured statuses plus any legacy status still present on a manuscript. */
export async function loadAllStatuses(root) {
  const configured = await loadStatuses(root)
  const rows = await listManuscripts(root)
  return [...new Set([...configured, ...rows.map(r => r.status).filter(Boolean)])]
}

function expandHome(p) {
  if (p === '~') return homedir()
  if (p.startsWith('~/') || p.startsWith('~\\')) return join(homedir(), p.slice(2))
  return p
}

export function resolveDeskOptions(config) {
  const configuredRoot = typeof config?.root === 'string' && config.root.trim() !== '' ? config.root.trim() : ''
  const envRoot = typeof process.env.DSH_MANUSCRIPT_DESK_ROOT === 'string' ? process.env.DSH_MANUSCRIPT_DESK_ROOT.trim() : ''
  const configuredAccount = typeof config?.account === 'string' && config.account.trim() !== '' ? config.account.trim() : ''
  const envAccount = typeof process.env.DSH_MANUSCRIPT_DESK_ACCOUNT === 'string' ? process.env.DSH_MANUSCRIPT_DESK_ACCOUNT.trim() : ''
  const folderPrefix = typeof config?.folder_prefix === 'string' && config.folder_prefix.trim() !== '' ? config.folder_prefix.trim() : 'Manuscripts'
  const root = resolve(expandHome(configuredRoot || envRoot || join(homedir(), 'Manuscript Desk')))
  const configuredSessionCwd = typeof config?.session_cwd === 'string' && config.session_cwd.trim() !== '' ? config.session_cwd.trim() : ''
  const sessionCwd = configuredSessionCwd ? resolve(expandHome(configuredSessionCwd)) : dirname(root)
  const configuredPreset = typeof config?.agent_preset === 'string' && config.agent_preset.trim() !== '' ? config.agent_preset.trim() : 'standard'
  const configuredTime = typeof config?.email_time === 'string' && config.email_time.trim() !== '' ? config.email_time.trim() : '09:00'
  const configuredTimeZone = typeof config?.email_timezone === 'string' && config.email_timezone.trim() !== '' ? config.email_timezone.trim() : ''
  const lookbackRaw = Number(config?.email_lookback_hours)
  const emailLookbackHours = Number.isFinite(lookbackRaw) && lookbackRaw > 0
    ? Math.min(Math.max(Math.round(lookbackRaw), 1), 24 * 14)
    : 24
  return {
    root,
    account: configuredAccount || envAccount || 'account1',
    folderPrefix,
    flatFolders: config?.folder_mode === 'flat',
    autoFile: config?.folder_mode === 'flat' && config?.auto_file === true,
    sessionCwd,
    agentPreset: configuredPreset,
    emailTime: configuredTime,
    emailTimeZone: configuredTimeZone,
    emailLookbackHours,
    reportDir: join(root, '邮件整理'),
  }
}

/** Read persisted workbench automation state (task id, last chosen schedule). */
export async function loadEmailAutomation(root) {
  return JSON.parse(await optional(join(root, EMAIL_AUTOMATION_FILE), '{}'))
}

export async function saveEmailAutomation(root, state) {
  await mkdir(root, { recursive: true })
  await atomic(join(root, EMAIL_AUTOMATION_FILE), JSON.stringify(state, null, 2) + '\n', 'utf8')
}

// ── YAML: scalars ──────────────────────────────────────────────────────

function unquoteScalar(s) {
  if (!s) return s
  if (s.startsWith('"') && s.endsWith('"')) return JSON.parse(s)
  if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1).replaceAll("''","'")
  if (s === 'true') return true
  if (s === 'false') return false
  if (s === 'null' || s === '~') return null
  // Manuscript metadata is text. Do not turn values such as category "111"
  // into numbers; the board/editor expect strings.
  return s
}

function parseFlow(rest) {
  const t = rest.trim()
  if (t === '[]') return []
  if (t.startsWith('[') && t.endsWith(']')) {
    const inner = t.slice(1, -1).trim()
    return inner === '' ? [] : inner.split(',').map(x => unquoteScalar(x.trim())).filter(x => x !== '' && x !== null)
  }
  if (t.startsWith('{') && t.endsWith('}')) {
    const obj = {}
    for (const part of t.slice(1, -1).split(',')) {
      const at = part.indexOf(':')
      if (at < 0) continue
      obj[part.slice(0, at).trim()] = unquoteScalar(part.slice(at + 1).trim())
    }
    return obj
  }
  return unquoteScalar(t)
}

function quoteScalar(val) {
  if (typeof val === 'boolean' || typeof val === 'number') return String(val)
  if (val === null || val === undefined) return 'null'
  const s = String(val)
  if (!s || /[\r\t]/.test(s)) return JSON.stringify(s)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return JSON.stringify(s)
  // Quote strings that a YAML reader would otherwise interpret as numbers
  // or booleans (e.g. a category named "111").
  if (/^(?:true|false|null|~|-?(?:0|[1-9]\d*)(?:\.\d+)?)$/i.test(s)) return JSON.stringify(s)
  if (/[:#\[\]{},|>&*!'"@%`\\]/.test(s) || s.includes('\n') || s !== s.trim()) return JSON.stringify(s)
  return s
}

// ── YAML: block parser (supports 2-level nesting) ─────────────────────

/**
 * Parse block-style YAML from frontmatter.
 * Supports:
 *   key: scalar
 *   key: [flow list]
 *   key:            (block list of objects with optional nested block lists)
 *     - field: val
 *       field2: val
 *       nested:
 *         - subfield: val
 */
function parseYaml(text) {
  // Build a token list: each non-blank non-comment line with its indent and dash flag.
  const raw = text.split(/\r?\n/)
  const tokens = []
  for (const line of raw) {
    const stripped = line.trimEnd()
    const indent = stripped.search(/\S/)
    if (indent < 0) continue
    const content = stripped.trimStart()
    if (content.startsWith('#')) continue
    tokens.push({ indent, content, isList: content.startsWith('- ') || content === '-' })
  }

  let pos = 0

  function parseMapping(minIndent) {
    const result = {}
    while (pos < tokens.length) {
      const t = tokens[pos]
      if (t.indent < minIndent) break
      if (t.isList) break
      const m = t.content.match(/^([A-Za-z0-9_]+)\s*:\s*(.*)$/)
      if (!m) throw new Error('无法解析稿件字段')
      const key = m[1]
      const rest = m[2].trim()
      pos++
      if (rest !== '') {
        result[key] = parseFlow(rest)
      } else if (pos < tokens.length && tokens[pos].indent > minIndent) {
        if (tokens[pos].isList) result[key] = parseList(tokens[pos].indent)
        else result[key] = parseMapping(tokens[pos].indent)
      } else {
        result[key] = null
      }
    }
    return result
  }

  function parseList(listIndent) {
    const items = []
    while (pos < tokens.length) {
      const t = tokens[pos]
      if (!t.isList || t.indent !== listIndent) break
      pos++
      const restStr = t.content.replace(/^-\s*/, '').trim()
      const itemIndent = listIndent + 2
      if (restStr === '') {
        if (pos < tokens.length && tokens[pos].indent >= itemIndent && !tokens[pos].isList)
          items.push(parseMapping(itemIndent))
        else items.push(null)
        continue
      }
      const kv = restStr.match(/^([A-Za-z0-9_]+)\s*:\s*(.*)$/)
      if (!kv) { items.push(parseFlow(restStr)); continue }
      const item = {}
      const fk = kv[1], frest = kv[2].trim()
      if (frest !== '') {
        item[fk] = parseFlow(frest)
      } else if (pos < tokens.length && tokens[pos].indent >= itemIndent) {
        if (tokens[pos].isList) item[fk] = parseList(tokens[pos].indent)
        else item[fk] = parseMapping(tokens[pos].indent)
      } else {
        item[fk] = null
      }
      // read more fields for this item
      while (pos < tokens.length && !tokens[pos].isList && tokens[pos].indent >= itemIndent) {
        const ft = tokens[pos]
        const fm = ft.content.match(/^([A-Za-z0-9_]+)\s*:\s*(.*)$/)
        if (!fm) throw new Error('无法解析列表字段')
        pos++
        const ffk = fm[1], ffrest = fm[2].trim()
        if (ffrest !== '') {
          item[ffk] = parseFlow(ffrest)
        } else if (pos < tokens.length && tokens[pos].indent > ft.indent) {
          if (tokens[pos].isList) item[ffk] = parseList(tokens[pos].indent)
          else item[ffk] = parseMapping(tokens[pos].indent)
        } else {
          item[ffk] = null
        }
      }
      items.push(item)
    }
    return items
  }

  const result = parseMapping(0)
  if (pos !== tokens.length) throw new Error('稿件缩进不正确')
  return result
}

// ── YAML: block serializer ────────────────────────────────────────────

function dumpYaml(obj, indent = 0) {
  const pad = ' '.repeat(indent)
  const lines = []
  for (const [key, value] of Object.entries(obj)) {
    const prefix = pad + key + ':'
    if (!Array.isArray(value)) {
      if (value && typeof value === 'object') lines.push(prefix, dumpYaml(value, indent + 2))
      else lines.push(prefix + ' ' + quoteScalar(value))
      continue
    }
    if (!value.length) { lines.push(prefix + ' []'); continue }
    lines.push(prefix)
    for (const item of value) {
      if (item && typeof item === 'object') {
        const nested = dumpYaml(item, indent + 4)
        lines.push(pad + '  - ' + (nested.trimStart() || '{}'))
      } else lines.push(pad + '  - ' + quoteScalar(item))
    }
  }
  return lines.join('\n')
}

// ── frontmatter ────────────────────────────────────────────────────────

function parseFrontmatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match) throw new Error('稿件缺少有效的 YAML 文件头')
  return { meta: parseYaml(match[1]), body: match[2] }
}

function serializeFrontmatter(meta, body) {
  return `---\n${dumpYaml(meta)}\n---\n${body}`
}

// ── vault helpers ──────────────────────────────────────────────────────

function manuscriptDir(root) { return join(root, MANUSCRIPTS_DIR) }

export async function ensureDir(root) {
  const dir = manuscriptDir(root)
  await mkdir(dir, { recursive: true })
  return dir
}

function normalizeReviewers(raw) {
  if (!Array.isArray(raw)) return []
  return raw.map((r, i) => {
    if (!r || typeof r !== 'object') throw new Error('审稿人条目应为对象')
    return {
      ...r,
      reviewer_id: r.reviewer_id || digest(JSON.stringify([r.name, r.email, i])).slice(0, 20),
      name: r.name || '',
      affiliation: r.affiliation || '',
      email: r.email || '',
      status: r.status || '邀请中',
      invited_date: r.invited_date || '',
      due_date: r.due_date || '',
      emails: Array.isArray(r.emails) ? r.emails : [],
    }
  }).filter(Boolean)
}

const revisions = new WeakMap()
export const revision = meta => revisions.get(meta)
export function validateId(id) {
  if (!id || /[\\/:*?"<>|\x00-\x1f]/.test(id)) throw Object.assign(new Error('稿号无效'), { statusCode: 400 })
}
export async function readManuscript(root, id) {
  validateId(id)
  const file = join(manuscriptDir(root), `${id}.md`)
  const text = await readFile(file, 'utf8')
  const { meta, body } = parseFrontmatter(text)
  if (meta.type !== 'manuscript') throw new Error('非稿件笔记')
  for (const k of ['reviewers','rounds','emails','tags']) {
    if (meta[k] != null && !Array.isArray(meta[k])) throw new Error(k+' 应为列表')
  }
  revisions.set(meta, digest(text))
  meta.emails = Array.isArray(meta.emails) ? meta.emails : []
  meta.reviewers = normalizeReviewers(meta.reviewers)
  for (const round of meta.rounds || []) {
    if (Array.isArray(round.reviewers) && round.reviewers.some(r => !r.reviewer_id))
      round.reviewers = normalizeReviewers(round.reviewers)
  }
  meta.tags = Array.isArray(meta.tags) ? meta.tags : []
  return { meta, body, file }
}

export async function writeManuscript(file, meta, body, create = false) {
  await locked(file, async () => {
    const current = await optional(file, null)
    if (revision(meta) !== undefined && (current === null || digest(current) !== revision(meta))) throw conflict()
    if (create && current !== null) throw conflict()
    // Only refresh the exact four-line overview emitted by ms_new.
    const overview = /(^## 概览\r?\n\r?\n- 稿号：`[^`\r\n]+`\r?\n)- 状态：[^\r\n]*\r?\n- 截止：[^\r\n]*\r?\n- 作者：[^\r\n]*/m
    const clean = value => String(value).replace(/[\r\n]+/g,' ')
    const updated = body.replace(overview, (_,head) => head + '- 状态：'+clean(meta.status)+
      '\n- 截止：'+clean(meta.due || '待定')+'\n- 作者：'+clean(meta.authors || '待填'))
    const next = serializeFrontmatter(meta, updated)
    await atomic(file, next)
    revisions.set(meta, digest(next))
  })
}

/** Permanently remove one manuscript note. Thunderbird emails are untouched. */
export async function deleteManuscript(root, id) {
  const safeId = String(id ?? '').trim()
  if (!safeId || /[\\/]/.test(safeId)) {
    throw Object.assign(new Error('稿号无效'), { statusCode: 400 })
  }
  const dir = resolve(manuscriptDir(root))
  const file = resolve(dir, `${safeId}.md`)
  if (!file.startsWith(dir + sep)) {
    throw Object.assign(new Error('稿号无效'), { statusCode: 400 })
  }
  let ms
  try {
    ms = await readManuscript(root, safeId)
  } catch (e) {
    if (e && e.code === 'ENOENT') {
      throw Object.assign(new Error(`稿件 ${safeId} 不存在`), { statusCode: 404 })
    }
    throw e
  }
  if (ms.meta.type !== 'manuscript') {
    throw Object.assign(new Error(`稿件 ${safeId} 不存在`), { statusCode: 404 })
  }
  await locked(file, async () => {
    if (digest(await readFile(file, 'utf8')) !== revision(ms.meta)) throw conflict()
    await unlink(file)
  })
  return { manuscript_id: ms.meta.manuscript_id || safeId, file }
}

export function reviewOverdue(r,today) {
  return r.status === '逾期' || !!(r.status === '已接受' && r.due_date && r.due_date < today)
}

export async function manuscriptIds(root) {
  const dir = manuscriptDir(root)
  if (!existsSync(dir)) return []
  return (await readdir(dir)).filter(name=>name.endsWith('.md')).map(name=>name.slice(0,-3))
}

export function reminderDays(value) {
  if (!['string','number'].includes(typeof value) || !/^(?:-1|0|[1-9]\d*)$/.test(String(value)) || +value>36500) {
    throw Object.assign(new Error('提醒周期请输入 -1 到 36500 之间的整数'),{statusCode:400})
  }
  return Number(value)
}

// Anchor the recurrence to the setting date, independent of round changes and unrelated edits.
export function manuscriptDates(meta, body, today=todayString()) {
  const recorded=meta.created || body.match(/^- (\d{4}-\d{2}-\d{2}) · 初稿录入。?\s*$/m)?.[1]
  const first=meta.rounds?.length ? meta.rounds[0].started : meta.started
  const created=recorded || first || ''
  const period=reminderDays(meta.reminder_days ?? -1)
  let next=''
  if (period>=0) {
    const start=Date.parse(meta.reminder_start)
    if (!Number.isFinite(start)) throw new Error('提醒周期缺少有效的起算日期')
    const step=(period+1)*86400000
    const n=Math.max(period===0?0:1,Math.ceil((Date.parse(today)-start)/step))
    next=new Date(start+n*step).toISOString().slice(0,10)
  }
  return {created,created_estimated:!!created && !recorded,reminder_days:period,reminder_start:meta.reminder_start || '',reminder_date:next}
}

export async function listManuscripts(root) {
  const today=todayString()
  return (await manuscriptDays(root,[today],today))[today]
}

// Read each manuscript once, even when the task strip spans several dates.
export async function manuscriptDays(root,dates,today=todayString()) {
  const { closed } = await loadSettings(root)
  const results=Object.fromEntries(dates.map(date=>[date,[]]))
  for (const id of await manuscriptIds(root)) {
    try {
      const { meta, body } = await readManuscript(root, id)
      if (meta.type === 'manuscript') {
        const reviewers = meta.reviewers
        const paused = closed.includes(meta.status) || ['返修','终审'].includes(meta.status)
        const manuscriptEmails = Array.isArray(meta.emails) ? meta.emails.length : 0
        const reviewerEmails = reviewers.reduce((n, r) => n + (Array.isArray(r.emails) ? r.emails.length : 0), 0)
        const asText = v => (v === null || v === undefined ? '' : String(v))
        const row={
          id, revision: revision(meta), closed: closed.includes(meta.status),
          round: (meta.rounds || []).length + 1,
          target: Number(meta.target || 2), decision: !!meta.decision,
          returned: !!(meta.response || meta.attachments), started: meta.started, decided: meta.decided,
          manuscript_id: asText(meta.manuscript_id || id),
          title: asText(meta.title),
          authors: asText(meta.authors),
          status: asText(meta.status),
          due: asText(meta.due),
          journal: asText(meta.journal),
          category: asText(meta.category),
          tags: Array.isArray(meta.tags) ? meta.tags.map(t => String(t)).filter(Boolean) : [],
          reviewer_count: reviewers.length,
          reviewer_summary: reviewers.map(r => ({
            reviewer_id: r.reviewer_id, name: r.name, email:r.email, withdrawn:r.withdrawn, invited_date: r.invited_date, submitted: r.submitted,
            status: r.status,
            due_date: r.due_date,
          })),
          email_count: manuscriptEmails + reviewerEmails,
        }
        for (const date of dates) {
          const fields=manuscriptDates(meta,body,date)
          if (date<today && fields.created>date) continue
          const now=date===today?Date.now():new Date(date+'T23:59:59.999').getTime()
          results[date].push({...row,...fields,
            ae:enabled(meta)?plan(meta,date,now):null,
            reviewer_overdue:paused?0:reviewers.filter(r=>reviewOverdue(r,date)).length})
        }
      }
    } catch (e) { throw new Error(id + ".md 读取失败：" + e.message) }
  }
  return results
}

export function normalizeMessageId(v) {
  let raw = String(v ?? '').trim()
  raw = raw.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  return raw === '' ? '' : (raw.startsWith('<') ? raw : `<${raw}>`)
}

/** Local calendar day (YYYY-MM-DD). Never use UTC here: China is UTC+8. */
export function todayString(d = new Date()) {
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Statuses that mean the manuscript is no longer in the active workflow. */
export function isClosedStatus(status) {
  return /^(已)?(录用|退稿|拒稿|结题|归档|撤稿|结稿)$/.test(String(status || ''))
}

/** IANA timezone of the host process, with a stable fallback. */
export function localTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'
  } catch {
    return 'Asia/Shanghai'
  }
}

export function appendProgressLine(body, line) {
  const trimmed = body.trimEnd()
  const section = '## 进度记录'
  const idx = trimmed.lastIndexOf(section)
  if (idx < 0) return trimmed + `\n\n${section}\n\n- ${line}\n`
  return trimmed + `\n- ${line}\n`
}
