// HTTP-route regression for status deletion migration and manuscript deletion.
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'

const { registerPanelRoutes } = await import(new URL('../routes.js', import.meta.url).href)
const ops = await import(new URL('../ops.js', import.meta.url).href)

const root = mkdtempSync(join(tmpdir(), 'msd-routes-'))
mkdirSync(join(root, 'Manuscripts'), { recursive: true })
writeFileSync(join(root, 'settings.json'), JSON.stringify({ statuses: ['初审', '外审', '返修'] }, null, 2))

function manuscript(id, status) {
  return `---
type: manuscript
manuscript_id: ${id}
title: 测试 ${id}
status: ${status}
due: "2026-12-20"
tags:
  - manuscript
emails: []
---

# ${id}

## 进度记录

- 2026-12-15 · 初始
`
}
writeFileSync(join(root, 'Manuscripts', 'MS-1.md'), manuscript('MS-1', '返修'))
writeFileSync(join(root, 'Manuscripts', 'MS-2.md'), manuscript('MS-2', '外审'))

const routes = new Map()
const ctx = {
  logger: { info() {}, warn() {} },
  tools: { get: () => undefined },
  webServer: {
    register(route) {
      routes.set(route.path, route)
      return () => {}
    },
  },
}

let scheduleCalls = []
const scheduleTasks = new Map()
const schedule = {
  async create(req) {
    scheduleCalls.push({ op: 'create', req })
    const id = 'schedule-test-1'
    const task = {
      id, title: req.title, prompt: req.prompt,
      kind: 'daily', time: req.timing.daily.time + '.000', timeZone: req.timing.daily.time_zone,
      scheduledAt: '2026-12-16T01:30:00.000Z', status: 'active', target: req.target,
      updatedAt: '2026-12-15T06:00:00.000Z',
    }
    scheduleTasks.set(id, task)
    return task
  },
  async view({ id }) {
    return scheduleTasks.get(id) ?? { id, code: 'schedule_not_found' }
  },
  async list() {
    const items = [...scheduleTasks.values()]
    return { items, shown: items.length, total: items.length, limit: 500, offset: 0 }
  },
  async edit(req) {
    scheduleCalls.push({ op: 'edit', req })
    const task = scheduleTasks.get(req.id)
    if (!task) return { id: req.id, code: 'schedule_not_found' }
    const next = { ...task }
    const p = req.patch ?? {}
    if (p.title) next.title = p.title
    if (p.prompt) next.prompt = p.prompt
    if (p.timing) {
      next.kind = p.timing.kind
      next.time = p.timing.daily.time
      next.timeZone = p.timing.daily.time_zone
    }
    if (typeof p.active === 'boolean') next.status = p.active ? 'active' : 'paused'
    if (p.target) next.target = p.target
    next.updatedAt = '2026-12-15T06:01:00.000Z'
    scheduleTasks.set(next.id, next)
    return next
  },
  async run(req) {
    scheduleCalls.push({ op: 'run', req })
    const task = scheduleTasks.get(req.id)
    if (!task) return { id: req.id, code: 'schedule_not_found' }
    const next = {
      ...task,
      lastDelivery: {
        scheduledAt: '2026-12-15T06:02:00.000Z',
        deliveredAt: '2026-12-15T06:02:00.100Z',
        targetSessionId: 'session-test-mail',
      },
    }
    scheduleTasks.set(next.id, next)
    return next
  },
}
let activeSchedule = schedule
registerPanelRoutes(ctx, {
  root, account: 'account3', folderPrefix: 'Manuscripts', flatFolders:true, autoFile:true,
  sessionCwd: '/tmp/workspace', agentPreset: 'standard',
  emailTime: '09:00', emailTimeZone: 'Asia/Shanghai', emailLookbackHours: 24,
}, { getSchedule: () => activeSchedule })

async function call(path, method, body) {
  const handler = routes.get(path)?.handler
  if (!handler) throw new Error('route not found: ' + path)
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
  req.method = method
  req.url = path.endsWith('/update') ? path + '/MS-2' : path
  let status = 200
  let payload = null
  const res = {
    writeHead(code) { status = code },
    end(chunk) { payload = chunk ? JSON.parse(String(chunk)) : null },
  }
  await handler(req, res)
  return { status, payload }
}

