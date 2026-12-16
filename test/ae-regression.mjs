import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Readable} from 'node:stream'
const {phrases,labels}=await import('../phrases.js')
const {enabled,plan,applyAE,summary,qcReport,checklist}=await import('../ae.js')
const {registerPanelRoutes}=await import('../routes.js')
const {writeManuscript,readManuscript,listManuscripts}=await import('../ops.js')
const {overview,editorialState,updateRound}=await import('../workflow.js')
assert.equal(new Set(phrases.map(x=>x.id)).size,73)
for(const c of phrases) {
  assert(c.page>=1 && c.page<=44)
  assert(!/https?:|xxxx|2000 CHF/i.test(c.body))
  for(const [,k] of (c.subject+c.body).matchAll(/\{\{(\w+)\}\}/g))assert(Object.hasOwn(labels,k),k)
}
assert(!enabled({journal:'Other'}))
assert(enabled({manuscript_id:'brainsci-12'}))
assert(!enabled({journal:'Brain Sciences',ae_mode:'off'}))
const id='brainsci-12'
const day='2026-12-16'
const invited={reviewer_id:'a',email:'a@example.org',status:'邀请中',invited_date:'2026-12-10'}
const m={type:'manuscript',manuscript_id:id,status:'外审',title:'AE',target:'2',reviewers:[invited]}
assert.equal(plan(m,day).gap,11)
m.zero_target='10'
assert.equal(plan(m,day).gap,9)
assert.equal(plan(m,'2026-12-12').events[0].when,'2026-12-14')
assert(!plan(m,'2026-12-12').events[0].due)
const record={action:'record',rid:'a',kind:'invite'}
applyAE(m,record,'2026-12-14')
assert.throws(()=>applyAE(m,record,'2026-12-14'))
assert.equal(plan(m,day).active,0)
applyAE(m,record,day)
assert.equal(plan(m,'2026-12-21').events.length,0)
assert.equal(plan(m,day).inactive,1)
for(const n of [30,50])assert(plan({...m,reviewers:Array(n).fill(invited)},day).hints.some(x=>x.includes(n)))
const accepted={...invited,status:'已接受',due_date:'2026-12-18'}
m.reviewers=[accepted]
assert.equal(plan(m,day).required,6)
assert.equal(plan(m,day).events[0].kind,'before')
assert.equal(plan(m,'2026-12-18').events[0].kind,'today')
assert(!plan(m,'2026-12-19').events[0].due)
assert.equal(plan(m,'2026-12-21').events[0].kind,'office')
const author={...m,status:'返修',due:'2026-12-21',revision_type:'大修',revision_sent:'2026-12-14T08:00'}
const t=Date.parse(author.revision_sent)
assert(!plan(author,day,t+172799999).events[0].due)
assert.equal(plan(author,day,t+172800000).events[0].kind,'start')
author.revision_started='Y'
assert.equal(plan(author,'2026-12-18').events[0].kind,'major')
author.revision_type='小修'
author.due='2026-12-17'
assert.equal(plan(author,day).events[0].kind,'minor')
applyAE(author,{action:'record',kind:'minor'},day)
applyAE(author,{action:'record',kind:'due'},'2026-12-17')
assert.equal(plan(author,'2026-12-18').events[0].kind,'office')
assert(!plan({...author,response:'received'},day).events.length)
const report={reviewer_id:'b',email:'b@example.org',status:'已回稿',recommendation:'录用'}
m.reviewers.push(report)
assert.equal(plan(m,day).required,4)
assert.equal(qcReport(m),'')
const qc={action:'qc',rid:'b',data:{country:'UK',papers:'Y',phd:'Y',h:'12',score:'4',related:'Y',ai:'21',self:'1',total:'4',anonymous:'Y',result:'通过',checked:'N'}}
assert.throws(()=>applyAE(m,qc,day))
qc.data.checked='Y'
applyAE(m,qc,day)
assert.match(qcReport(m),/Country: UK/)
assert.equal(plan(m,'2026-12-14').events[0].kind,'early')
assert.throws(()=>applyAE(m,{...qc,data:{...qc.data,anonymous:'N'}},day))
assert.throws(()=>applyAE(m,{...qc,data:{...qc.data,ai:'101'}},day))
assert(!editorialState(m,{closed:[],statuses:[]}).ready)
assert(editorialState({...m,target:'1'},{closed:[],statuses:[]}).ready)
const root=mkdtempSync(join(tmpdir(),'ae-helper-'))
mkdirSync(join(root,'Manuscripts'))
await writeManuscript(join(root,'Manuscripts',id+'.md'),m,'## 进度记录',true)
const routes=new Map()
registerPanelRoutes({logger:console,webServer:{register(r){routes.set(r.path,r)}}},{root})
async function call(name,body) {
  const path='/manuscript-desk/'+name
  const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[])
  req.method=body?'POST':'GET'
  req.url=path+'/'+id
  let code, value
  await routes.get(path).handler(req,{writeHead(status){code=status},end(s){value=JSON.parse(s)}})
  return {code,...value}
}
const first=(await call('manuscripts')).value
const pre={revision:first.revision,ae:{action:'pre',data:Object.fromEntries(checklist.map(([k])=>[k,k==='email'?'待索取':'未检查']))}}
assert.equal((await call('update',{...pre,status:'录用'})).code,400)
assert.equal((await call('update',pre)).code,200)
assert.equal((await call('update',pre)).code,409)
const saved=(await call('manuscripts')).value
assert.equal(saved.precheck.email,'待索取')
assert.equal(saved.reviewers[0].reminders.length,2)
assert.equal(saved.qc,first.qc)
assert.equal((await call('update',{revision:saved.revision,ae:{action:'contact',rid:'a',data:{qualified:'Y',agreed:'2026-12-11',review_link:'https://example.org/review'}}})).code,200)
const rows=await listManuscripts(root)
assert.equal(rows[0].ae.valid,1)
assert(!JSON.stringify(rows).includes('https://example.org'))
assert(!overview(rows).tasks[0].reason.includes('意见已收齐'))
const {meta}=await readManuscript(root,id)
assert.equal(meta.reviewers[0].agreed,'2026-12-11')
meta.decision='大修'
meta.response='Updated'
updateRound(meta,{nextRound:true})
meta.reviewers=[{...report,reviewer_id:'new-id',recommendation:'小修'}]
const text=summary(meta)
assert.match(text,/Round 1[\s\S]*Reviewer 2: Accept[\s\S]*Round 2[\s\S]*Reviewer 2: Minor revision/)
assert(!text.includes('@'))
assert(!meta.author_log.length)
console.log('PASS 73 templates, reminders, recruitment, QC, summary, pre-check, HTTP validation, persistence')
