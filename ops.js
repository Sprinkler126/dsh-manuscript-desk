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
import { readFile, writeFile, readdir, mkdir, unlink } from 'node:fs/promises'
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
  try {
    const raw = await readFile(join(root, SETTINGS_FILE), 'utf8')
    const s = JSON.parse(raw)
    const list = Array.isArray(s.statuses)
      ? s.statuses.map(x => String(x ?? '').trim()).filter(Boolean)
      : []
    return { statuses: list.length > 0 ? [...new Set(list)] : [...DEFAULT_STATUSES] }
  } catch {
    return { statuses: [...DEFAULT_STATUSES] }
  }
}

export async function saveSettings(root, settings) {
  await mkdir(root, { recursive: true })
  await writeFile(join(root, SETTINGS_FILE), JSON.stringify({ statuses: settings.statuses }, null, 2) + '\n', 'utf8')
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
  try {
    const raw = await readFile(join(root, EMAIL_AUTOMATION_FILE), 'utf8')
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export async function saveEmailAutomation(root, state) {
  await mkdir(root, { recursive: true })
  await writeFile(join(root, EMAIL_AUTOMATION_FILE), JSON.stringify(state, null, 2) + '\n', 'utf8')
}

// ── YAML: scalars ──────────────────────────────────────────────────────

function unquoteScalar(s) {
  if (!s) return s
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) return s.slice(1, -1)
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
      if (!m) { pos++; continue }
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
        if (!fm) { pos++; continue }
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

  return parseMapping(0)
}

// ── YAML: block serializer ────────────────────────────────────────────

function dumpYaml(obj, indent = 0) {
  const pad = ' '.repeat(indent)
  const lines = []
  for (const [key, val] of Object.entries(obj)) {
    if (val === null || val === undefined) {
      lines.push(`${pad}${key}: null`)
    } else if (Array.isArray(val)) {
      if (val.length === 0) {
        lines.push(`${pad}${key}: []`)
      } else if (val.every(v => typeof v !== 'object' || v === null)) {
        lines.push(`${pad}${key}:`)
        for (const item of val) lines.push(`${pad}  - ${quoteScalar(item)}`)
      } else {
        lines.push(`${pad}${key}:`)
        for (const item of val) {
          if (item && typeof item === 'object') {
            const entries = Object.entries(item)
            if (entries.length === 0) { lines.push(`${pad}  - {}`); continue }
            const [fk, fv] = entries[0]
            if (Array.isArray(fv)) {
              lines.push(`${pad}  - ${fk}:`)
              for (const sub of fv) {
                if (sub && typeof sub === 'object') {
                  const se = Object.entries(sub)
                  if (se.length === 0) { lines.push(`${pad}      - {}`); continue }
                  lines.push(`${pad}      - ${se[0][0]}: ${quoteScalar(se[0][1])}`)
                  for (let si = 1; si < se.length; si++) {
                    const [sk, sv] = se[si]
                    lines.push(`${pad}        ${sk}: ${quoteScalar(sv)}`)
                  }
                } else {
                  lines.push(`${pad}      - ${quoteScalar(sub)}`)
                }
              }
            } else {
              lines.push(`${pad}  - ${fk}: ${quoteScalar(fv)}`)
            }
            for (let ei = 1; ei < entries.length; ei++) {
              const [ek, ev] = entries[ei]
              if (Array.isArray(ev)) {
                if (ev.length === 0) {
                  lines.push(`${pad}    ${ek}: []`)
                } else {
                  lines.push(`${pad}    ${ek}:`)
                  for (const sub of ev) {
                    if (sub && typeof sub === 'object') {
                      const se = Object.entries(sub)
                      if (se.length === 0) { lines.push(`${pad}      - {}`); continue }
                      lines.push(`${pad}      - ${se[0][0]}: ${quoteScalar(se[0][1])}`)
                      for (let si = 1; si < se.length; si++) {
                        lines.push(`${pad}        ${se[si][0]}: ${quoteScalar(se[si][1])}`)
                      }
                    } else {
                      lines.push(`${pad}      - ${quoteScalar(sub)}`)
                    }
                  }
                }
              } else {
                lines.push(`${pad}    ${ek}: ${quoteScalar(ev)}`)
              }
            }
          } else {
            lines.push(`${pad}  - ${quoteScalar(item)}`)
          }
        }
      }
    } else {
      lines.push(`${pad}${key}: ${quoteScalar(val)}`)
    }
  }
  return lines.join('\n')
}

// ── frontmatter ────────────────────────────────────────────────────────

function parseFrontmatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match) return { meta: {}, body: text }
  try { return { meta: parseYaml(match[1]), body: match[2] } }
  catch { return { meta: {}, body: text } }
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
  return raw.map(r => {
    if (!r || typeof r !== 'object') return null
    return {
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

export async function readManuscript(root, id) {
  const file = join(manuscriptDir(root), `${id}.md`)
  const text = await readFile(file, 'utf8')
  const { meta, body } = parseFrontmatter(text)
  meta.emails = Array.isArray(meta.emails) ? meta.emails : []
  meta.reviewers = normalizeReviewers(meta.reviewers)
  meta.tags = Array.isArray(meta.tags) ? meta.tags : []
  return { meta, body, file }
}

export async function writeManuscript(file, meta, body) {
  await writeFile(file, serializeFrontmatter(meta, body), 'utf8')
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
  await unlink(file)
  return { manuscript_id: ms.meta.manuscript_id || safeId, file }
}

export async function listManuscripts(root) {
  const dir = manuscriptDir(root)
  if (!existsSync(dir)) return []
  const entries = await readdir(dir)
  const results = []
  const today = todayString()
  for (const entry of entries) {
    if (!entry.endsWith('.md')) continue
    const id = entry.slice(0, -3)
    try {
      const { meta } = await readManuscript(root, id)
      if (meta.type === 'manuscript') {
        const reviewers = normalizeReviewers(meta.reviewers)
        const overdueReviewers = isClosedStatus(meta.status) ? 0 : reviewers.filter(r =>
          r.due_date && r.due_date < today &&
          !['已回稿', '已拒绝'].includes(r.status)
        ).length
        const manuscriptEmails = Array.isArray(meta.emails) ? meta.emails.length : 0
        const reviewerEmails = reviewers.reduce((n, r) => n + (Array.isArray(r.emails) ? r.emails.length : 0), 0)
        const asText = v => (v === null || v === undefined ? '' : String(v))
        results.push({
          id,
          manuscript_id: asText(meta.manuscript_id || id),
          title: asText(meta.title),
          authors: asText(meta.authors),
          status: asText(meta.status),
          due: asText(meta.due),
          journal: asText(meta.journal),
          category: asText(meta.category),
          tags: Array.isArray(meta.tags) ? meta.tags.map(t => String(t)).filter(Boolean) : [],
          reviewer_count: reviewers.length,
          reviewer_overdue: overdueReviewers,
          reviewer_summary: reviewers.map(r => ({
            name: r.name,
            status: r.status,
            due_date: r.due_date,
          })),
          email_count: manuscriptEmails + reviewerEmails,
        })
      }
    } catch { /* skip unreadable */ }
  }
  return results
}

export function normalizeMessageId(v) {
  let raw = String(v ?? '').trim()
  raw = raw.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  return raw === '' ? '' : (raw.startsWith('<') ? raw : `<${raw}>`)
}

/** Local calendar day (YYYY-MM-DD). Never use UTC here: China is UTC+8. */
export function todayString() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Statuses that mean the manuscript is no longer in the active workflow. */
export function isClosedStatus(status) {
  return /录用|退稿|拒稿|结题|归档/.test(String(status || ''))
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