let failures = 0
const check = (name, cond, extra = '') => {
  if (cond) console.log(`OK  ${name}${extra ? '  ' + extra : ''}`)
  else { failures++; console.error(`FAIL ${name}${extra ? '  ' + extra : ''}`) }
}

// 1. invalid migration target is rejected and settings stay unchanged
const bad = await call('/manuscript-desk/settings', 'POST', {
  statuses: ['初审', '外审'],
  migrations: [{ from: '返修', to: '不存在' }],
})
check('invalid migration target rejected', bad.status === 400 && bad.payload?.ok === false)
check('settings unchanged after rejected migration', (await ops.loadStatuses(root)).includes('返修'))

// 2. deleting a status migrates its manuscripts and records progress
const migrated = await call('/manuscript-desk/settings', 'POST', {
  statuses: ['初审', '外审'],
  migrations: [{ from: '返修', to: '外审' }],
})
check('status deletion with migration succeeds', migrated.status === 200 && migrated.payload?.ok === true)
const after = await ops.readManuscript(root, 'MS-1')
check('manuscript status migrated', after.meta.status === '外审')
check('migration appended to progress', after.body.includes('删除状态迁移：返修 → 外审'))
check('settings saved without removed status', !(await ops.loadStatuses(root)).includes('返修'))

// 3. email-automation: DSH schedule task + manual run
const autoInitial = await call('/manuscript-desk/email-automation', 'GET')
check('automation initial state',
  autoInitial.status === 200 && autoInitial.payload.value.available === true && autoInitial.payload.value.task === null)
check('automation initial schedule defaults',
  autoInitial.payload.value.time === '09:00' && autoInitial.payload.value.timeZone === 'Asia/Shanghai')
const disabled=await call('/manuscript-desk/email-automation','POST',{action:'run'})
check('AI disabled by default',disabled.status===400 && !scheduleCalls.length)
const settings={action:'settings',patterns:'*-#######',ai:true,daily:false,time:'09:00'}
await call('/manuscript-desk/mail-rules','POST',settings)
const scheduled = await call('/manuscript-desk/email-automation', 'POST', {
  action: 'schedule', enabled: true, time: '09:30', timeZone: 'Asia/Shanghai',
})
check('schedule creates active task',
  scheduled.status === 200 && scheduled.payload.value.task?.status === 'active'
  && scheduled.payload.value.time === '09:30' && scheduled.payload.value.task?.time === '09:30')
const createCall = scheduleCalls.find(c => c.op === 'create')
check('scheduled organizer uses controlled filing',createCall.req.prompt.includes('ms_file_email') && createCall.req.prompt.includes('reference'))
check('schedule uses DSH daily timing and target',
  createCall?.req.timing.kind === 'daily' && createCall.req.timing.daily.time === '09:30:00'
  && createCall.req.target.kind === 'new' && createCall.req.target.create.cwd === '/tmp/workspace'
  && createCall.req.target.create.agentPreset === 'standard')
check('task prompt is account-scoped and marked',
  createCall?.req.prompt.includes('account="account3"') && createCall.req.prompt.includes('email-organize'))
const run = await call('/manuscript-desk/email-automation', 'POST', { action: 'run' })
check('manual run starts a new session',
  run.status === 200 && run.payload.value.started === true && run.payload.value.sessionId === 'session-test-mail')
