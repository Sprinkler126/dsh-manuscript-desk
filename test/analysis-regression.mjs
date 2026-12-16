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
// A busy INBOX, one missing link, one fixture placeholder and one verified live email.
const busyId='JML-TEST-99'
await invoke('ms_new',{manuscript_id:busyId,title:'Busy Inbox'})
const fixture=await readManuscript(root,busyId)
const entry={folder:'INBOX',subject:'Re: '+busyId,date:todayString(),direction:'inbound'}
fixture.meta.emails=['<demo-message-id@example.invalid>','<missing>','<target>'].map(id=>({...entry,id}))
await writeManuscript(fixture.file,fixture.meta,fixture.body)
const liveCalls=[]
tools.set('mcp__thunderbird__search_live_email',{execute:async a=>{
  liveCalls.push(a)
  assert.ok(a.subject || (a.since && a.until))
  return {account:a.account,folder:'INBOX',matched:2766,truncated:true,results:[
    ...Array.from({length:99},(_,i)=>({message_id:'<other'+i+'>',reference:'wrong'})),
    {message_id:'<target>',subject:entry.subject,reference:'correct'}]}
}})
tools.set('mcp__thunderbird__get_email',{execute:async a=>{
  assert.equal(a.reference,'correct')
  return {account:'demo',folder:'INBOX',message_id:'<target>',body:'Test report',from:'r@example.invalid'}
}})
assert.equal((await api({id:busyId,action:'start'})).count,2)
const busyJob=JSON.parse(tasks.at(-1).prompt.match(/\{"manuscript_id".*?\}/)[0])
const data=JSON.parse((await invoke('ms_analysis_input',busyJob)).text)
assert.equal(liveCalls[0].subject,busyId)
assert.equal(data.emails.length,1)
assert.equal(data.skippedCount,1)
assert.equal(data.emails[0].index,1)
await invoke('ms_analysis_submit',{...busyJob,results:[{index:1,basis:'received',next:'verify',action:'Note'}]})
const after=await api()
assert.equal(after.cards.find(c=>c.id===busyId).mid,'<target>')
assert.match(after.candidates.find(c=>c.id===busyId).error,/1 封暂未分析/)
console.log('OK  bounded INBOX lookup, demo filtering and partial submission')
console.log('OK  isolated analysis sessions, verified input, editor decisions, persistent audit log and stale results')

// A short reply requires a past report, an invitation in Sent and a related INBOX thread.
const manuscript='REV-301'
await invoke('ms_new',{manuscript_id:manuscript,title:'Thread lookup',status:'外审'})
const sample=await readManuscript(root,manuscript)
const contact='reviewer+tag@example.invalid'
const linked={folder:manuscript,id:'<previous>',subject:'Previous round',direction:'inbound',date:'2026-05-01'}
sample.meta.rounds=[{number:'1',reviewers:[{email:contact,emails:[linked]}],emails:[]}]
sample.meta.emails=[{...linked,id:'<anchor>',subject:'Re: '+manuscript,date:'2026-06-01'}]
await writeManuscript(sample.file,sample.meta,sample.body)
const hdr=(mid,subject,fields={})=>({message_id:'<'+mid+'>',subject,from:contact,date:'2026-05-31',reference:mid,...fields})
const inside=hdr('anchor','Re: '+manuscript)
const invite=hdr('invite','Invitation to review',{to:contact,from:'editor@example.invalid'})
const reply=hdr('reply','Re: details',{in_reply_to:'<anchor>'})
const report=hdr('previous','Previous round')
const historyHeaders=[inside,report]
const calls=[]
tools.set('mcp__thunderbird__list_accounts',{execute:async()=>({accounts:[{account_id:'demo',sent_folder:'Sent Items'}]})})
tools.set('mcp__thunderbird__search_live_email',{execute:async a=>{
  calls.push(a)
  const results=a.folder===manuscript?historyHeaders:a.folder==='Sent Items'?[invite]:
    [inside,reply,reply,hdr('foreign','Re: MS-2026-002'),hdr('unrelated','Vacation'),
     hdr('other','REV-3010'),hdr('fake','REV-301',{from:'x'+contact}),hdr('inbox-1','REV-301'),
     hdr('REV-301-ignored','REV-301'),hdr('MS-2026-001A','REV-301'),hdr('exact','Re: [REV-301] Update')]
  return {account:a.account,folder:a.folder,results,truncated:a.folder==='INBOX'}
}})
tools.set('mcp__thunderbird__get_email',{execute:async({reference})=>{
  const h=[inside,invite,reply,report].find(x=>x.reference===reference)
  assert.ok(h)
  return {...h,account:'demo',folder:h===invite?'Sent Items':h===reply?'INBOX':manuscript,
    body:'Private evidence '+reference+' '.repeat(1800),in_reply_to:h===inside?'<invite>':h.in_reply_to}
}})
const {queueMail}=await import('../mail.js')
await queueMail(root,{message_id:'REV-301-ignored',folder:'INBOX',reason:'unknown'},true)
await queueMail(root,{message_id:'REV-301-ignored',action:'ignore'})
await api({id:manuscript,action:'start'})
assert.ok(tasks.at(-1).prompt.includes('ms_analysis_search'))
const lookupJob=JSON.parse(tasks.at(-1).prompt.match(/\{"manuscript_id".*?\}/)[0])
const find=async fields=>JSON.parse((await invoke('ms_analysis_search',{...lookupJob,index:1,...fields})).text)
await assert.rejects(find({}),/来信序号/)
await invoke('ms_analysis_input',lookupJob)
await assert.rejects(find({token:jobs[0].token}))
await assert.rejects(find({index:2}))
await assert.rejects(find({read_key:'forged'}))
const old=(await find({scope:'linked',keyword:'PREVIOUS'})).results
assert.equal(old.length,1)
assert.equal(old[0].round,1)
assert.ok(!old[0].body && !old[0].reference)
const sent=(await find({scope:'sent',contact:contact.toUpperCase()})).results
assert.equal(calls.at(-1).folder,'Sent Items')
assert.equal(calls.at(-1).recipient,contact)
assert.equal(sent[0].mid,'<invite>')
const inbox=await find({scope:'inbox',contact})
assert.equal(calls.at(-1).sender,contact)
assert.ok(inbox.truncated)
assert.deepEqual(inbox.results.map(x=>x.mid).sort(),['<exact>','<inbox-1>','<reply>'])
const prior=await find({read_key:old[0].read_key})
assert.equal(prior.body.length,1600)
assert.equal(prior.truncated,true)
assert.ok((await find({read_key:sent[0].read_key})).body.includes('invite'))
await find({read_key:inbox.results.find(x=>x.mid==='<reply>').read_key})
await assert.rejects(find({read_key:old[0].read_key}),/3 次/)
await assert.rejects(find({contact:'unknown@example.invalid',scope:'sent'}),/邮箱/)
await find({scope:'inbox'})
assert.equal(calls.at(-1).subject,manuscript)
await find({scope:'linked'})
await assert.rejects(find({}),/6 次/)
await invoke('ms_analysis_submit',{...lookupJob,results:[{index:1,action:'Note',basis:'Earlier invitation',next:'Check reply'}]})
await assert.rejects(find({}))
const savedCards=(await api()).cards.filter(x=>x.id===manuscript)
assert.equal(savedCards.length,1)
assert.equal(savedCards[0].sources.length,3)
assert.ok(!JSON.stringify(savedCards).includes('Private evidence'))
assert.equal((await readManuscript(root,manuscript)).meta.emails.length,1)
console.log('OK  scoped correspondence lookup, Sent/INBOX, verified threads, limits and source history')
