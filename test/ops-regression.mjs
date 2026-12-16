// Regression test for ops.js recursive YAML parser + serializer round-trip.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ops = await import(new URL('../ops.js', import.meta.url).href)

const src = readFileSync(new URL('./fixtures/MS-2026-001.md', import.meta.url), 'utf8')

const tmpRoot = await mkdtemp(join(tmpdir(), 'msd-ops-'))
mkdirSync(join(tmpRoot, 'Manuscripts'), { recursive: true })
writeFileSync(join(tmpRoot, 'Manuscripts', 'MS-2026-001.md'), src)

const { readManuscript, writeManuscript, listManuscripts, todayString, appendProgressLine } = ops

let failures = 0
const check = (name, cond, extra = '') => {
  if (cond) console.log(`OK  ${name}${extra ? '  ' + extra : ''}`)
  else { failures++; console.error(`FAIL ${name}${extra ? '  ' + extra : ''}`) }
}

// 1. parse the real manuscript file
const ms = await readManuscript(tmpRoot, 'MS-2026-001')
check('type=manuscript', ms.meta.type === 'manuscript')
check('emails parsed >= 2', Array.isArray(ms.meta.emails) && ms.meta.emails.length >= 2,
  JSON.stringify(ms.meta.emails?.map(e => e.id?.slice(0, 24) + '/' + e.folder)))
check('email fields intact', ms.meta.emails?.every(e => e.id && e.folder && e.subject && e.date && e.direction))
check('tags parsed', ms.meta.tags.includes('manuscript'))
check('due parsed', String(ms.meta.due) === '2026-12-20')
check('reviewers array', Array.isArray(ms.meta.reviewers))

// 2. serialize round-trip preserves structure
await writeManuscript(ms.file, ms.meta, ms.body)
const reparsed = await readManuscript(tmpRoot, 'MS-2026-001')
const baseEmailCount = reparsed.meta.emails.length
check('round-trip emails stable', reparsed.meta.emails.length === ms.meta.emails.length)
check('round-trip email[0].id stable', reparsed.meta.emails[0].id === ms.meta.emails[0].id)
check('round-trip email[0].subject stable', reparsed.meta.emails[0].subject === ms.meta.emails[0].subject)

// 3. add a reviewer with nested emails, round-trip, verify nested parse
const meta2 = structuredClone(reparsed.meta)
meta2.reviewers = [{
  name: '王教授', affiliation: '清华大学', email: 'wang@tsinghua.edu.cn',
  status: '已回稿', invited_date: '2026-12-01', due_date: '2026-12-18',
  emails: [
    { id: '<inv1@j.com>', folder: 'Manuscripts.MS-2026-001', subject: '审稿邀请', date: '2026-12-01', direction: 'outbound' },
    { id: '<rev1@tsinghua.edu.cn>', folder: 'Manuscripts.MS-2026-001', subject: 'Re: 审稿意见', date: '2026-12-17', direction: 'inbound' },
  ],
}]
const body2 = appendProgressLine(reparsed.body, `${todayString()} · 添加审稿人 王教授（测试）`)
await writeManuscript(reparsed.file, meta2, body2)

const parsed3 = await readManuscript(tmpRoot, 'MS-2026-001')
check('reviewer parsed = 1', parsed3.meta.reviewers.length === 1)
const rv = parsed3.meta.reviewers[0]
check('reviewer name', rv.name === '王教授')
check('reviewer status', rv.status === '已回稿')
check('reviewer due_date', rv.due_date === '2026-12-18')
check('reviewer nested emails = 2', Array.isArray(rv.emails) && rv.emails.length === 2,
  JSON.stringify(rv.emails?.map(e => e.id)))
check('reviewer nested email fields', rv.emails.every(e => e.id && e.folder && e.subject && e.date && e.direction))
check('ms emails still stable after reviewer write', parsed3.meta.emails.length === baseEmailCount)

// 4. listManuscripts sees reviewer summary
const rows = await listManuscripts(tmpRoot)
check('list rows = 1', rows.length === 1)
check('row.reviewer_count = 1', rows[0].reviewer_count === 1)
check('row.email_count includes reviewer emails', rows[0].email_count === baseEmailCount + 2)
check('row.reviewer_summary has name+status', rows[0].reviewer_summary?.[0]?.name === '王教授' && rows[0].reviewer_summary?.[0]?.status === '已回稿')
check('row.reviewer_overdue = 0', rows[0].reviewer_overdue === 0)

// 5. A pending invitation is not an overdue accepted review.
const meta4 = structuredClone(parsed3.meta)
meta4.reviewers[0].status = '邀请中'
meta4.reviewers[0].due_date = '2000-01-01'
meta4.reviewers.push({ name: '李研究员', affiliation: '', email: '', status: '已回稿', invited_date: '', due_date: '2026-12-01', emails: [] })
await writeManuscript(parsed3.file, meta4, parsed3.body)
check('pending invitation not counted as overdue review', (await listManuscripts(tmpRoot))[0].reviewer_overdue === 0)
meta4.reviewers[0].status = '已接受'
await writeManuscript(parsed3.file,meta4,parsed3.body)
const rows2 = await listManuscripts(tmpRoot)
check('overdue reviewer counted = 1', rows2[0].reviewer_overdue === 1)

// 6. local calendar day (run under TZ=Pacific/Honolulu to catch UTC bug)
const now = new Date()
const expectedToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
check('todayString uses local calendar day', todayString() === expectedToday,
  `todayString=${todayString()} local=${expectedToday} utc=${now.toISOString().slice(0, 10)}`)

// 7. closed manuscripts do not keep overdue reviewer alerts
const meta5 = structuredClone(meta4)
meta5.status = '录用'
await writeManuscript(parsed3.file, meta5, parsed3.body)
const rows3 = await listManuscripts(tmpRoot)
check('closed manuscript clears reviewer_overdue', rows3[0].reviewer_overdue === 0)

// 8. legacy status on an existing manuscript is still usable
const meta6 = structuredClone(meta5)
meta6.status = '特刊'
await writeManuscript(parsed3.file, meta6, parsed3.body)
const allStatuses = await ops.loadAllStatuses(tmpRoot)
check('legacy status retained in loadAllStatuses', allStatuses.includes('特刊'))

// 9. numeric-looking text fields (e.g. category "111") remain strings
const meta7 = structuredClone(meta6)
meta7.category = '111'
await writeManuscript(parsed3.file, meta7, parsed3.body)
const raw7 = readFileSync(parsed3.file, 'utf8')
check('numeric-looking category serialized as quoted string', raw7.includes('category: "111"'))
const parsed7 = await readManuscript(tmpRoot, 'MS-2026-001')
check('numeric-looking category stays a string', parsed7.meta.category === '111' && typeof parsed7.meta.category === 'string')
writeFileSync(parsed3.file, raw7.replace('category: "111"', 'category: 111'), 'utf8')
const parsed8 = await readManuscript(tmpRoot, 'MS-2026-001')
check('legacy unquoted numeric category loads as string', parsed8.meta.category === '111' && typeof parsed8.meta.category === 'string')
const rows4 = await listManuscripts(tmpRoot)
check('list row category stays a string', rows4[0].category === '111' && typeof rows4[0].category === 'string')

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURES`)
process.exitCode = failures === 0 ? 0 : 1
