import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Readable} from 'node:stream'
const {manuscriptDates,todayString,readManuscript}=await import('../ops.js')
const {overview,updateRound}=await import('../workflow.js')
const {registerPanelRoutes}=await import('../routes.js')
const {registerManuscriptTools}=await import('../tools.js')
const dates=(today,period=2,start='2026-12-01')=>manuscriptDates({reminder_days:period,reminder_start:start},'',today)
for (const [day,next] of [[1,4],[2,4],[3,4],[4,4],[5,7],[7,7],[8,10]]) {
  assert.equal(dates('2026-12-0'+day).reminder_date,'2026-12-'+String(next).padStart(2,'0'))
}
assert.equal(dates('2026-11-28').reminder_date,'2026-12-04')
assert.equal(dates('2026-11-30',0).reminder_date,'2026-12-01')
assert.equal(dates('2026-12-01',0).reminder_date,'2026-12-01')
assert.equal(dates('2026-12-02',0).reminder_date,'2026-12-02')
assert.equal(dates('2026-12-04',-1).reminder_date,'')
assert.equal(dates('2026-12-30',2,'2026-12-30').reminder_date,'2027-01-02')
assert.equal(dates('2028-02-28',1,'2028-02-27').reminder_date,'2028-02-29')
assert.equal(dates('2026-03-08',1,'2026-03-07').reminder_date,'2026-03-09')
const tasks=(today,extra={})=>overview([{id:'test',reviewer_summary:[],target:2,status:'返修',...dates(today),...extra}],today).tasks
assert.equal(tasks('2026-12-03').length,0)
assert.equal(tasks('2026-12-04').length,1)
assert.match(tasks('2026-12-04')[0].reason,/周期提醒/)
assert.equal(tasks('2026-12-05').length,0)
assert.equal(tasks('2026-12-04',{closed:true}).length,0)
const mixed=tasks('2026-12-04',{status:'初审',due:'2026-12-04'})
assert.equal(mixed.length,1)
assert.equal(mixed[0].priority,0)
assert.match(mixed[0].reason,/周期提醒.*初审/)
assert.deepEqual(mixed[0].notices.map(n=>n.kind),['reminder','action'])
assert.equal(mixed[0].deadline,'今天截止')
const legacy={started:'2026-12-12',rounds:[{started:'2026-10-23'}]}
assert.equal(manuscriptDates(legacy,'').created,'2026-10-23')
assert(manuscriptDates(legacy,'').created_estimated)
assert.equal(manuscriptDates(legacy,'- 2026-10-20 · 初稿录入。').created,'2026-10-20')
assert.equal(manuscriptDates({},'').created,'')
const root=mkdtempSync(join(tmpdir(),'msd-reminders-'))
const tools=new Map(),routes=new Map()
const ctx={logger:console,tools:{register(t){tools.set(t.name,t)},get(name){return tools.get(name)}},webServer:{register(r){routes.set(r.path,r)}}}
const config={root,flatFolders:true}
registerManuscriptTools(ctx,config)
registerPanelRoutes(ctx,config)
const id='AE-100'
async function call(name,data,code=200) {
  const path='/manuscript-desk/'+name
  const req=Readable.from(data?[Buffer.from(JSON.stringify(data))]:[])
  req.method=data?'POST':'GET'
  req.url=path+'/'+id
  let http,result
  await routes.get(path).handler(req,{writeHead(n){http=n},end(text){result=JSON.parse(text)}})
  assert.equal(http,code,JSON.stringify(result.error))
  return result.value
}
const today=todayString()
const prior=new Date(Date.parse(today)-3*86400000).toISOString().slice(0,10)
const create={manuscript_id:id,title:'Sample',existing_folder:id,reminder_days:2,reminder_start:prior}
await call('new',{...create,reminder_start:'2026-02-30'},400)
await call('new',create)
const d=await call('manuscripts')
assert.equal(d.created,today)
assert.equal(d.reminder_start,prior)
assert.equal(d.reminder_date,today)
const board=await call('board')
assert.match(board.tasks[0].reason,/周期提醒/)
const offset=n=>new Date(Date.parse(today)+86400000*n).toISOString().slice(0,10)
assert.deepEqual(Object.keys(board.dailyTasks),[-2,-1,1,2].map(offset))
assert.deepEqual(board.dailyTasks[offset(-1)],[]) // Not created yet on this day.
assert.doesNotMatch(board.dailyTasks[offset(1)][0].reason,/周期提醒/)
const past='TEST-PAST'
await tools.get('ms_new').execute({manuscript_id:past,title:'Preview',status:'返修',reminder_days:1,reminder_start:offset(-4),due:offset(1)})
const old=await readManuscript(root,past)
old.meta.created=offset(-5)
const {writeManuscript}=await import('../ops.js')
await writeManuscript(old.file,old.meta,old.body)
const projection=await call('board')
for(const delta of [-2,-1,0,1,2]) {
  const day=delta===0?projection.tasks:projection.dailyTasks[offset(delta)]
  const task=day.find(t=>t.id===past)
  assert.equal(task.reason.includes('周期提醒'),delta%2===0)
  assert.equal(task.deadline,['剩余 3 天','剩余 2 天','剩余 1 天','今天截止','已逾期 1 天'][delta+2])
}
assert.match((await tools.get('ms_today').execute({})).text,/周期提醒/)
for(const invalid of [-2,1.5,null,'','hello'])await call('update',{revision:d.revision,reminder_days:invalid},400)
await call('update',{reminder_days:3},400)
await call('update',{revision:d.revision,reminder_start:today})
await call('update',{revision:d.revision,reminder_days:5},409)
const reset=await call('manuscripts')
assert.equal(reset.reminder_days,2)
assert.equal(reset.reminder_start,today)
assert.equal(reset.created,today)
assert.doesNotMatch((await call('board')).tasks.find(t=>t.id===id).reason,/周期提醒/)
await call('update',{revision:reset.revision,reminder_days:-1})
assert.equal((await call('manuscripts')).reminder_date,'')
const current=await call('manuscripts')
await call('update',{revision:current.revision,reminder_days:0,reminder_start:today})
const daily=await call('board')
const sameDay=daily.tasks.filter(t=>t.id===id)
assert.equal(sameDay.length,1)
assert.match(sameDay[0].reason,/周期提醒 · 每天/)
assert.match(daily.dailyTasks[offset(1)].find(t=>t.id===id).reason,/周期提醒 · 每天/)
for (const status of ['录用','退稿']) {
  const closedId='AE-CLOSED-'+status
  await tools.get('ms_new').execute({manuscript_id:closedId,title:'Closed',status,reminder_days:0,reminder_start:today})
  const result=await call('board')
  assert(![result.tasks,...Object.values(result.dailyTasks)].flat().some(t=>t.id===closedId))
}
const {meta}=await readManuscript(root,id)
meta.decision='小修'
meta.created='2026-01-01'
meta.reminder_start='2026-02-15'
updateRound(meta,{nextRound:true})
assert.equal(meta.created,'2026-01-01')
assert.equal(meta.reminder_start,'2026-02-15')
console.log('PASS creation date, legacy records, independent anchor, cadence, reset, task merge, validation and round persistence')