scheduleTasks.set('other',{id:'other',status:'active',prompt:createCall.req.prompt.replace('\n','abc\n')})
await call('/manuscript-desk/mail-rules','POST',{...settings,ai:false})
check('AI toggle leaves another vault alone',scheduleTasks.get('other').status==='active')
check('disabling AI pauses the managed task',scheduleTasks.get('schedule-test-1').status==='paused')
await call('/manuscript-desk/mail-rules','POST',settings)
const paused = await call('/manuscript-desk/email-automation', 'POST', {
  action: 'schedule', enabled: false, time: '09:30', timeZone: 'Asia/Shanghai',
})
check('schedule pause updates task', paused.payload.value.task?.status === 'paused')
const badTz = await call('/manuscript-desk/email-automation', 'POST', {
  action: 'schedule', enabled: true, time: '09:30', timeZone: 'Not/AZone',
})
check('invalid timezone rejected', badTz.status === 400)
const autoState = await ops.loadEmailAutomation(root)
check('automation state persisted', autoState.taskId === 'schedule-test-1' && autoState.time === '09:30')
activeSchedule = null
const unavailable = await call('/manuscript-desk/email-automation', 'GET')
check('unavailable schedule service reported', unavailable.payload.value.available === false && Boolean(unavailable.payload.value.reason))
activeSchedule = schedule

