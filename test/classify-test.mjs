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
const {queueMail,pending,changeMail} = await import(new URL('mail.js',dir).href)
const {syncThunderbird} = await import(new URL('thunderbird.js',dir).href)
const id = 'MS-2026-009', other='MS.2'
const folder = 'Journal.'+id
const second = 'Journal/'+other
const mailbox = (folder,...ids)=>({folder,emails:ids.map(message_id=>({message_id,from:'zhang@tsinghua.edu.cn',date:'2026-12-16'}))})
const run = (folders,dry_run=false)=>sync.execute({folders,folder_prefix:'Journal',dry_run})
await ops.writeManuscript(join(root,'Manuscripts',other+'.md'),{type:'manuscript',manuscript_id:other,status:'外审',emails:[],reviewers:[]},'# Other',true)
const both=[mailbox(second,'<shared>','own'),mailbox(folder,'shared','new')]
const preview=await run(both,true)
assert(preview.queued===1 && preview.attached===2 && !(await pending(root)).length,'preview writes no queue entries')
const multiple=await run(both)
assert(multiple.queued===1 && multiple.attached===2 && (await pending(root)).length===1,'multi-folder conflict queued once')
await queueMail(root,{action:'attach',manuscript_id:id,message_id:'shared'})
const again=await run(both)
const saved=(await ops.readManuscript(root,id)).meta
assert(again.attached===0 && again.updated===0 && saved.emails.some(e=>e.id==='<shared>' && e.folder===folder),'manual grouping survives re-sync')
assert(again.errors.some(e=>e.includes('shared')),'conflicting existing ownership visible')
const cross=await changeMail(root,{manuscript_id:other,folder:'INBOX',message_id:'new'}).catch(e=>e)
assert(cross.statusCode===400,'assistant cannot double-link to another manuscript')
await changeMail(root,{manuscript_id:id,folder:'INBOX',message_id:'later'})
const enrich=await run([mailbox(folder,'later')])
assert(enrich.updated===1 && (await ops.readManuscript(root,id)).meta.reviewers[0].emails.some(e=>e.id==='<later>' && e.folder===folder),'INBOX link enriched from folder')
const archive=await ops.readManuscript(root,id)
archive.meta.rounds=[{number:'1',reviewers:archive.meta.reviewers,emails:archive.meta.emails}]
Object.assign(archive.meta,{reviewers:[],emails:[],started:'2026-12-15'})
await ops.writeManuscript(archive.file,archive.meta,archive.body)
const older=mailbox(folder,'old')
older.emails[0].date='2026-11-01'
const history=await run([mailbox(folder,'later'),older])
assert(!history.attached && history.errors.length===1 && history.skipped_dup===1,'archived and predating messages stay out of latest round')
const headers=Array.from({length:120},(_,i)=>({uid:i,message_id:'uid'+i,date:'2026-12-'+(i<60?'15':'16')}))
const paged=await syncThunderbird(async (name,a)=>{
  if (name.endsWith('imap_list_folders')) return {folders:[folder,second]}
  if (name.endsWith('list_accounts')) return {accounts:[{account_id:'account1',from_email:'me@example.invalid'}]}
  if (name==='ms_sync_folders') return sync.execute(a)
  if (a.folder===second) throw new Error('mailbox unavailable')
  const filtered=headers.filter(m=>(!a.since || m.date>=a.since) && (!a.until || m.date<=a.until))
  return {results:filtered.slice(0,100),matched:filtered.length,truncated:filtered.length>100}
},'account1','Journal')
assert(paged.attached===120 && paged.errors.length===1 && paged.errors[0].includes('unavailable'),'date partitions recover 120 messages despite another folder failure')
console.log(ok ? 'ALL PASS' : 'FAILED')
process.exitCode = ok ? 0 : 1
