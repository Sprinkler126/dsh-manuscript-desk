import assert from 'node:assert/strict'
import { mkdtempSync,readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
const { registerManuscriptTools } = await import('../tools.js')
const { registerPanelRoutes } = await import('../routes.js')
const { readManuscript,writeManuscript,todayString } = await import('../ops.js')

const root=mkdtempSync(join(tmpdir(),'ms-analysis-'))
const tasks=[],tools=new Map(),routes=new Map()
const ctx={tools:{register:t=>tools.set(t.name,t),get:n=>tools.get(n)},webServer:{register:r=>routes.set(r.path,r)}}
const options={root,account:'demo'}
registerManuscriptTools(ctx,options)
registerPanelRoutes(ctx,options,{getSchedule:()=>({create:async req=>{tasks.push(req);return {id:'task-'+tasks.length}}})})
async function api(body,expected=200) {
  let status,result
  await routes.get('/manuscript-desk/analysis').handler(
    Object.assign(Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]),{method:body?'POST':'GET'}),
    {writeHead:v=>status=v,end:v=>result=JSON.parse(v)})
  assert.equal(status,expected,JSON.stringify(result.error))
  return result.value
}
const first='MS-2026-001',second='MS-2026-002'
const mails={}
for (const id of [first,second]) {
  await tools.get('ms_new').execute({manuscript_id:id,title:'测试 '+id})
  const ms=await readManuscript(root,id)
  mails[id]=['A','B'].map(n=>({id:'<'+id+n+'>',folder:id,date:todayString(),subject:n+' 的意见',direction:'inbound'}))
  Object.assign(ms.meta,{status:'外审',rounds:[{number:'1',decision:'大修',response:'已增加实验'}],
    reviewers:['A','B'].map((name,i)=>({name,email:name+'@example.invalid',status:'已接受',emails:[mails[id][i]]})),
    emails:[{id:'<out>',direction:'outbound'}]})
  await writeManuscript(ms.file,ms.meta,ms.body)
}
tools.set('mcp__thunderbird__search_live_email',{execute:async({folder,account})=>({folder,account,
  results:mails[folder].map(m=>({message_id:m.id,reference:folder+m.subject[0]}))})})
tools.set('mcp__thunderbird__get_email',{execute:async({reference})=>({
  account:'demo',folder:reference.slice(0,-1),message_id:'<'+reference+'>',
  from:reference.at(-1)+'@example.invalid',body:'原文仅供分析 '+reference})})
const invoke=(n,a)=>tools.get(n).execute(a)
for (const id of [first,second]) assert.equal((await api({id,action:'start'})).count,2)
assert.equal(tasks.length,2)
assert.ok(tasks.every(t=>t.target.kind==='new' && t.timing.kind==='after'))
await api({id:first,action:'start'},400)
const jobs=tasks.map(t=>JSON.parse(t.prompt.match(/\{"manuscript_id".*?\}/)[0]))
assert.notEqual(jobs[0].token,jobs[1].token)
await assert.rejects(invoke('ms_analysis_input',{...jobs[0],manuscript_id:second}))
for (const job of jobs) {
  const input=JSON.parse((await invoke('ms_analysis_input',job)).text)
  assert.equal(input.history.previous[0].decision,'大修')
  assert.ok(input.emails.every(m=>m.body.includes(job.manuscript_id)))
  const results=input.emails.map(({index})=>({index,basis:'Additional experiments requested',next:'核对数据',action:'Review Submitted',recommendation:'Major Revision'}))
  if(job.manuscript_id===second) {
    results[0].recommendation='Reject'
    results[1].action='Invitation Accepted'
  }
  await assert.rejects(invoke('ms_analysis_submit',{...job,results:results.slice(1)}))
  await invoke('ms_analysis_submit',{...job,results})
  await assert.rejects(invoke('ms_analysis_submit',{...job,results}))
}
const list=await api()
assert.equal(list.cards.length,4)
assert.equal(list.cards.find(c=>c.id===second && c.label==='A').patch.recommendation,'退稿')
assert.ok(list.cards.some(c=>c.id===second && c.kind==='note'))
assert.equal(list.candidates.length,0)
const [a,b]=list.cards.filter(c=>c.id===first).sort((a,b)=>a.label.localeCompare(b.label))
const read=()=>readManuscript(root,first)
assert.equal((await read()).meta.reviewers[0].status,'已接受')
await api({id:first,key:a.key,action:'accept'})
await api({id:first,key:a.key,action:'accept'},400)
const saved=await read()
assert.equal(saved.meta.status,'外审')
assert.equal(saved.meta.reviewers[0].recommendation,'大修')
assert.equal(saved.meta.reviewers[0].status,'已回稿')
const before=readFileSync(saved.file,'utf8')
await api({id:first,key:b.key,action:'reject'})
assert.equal(readFileSync(saved.file,'utf8'),before)
const history=(await api()).cards.filter(c=>c.id===first)
assert.ok(history.every(c=>c.handledDay===todayString() && c.handled && !JSON.stringify(c).includes('原文仅供分析')))
assert.deepEqual(history.map(c=>c.state).sort(),['已接受','已拒绝'].sort())
const other=await readManuscript(root,second)
await writeManuscript(other.file,other.meta,other.body+'update')
const stale=(await api()).cards.find(c=>c.id===second)
assert.ok(stale.stale)
await api({id:second,key:stale.key,action:'accept'},409)
await api({id:second,key:stale.key,action:'retry'})
assert.equal((await api()).candidates[0].count,1)
await api({id:second,action:'start'})
const retry=JSON.parse(tasks.at(-1).prompt.match(/\{"manuscript_id".*?\}/)[0])
tools.set('mcp__thunderbird__get_email',{execute:async()=>({account:'wrong',body:'unexpected'})})
await assert.rejects(invoke('ms_analysis_input',retry),/邮件来源/)
assert.match((await api()).candidates[0].error,/邮件来源/)
assert.equal((await api()).cards.length,4)
console.log('OK  isolated analysis sessions, verified input, editor decisions, persistent audit log and stale results')