// 4. delete manuscript route removes the note file only
const del = await call('/manuscript-desk/delete', 'POST', { manuscript_id: 'MS-1' })
check('manuscript delete succeeds', del.status === 200 && del.payload?.value?.manuscript_id === 'MS-1')
check('manuscript file removed', !existsSync(join(root, 'Manuscripts', 'MS-1.md')))
check('other manuscript untouched', existsSync(join(root, 'Manuscripts', 'MS-2.md')))
check('settings untouched by manuscript delete', JSON.stringify(JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8')).statuses) === '["初审","外审"]')

// 4. deleting a missing manuscript / invalid id is explicit
const missing = await call('/manuscript-desk/delete', 'POST', { manuscript_id: 'MS-1' })
check('missing manuscript returns 404', missing.status === 404)
const badId = await call('/manuscript-desk/delete', 'POST', { manuscript_id: '../settings' })
check('path-like manuscript id rejected', badId.status === 400)
check('settings file still present after rejected path id', existsSync(join(root, 'settings.json')))

// Concurrent changes, round archives, editorial inbox and a chained rename.
const { registerManuscriptTools } = await import('../tools.js')
const tools = new Map()
registerManuscriptTools({ tools: { register(t) { tools.set(t.name,t.execute); return () => {} } } }, { root })
const update = fields => call('/manuscript-desk/update','POST',fields)
const current = () => ops.readManuscript(root,'MS-2')
const board = async () => (await call('/manuscript-desk/board','GET')).payload.value
check('closed defaults are exact', !ops.isClosedStatus('拟录用') && ops.isClosedStatus('已撤稿'))
const review = 'A: "quoted"\nB，第二条'
await update({reviewer:{name:'Reviewer',status:'邀请中',invited_date:'2020-01-01',review}})
const old = await current()
const reviewer_id = old.meta.reviewers[0].reviewer_id
check('pending invitations', (await board()).tasks.some(t => t.reason.includes('邀请已满')))
const mail = {message_id:'mail1',folder:'Inbox',reason:'稿号近似',subject:'report',manuscript_id:'MS-2'}
await tools.get('ms_queue_email')(mail)
await tools.get('ms_queue_email')(mail)
check('queue deduplicated', (await board()).pending.length === 1)
const linked = await call('/manuscript-desk/mail-review','POST',{...mail,action:'submit',reviewer_id})
check('manual confirmation', linked.status === 200 && !(await board()).pending.length)
check('stale client rejected',(await update({revision:ops.revision(old.meta),reviewer:{reviewer_id,name:'B'}})).status === 409)
const stale = await ops.writeManuscript(old.file,old.meta,old.body).catch(e=>e)
check('stale agent rejected',stale?.statusCode === 409)
await update({reviewers:[{...old.meta.reviewers[0],status:'已回稿',emails:[]}]})
check('legacy update preserves latest mail',(await current()).meta.reviewers[0].emails.length === 1)
await update({round:{target:1,decision:'',response:'',attachments:''}})
check('ready for decision',(await tools.get('ms_today')()).text.includes('意见已收齐'))
await update({round:{target:1,decision:'大修',response:'逐项回应',attachments:'revision.pdf'}})
check('new round',(await update({nextRound:true})).status === 200)
const second = (await current()).meta
const first = second.rounds[0]
check('archived reviewer and message',!second.reviewers.length && first.reviewers[0].emails[0].id === '<mail1>')
check('escaped review roundtrip',first.reviewers[0].review === review && first.attachments === 'revision.pdf')
check('comparison evidence',(await tools.get('ms_compare_revision')({manuscript_id:'MS-2'})).text.includes('逐项回应'))
writeFileSync(join(root,'Manuscripts','MS-3.md'),manuscript('MS-3','初审'))
const rename = await call('/manuscript-desk/settings','POST',{statuses:['外审','复审'],closed:['复审'],
  renames:[{from:'初审',to:'外审'},{from:'外审',to:'复审'}]})
check('rename uses original stages',rename.status === 200 && (await current()).meta.status === '复审' &&
  (await ops.readManuscript(root,'MS-3')).meta.status === '外审')
check('custom closed excluded',!(await board()).tasks.some(t=>t.id==='MS-2'))

// Simulate editorial decisions with the same revision handshake as the panel.
await call('/manuscript-desk/settings','POST',{statuses:ops.DEFAULT_STATUSES,closed:['录用','退稿'],migrations:[{from:'复审',to:'初审'}]})
async function move(key,fields={}) {
  const revision = ops.revision((await current()).meta)
  return (await update({revision,flow:{key,...fields}})).status
}
check('initial reject without review', await move('reject')===200 && (await current()).meta.decision==='退稿')
check('closed stage rejects new reviewers', (await update({reviewer:{name:'extra',status:'邀请中'}})).status===400)
check('closed stage rejects another decision', await move('accept')===400)
await update({status:'初审'})
check('initial review cannot directly accept',await move('accept')===400)
check('cannot use past deadline for new stage',await move('review',{due:'2001-01-01'})===400)
check('send to review',await move('review')===200)
const invite = {name:'A',email:'a@example.invalid',invited_date:'2000-01-01',due_date:'2000-01-10',status:'邀请中'}
await update({reviewer:invite})
check('duplicate invitation rejected',(await update({reviewer:invite})).status===400)
const aid=(await current()).meta.reviewers[0].reviewer_id
const patch = async values => (await update({reviewer:{reviewer_id:aid,...values}})).status
check('impossible date rejected',await patch({due_date:'2000-02-31'})===400)
await patch({status:'已接受'})
check('accepted review past deadline',(await board()).tasks.some(t=>t.reason.includes('催审')))
await patch({due_date:'2099-01-01'})
check('extension clears alert',!(await board()).tasks.some(t=>t.reason.includes('催审')))
await patch({status:'已回稿',recommendation:'小修'})
await patch({status:'已接受'})
check('correction clears submission date',!(await current()).meta.reviewers[0].submitted)
await patch({status:'已回稿'})
await update({reviewer:{name:'B',status:'已回稿',recommendation:'退稿'}})
const {editorialState}=await import('../workflow.js')
check('conflicting recommendations prompt human review',editorialState((await current()).meta,await ops.loadSettings(root)).hint.includes('不一致'))
check('minor revision', await move('minor')===200)
check('missing revision material blocks new round',await move('verify')===400)
await update({round:{target:2,response:'已逐项修改',decision:'小修',attachments:''}})
check('returned revision appears on task list',(await board()).tasks.some(t=>t.reason.includes('核对返修')))
check('editor-only review',await move('verify')===200 && (await current()).meta.status==='终审')
check('accept after verification',await move('accept')===200 && (await current()).meta.status==='录用')
check('accepted manuscript has no tasks',!(await board()).tasks.some(t=>t.id==='MS-2'))

// Archived corrections must target one round even after closure.
const snapshot = await current()
const historic = snapshot.meta.rounds[0]
const correction = async (patch, rev) => update({
  revision:rev || ops.revision((await current()).meta),
  history:{number:historic.number,...patch},
})
check('cannot overwrite history without version', (await update({history:{number:'1',fields:{decision:'x'}}})).status===400)
check('reject unknown historical round', (await correction({number:'9',fields:{decision:'x'}})).status===400)
check('disallow nested email replacement', (await correction({fields:{emails:[]}})).status===400)
check('reject invalid recommendation', (await correction({reviewer:{reviewer_id,recommendation:'invalid'}})).status===400)
check('correct archived reviewer', (await correction({reviewer:{reviewer_id,recommendation:'小修',review:'核对结果'}})).status===200)
check('reject stale history update', (await correction({fields:{decision:'小修'}},ops.revision(snapshot.meta))).status===409)
check('correct archived decision', (await correction({fields:{decision:'大修后再审',response:'已回复',target:'3'}})).status===200)
const corrected = await current()
const updatedRound = corrected.meta.rounds[0]
check('review and mail preserved',updatedRound.reviewers[0].recommendation==='小修' &&
  updatedRound.reviewers[0].review==='核对结果' && updatedRound.reviewers[0].emails[0].id==='<mail1>')
check('correction logged and dates preserved',corrected.body.includes('更正 R1 历史') &&
  updatedRound.decided===historic.decided && updatedRound.decision==='大修后再审')
check('other rounds and closed manuscript unchanged',JSON.stringify({...snapshot.meta,rounds:snapshot.meta.rounds.slice(1)})===
  JSON.stringify({...corrected.meta,rounds:corrected.meta.rounds.slice(1)}))
check('add archived reviewer',(await correction({reviewer:{name:'补录',status:'已回稿',recommendation:'录用'}})).status===200)
const extra=(await current()).meta.rounds[0].reviewers.at(-1)
check('no invented dates',!extra.invited_date && !extra.submitted)
check('remove archived reviewer',(await correction({reviewer:{reviewer_id:extra.reviewer_id,remove:true}})).status===200)

// One actionable card per manuscript, including a deadline and all reviewer alerts.
const {overview} = await import('../workflow.js')
function todo(reviewers,due='2026-12-20') {
  const row = {id:'TEST',status:'外审',target:2,reviewer_summary:reviewers,due}
  return overview([row],'2026-12-16').tasks
}
const pendingReview = {status:'邀请中',invited_date:'2026-12-15'}
const single = todo([pendingReview])
check('one card combines deadline and actual invitation gap',single.length===1 && single[0].reason==='建议补邀 1 人'
  && single[0].pending===1 && single[0].deadline==='剩余 4 天' && single[0].group==='需要我操作')
check('enough pending invitations',todo([pendingReview,pendingReview])[0].group==='等待他人')
const urgent = todo(['甲','乙'].map(name=>({name,status:'已接受',due_date:'2026-12-14'})))
check('multiple overdue reviewers keep both names',urgent.length===1 && urgent[0].priority===0
  && urgent[0].reason.includes('甲') && urgent[0].reason.includes('乙'))
check('deadline only',todo([{status:'已接受'},{status:'已接受'}])[0].group==='即将到期')
check('no empty cards',!todo([{status:'已接受'},{status:'已接受'}],'').length)
check('today is urgent',todo([], '2026-12-16')[0].deadline==='今天截止' && todo([],'2026-12-16')[0].priority===0)

// Exercise the HTTP -> host MCP -> ms_sync_folders path without a mailbox.
const syncCalls = []
const responses = {
  imap_list_folders:{structuredContent:{folders:[{folder:'Journal/MS-3'},'Other.MS-3']}},
  list_accounts:{accounts:[{account_id:'account3',from_email:'me@example.invalid'}]},
  search_live_email:{content:[{type:'text',text:JSON.stringify({truncated:true,results:[
    {message_id:'demo-sync',sender:'',from:'Name <me@example.invalid>',subject:'test'}]})}]},
}
ctx.tools.get = name => ({async execute(a) {
  if (name==='ms_sync_folders' || name==='ms_new') return tools.get(name)(a)
  syncCalls.push(a)
  return responses[name.replace('mcp__thunderbird__','')]
}})
const syncPanel = () => call('/manuscript-desk/sync','POST',{folder_prefix:'Journal'})
const synced = await syncPanel()
check('custom prefix, folder, account and limit respected',synced.payload.value?.attached===1 &&
  syncCalls[2].account==='account3' && syncCalls[2].folder==='Journal/MS-3' && syncCalls[2].limit===100)
check('truncation visible',synced.payload.value.errors.some(e=>e.includes('100')))
check('outbound address recognized',(await ops.readManuscript(root,'MS-3')).meta.emails[0].direction==='outbound')
check('repeated sync deduplicates',(await syncPanel()).payload.value?.skipped_dup===1)
responses.create_folder={created:true}
const flatNew=await call('/manuscript-desk/new','POST',{manuscript_id:'MS-Flat',title:'Test'})
check('create root folder by ID',flatNew.payload.value?.folder_created && syncCalls.at(-1).name==='MS-Flat')
responses.imap_list_folders={folders:['MS-Flat','Manuscripts.MS-Flat','INBOX','Unrelated','MS-Unknown']}
responses.search_live_email={results:[{message_id:'flat-1'}]}
syncCalls.length=0
const flatSync=await call('/manuscript-desk/sync','POST',{})
check('flat and legacy folders sync once, skip unrelated mailboxes',flatSync.payload.value?.attached===1 &&
  syncCalls.filter(a=>a.folder).map(a=>a.folder).join(',')==='MS-Flat,Manuscripts.MS-Flat')
const fileTools = new Map()
const config = ops.resolveDeskOptions({root,account:'account3',folder_mode:'flat',auto_file:true})
const fileOne = () => fileTools.get('ms_file_email').execute({manuscript_id:'MS-Flat',message_id:'inbox-1',reference:'live-1'})
const inboxMail={message_id:'inbox-1',reference:'live-1',unread:true,subject:'MS-Flat'}
const page=(folder,results)=>({account:'account3',folder,results})
responses.create_folder={created:true,folder:'MS-Flat'}
responses.organize_emails={complete:true,results:[{status:'completed',account_id:'account3',source:'INBOX',destination:'MS-Flat',reference:'live-1'}]}
const rawGet=ctx.tools.get
const mailboxes={INBOX:[inboxMail],'MS-Flat':[{...inboxMail,reference:'live-2'}],'MS-3':[]}
ctx.tools.get = name=>name.endsWith('search_live_email') ? {execute:async a=>page(a.folder,mailboxes[a.folder])} : rawGet(name)
responses.search_live_email=page('INBOX',[inboxMail])
const filingCtx={tools:{get:name=>ctx.tools.get(name),register(t){fileTools.set(t.name,t);return ()=>{}}}}
registerManuscriptTools(filingCtx,config)
syncCalls.length=0
const failFiling=()=>fileOne().then(()=>false,e=>e.message)
mailboxes.INBOX=[{...inboxMail,reference:'stale'}]
check('stale source blocks move',!!await failFiling() && !syncCalls.length)
mailboxes.INBOX=[inboxMail]
mailboxes['MS-Flat'][0].unread=false
check('flag mismatch surfaces before writing',String(await failFiling()).includes('已读状态') &&
  !(await ops.readManuscript(root,'MS-Flat')).meta.emails.some(m=>m.id==='<inbox-1>'))
mailboxes['MS-Flat'][0].unread=true
syncCalls.length=0
inboxMail.subject='Re: MS-3 reviewer report'
check('other manuscript in subject blocks filing',String(await failFiling()).includes('稿号') && !syncCalls.length)
inboxMail.subject='MS-Flat'
const filed=await fileOne()
check('file verified unread mail via move only',filed.text.includes('未读') && syncCalls.length===2 &&
  syncCalls[0].name==='MS-Flat' && syncCalls[1].action==='move' && syncCalls[1].references[0]==='live-1')
check('never file an existing link twice',(await fileOne()).text.includes('未移动') && syncCalls.length===2)
mailboxes['MS-3']=mailboxes['MS-Flat']
responses.imap_list_folders={folders:['MS-Flat','MS-3']}
const refresh=async()=> (await call('/manuscript-desk/sync','POST',{})).payload.value
check('copy is not a manual move',!(await refresh()).corrected)
mailboxes['MS-Flat']=[]
responses.imap_list_folders={folders:['MS-Flat','MS-3','Manuscripts.Missing']}
check('partial scan never reassigns',!(await refresh()).corrected)
responses.imap_list_folders={folders:['MS-Flat','MS-3']}
const movedResult=await refresh()
const hasFiled=async id=>(await ops.readManuscript(root,id)).meta.emails.some(m=>m.id==='<inbox-1>')
check('complete sync follows user move',movedResult.corrected===1 && !await hasFiled('MS-Flat') && await hasFiled('MS-3'))
check('repeat correction is idempotent',!(await refresh()).corrected)
ctx.tools.get=rawGet
responses.imap_list_folders={folders:['Journal/MS-3']}
responses.search_live_email={isError:true,content:[{type:'text',text:'IMAP unavailable'}]}
check('failed MCP search cannot appear as zero emails',(await syncPanel()).status===500)
responses.imap_list_folders={}
check('malformed folder list fails explicitly',(await syncPanel()).status===500)

// Isolated IMAP simulation: the only writable source is a linked INBOX message.
const {syncMailbox,changeMail}=await import(new URL('../mail.js', import.meta.url).href)
const vault=mkdtempSync(join(tmpdir(),'msd-repair-'))
mkdirSync(join(vault,'Manuscripts'))
for (const id of ['AE-1','AE-2']) writeFileSync(join(vault,'Manuscripts',id+'.md'),manuscript(id,'外审'))
const cfg={...config,root:vault}
const boxes={INBOX:[{message_id:'<linked>',reference:'ref',unread:false,subject:'Re: AE-1'}],
  'Manuscripts.AE-2':[],'AE-99':[],Personal:[]}
let writes=0
async function mockIMAP(tool,a) {
  switch (tool.replace('mcp__thunderbird__','')) {
    case 'imap_list_folders': return {account_id:cfg.account,folders:Object.keys(boxes)}
    case 'list_accounts': return {accounts:[{account_id:cfg.account,from_email:'me@example.org'}]}
    case 'search_live_email': return page(a.folder,boxes[a.folder])
    case 'create_folder':
      writes++
      boxes[a.name]=[]
      return {created:true,folder:a.name}
    case 'organize_emails':
      writes++
      check('MOVE uses exact live reference',a.action==='move' && a.references[0]==='ref' && a.destination==='AE-1')
      boxes[a.destination].push(boxes.INBOX.shift())
      return {complete:true,results:[{source:'INBOX',destination:a.destination,account_id:cfg.account,status:'completed',reference:'ref'}]}
    default: throw Error(tool)
  }
}
const runSync=(opts=cfg)=>syncMailbox(opts,mockIMAP,cfg.account,cfg.folderPrefix)
await changeMail(vault,{manuscript_id:'AE-1',folder:'INBOX',...boxes.INBOX[0]})
const preview=await runSync({...cfg,autoFile:false})
check('read-only reports missing and orphan, reuses legacy',!writes && preview.missing.join()==='AE-1' && preview.orphans.map(o=>o.id).join()==='AE-99')
boxes['Manuscripts.AE-2']=undefined
boxes['Manuscripts.AE-3']=[]
const partial=await runSync()
check('incomplete scan blocks mailbox writes',!writes && partial.errors.length>0)
boxes['Manuscripts.AE-2']=[]
const repaired=await runSync()
check('repairs linked mail and missing folder',writes===2 && repaired.filed===1 && repaired.updated===1 &&
  repaired.created.join()==='AE-1' && !repaired.errors.length && !boxes['AE-1'][0].unread)
check('repair is idempotent',!(await runSync()).updated && writes===2)
const fromFolder=await call('/manuscript-desk/new','POST',{manuscript_id:'AE-99',existing_folder:'AE-99',title:'Imported'})
check('adopt folder after confirmation',fromFolder.payload.value?.existing_folder==='AE-99')
check('reject mismatched folder',(await call('/manuscript-desk/new','POST',{manuscript_id:'AE-88',existing_folder:'AE-99',title:'Wrong'})).status===400)

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURES`)
process.exitCode = failures === 0 ? 0 : 1
