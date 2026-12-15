// Verify email-address auto-clustering in ms_sync_folders (temp vault, no real data touched).
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = new URL('..', import.meta.url).href
const tools = await import(new URL('tools.js', dir).href)

const root = mkdtempSync(join(tmpdir(), 'msd-classify-'))
mkdirSync(join(root, 'Manuscripts'), { recursive: true })
writeFileSync(join(root, 'Manuscripts', 'MS-2026-009.md'), `---
type: manuscript
manuscript_id: MS-2026-009
title: classify test
status: 外审
due: "2026-12-30"
reviewers:
  - name: 张教授
    email: zhang@tsinghua.edu.cn
    status: 邀请中
    emails: []
tags:
  - manuscript
emails: []
---

# MS-2026-009
`)

const registered = []
const ctx = {
  logger: { info() {}, warn() {} },
  tools: { register(def) { registered.push(def); return () => {} } },
}
tools.registerManuscriptTools(ctx, { root, account: 'account1', folderPrefix: 'Manuscripts' })
const sync = registered.find(t => t.name === 'ms_sync_folders')

const res = await sync.execute({
  folders: [{
    folder: 'Manuscripts.MS-2026-009',
    emails: [
      { message_id: '<a@tsinghua.edu.cn>', subject: '审稿意见', date: '2026-12-15', from: '张教授 <zhang@tsinghua.edu.cn>', to: 'editor@j.com', direction: 'inbound' },
      { message_id: '<b@tsinghua.edu.cn>', subject: '催审邮件', date: '2026-12-15', from: 'editor@j.com', to: '张教授 <zhang@tsinghua.edu.cn>', direction: 'outbound' },
      { message_id: '<self@example.com>', subject: '自发自收', date: '2026-12-15', from: 'me <me@example.com>', to: 'me <me@example.com>', direction: 'outbound' },
    ],
  }],
}, { signal: AbortSignal.timeout(10000) })

console.log('result:', JSON.stringify(res))
const ops = await import(new URL('ops.js', dir).href)
const ms = await ops.readManuscript(root, 'MS-2026-009')
console.log('ms emails:', ms.meta.emails.map(e => e.subject))
console.log('reviewer emails:', ms.meta.reviewers[0].emails.map(e => e.subject))
let ok = true
const assert = (c, m) => { if (!c) { ok = false; console.error('FAIL', m) } else console.log('OK', m) }
assert(ms.meta.reviewers[0].emails.length === 2, '2 mails matching reviewer address -> reviewer.emails')
assert(ms.meta.emails.length === 1 && ms.meta.emails[0].subject === '自发自收', 'self-sent mail -> manuscript.emails')

const getDef = registered.find(t => t.name === 'ms_get')
const got = await getDef.execute({ manuscript_id: 'MS-2026-009' })
const getText = getDef.output.render({}, got)[0].text
assert(got.email_count === 3, 'ms_get counts manuscript + reviewer emails')
assert(getText.includes('稿件往来（1）') && getText.includes('审稿意见'), 'ms_get renders reviewer email group')
assert(!getText.includes('[object Object]'), 'ms_get renders reviewer names, not [object Object]')
console.log(ok ? 'ALL PASS' : 'FAILED')
process.exitCode = ok ? 0 : 1
