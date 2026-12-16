import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const { registerManuscriptTools }=await import('../tools.js')
const { readManuscript, writeManuscript, todayString }=await import('../ops.js')
const { addresses, subjectConflict }=await import('../thunderbird.js')
const root=mkdtempSync(join(tmpdir(),'desk-editor-'))
const tools=new Map()
registerManuscriptTools({tools:{register:t=>tools.set(t.name,t)}},{root})
const run=(name,args)=>tools.get(name).execute(args)
const id='JML-2026-0042.R1'
const title='What’s “New” in AI? O\'Brien, A/B & C: a 2 × 2 study [Part I] #4'
const authors='Smith, Jane A.; García-López, José; O’Neill, Anne-Marie'
const email="Anne.O'Neill+Review@Example.invalid"
const header='"O’Neill, Anne-Marie" <'+email+'> (Corresponding Reviewer)'
assert.deepEqual([...addresses(header)],[email.toLowerCase()])
assert.deepEqual([...addresses('"alias@else.invalid" <mailto:A+tag@example.invalid>')],['a+tag@example.invalid'])
assert.equal(subjectConflict('RE: ['+id+'] '+title,id,[id,'JML-2026-0042']),false)
assert.equal(subjectConflict('Fwd: '+id+' Invitation to review','JML-2026-0042',[id]),true)
assert.equal(subjectConflict('Re: JML-2026-00420','JML-2026-0042',[]),true)
assert.equal(subjectConflict(id+' and JML-2026-1000',id,[id,'JML-2026-1000']),true)
await assert.rejects(run('ms_new',{manuscript_id:id,title,status:'Accepted'}))
await assert.rejects(run('ms_new',{manuscript_id:id,title,due:'2026-02-30'}))
await run('ms_new',{manuscript_id:id,title,authors,status:'外审',due:'2099-01-12'})
const ms=await readManuscript(root,id)
ms.meta.rounds=[{number:'1',decision:'Major Revision',reviewers:[]}]
ms.meta.reviewers=[email,'other@example.invalid'].map((email,i)=>({name:'Anne-Marie O’Neill',email,
  reviewer_id:'editor-test-'+i,status:'邀请中',invited_date:'2001-01-01',emails:[]}))
await writeManuscript(ms.file,ms.meta,ms.body)
const get=()=>run('ms_get',{manuscript_id:id})
const protect=v=>({manuscript_id:id,revision:v.revision,round:v.round,expected_status:v.status,note:'Editor instruction'})
const initial=await get()
assert.equal(initial.title,title)
assert.equal(initial.authors,authors)
assert.equal(initial.round,2)
const rendered=tools.get('ms_get').output.render({},initial)[0].text
for(const value of [email,initial.revision,'editor-test-0']) assert.ok(rendered.includes(value))
const original=readFileSync(ms.file,'utf8')
const reviewer={...protect(initial),reviewer_id:'editor-test-0',identity:email.toLowerCase(),expected_reviewer_status:'邀请中',reviewer_status:'已接受'}
const rv=overrides=>run('ms_update_reviewer',{...reviewer,apply:true,...overrides})
const stage=overrides=>run('ms_update_status',{...protect(initial),apply:true,...overrides})
assert.equal((await rv({apply:false})).applied,false)
for(const wrong of [{identity:'other@example.invalid'},{identity:'Anne-Marie O’Neill'},{reviewer_id:'editor-test-1'},
  {expected_reviewer_status:'已接受'},{round:1},{expected_status:'初审'},{reviewer_status:'已回稿'},
  {recommendation:'录用'},{status:'录用'},{revision:''}]) await assert.rejects(rv(wrong))
for(const wrong of [{status:'Accepted'},{status:'录用',confirmed:true},{flow:'accept',confirmed:true},{flow:'major'},
  {status:'返修'},{flow:'reject'},{due:'01/02/2026'},{due:'2026-02-29'},{round:1}]) await assert.rejects(stage(wrong))
assert.equal(readFileSync(ms.file,'utf8'),original)
await rv({})
await assert.rejects(stage({due:'2099-01-14'}))
const accepted=await get()
assert.equal(accepted.status,'外审')
assert.equal(accepted.reviewers[1].status,'邀请中')
await rv({...protect(accepted),expected_reviewer_status:'已接受',reviewer_status:'已回稿',submitted:todayString(),recommendation:'大修'})
const filed=await get()
assert.equal(filed.reviewers[0].recommendation,'大修')
assert.equal(filed.status,'外审')
const change={...protect(filed),flow:'major',due:'2099-05-01',note:'Editor decided major revision'}
const preview=await stage({...change,apply:false})
assert.equal(preview.status,'返修')
assert.equal((await get()).status,'外审')
await stage({...change,confirmed:true})
const revised=await get()
assert.equal(revised.status,'返修')
assert.equal(revised.due,'2099-05-01')
assert.match(revised.decision,/大修/)
await assert.rejects(stage({...protect(revised),flow:'revise',confirmed:true}))
const final=await readManuscript(root,id)
assert.match(final.body,/外审 → 返修/)
assert.equal(final.meta.rounds[0].decision,'Major Revision')
assert.equal(final.meta.rounds.length,1)
console.log('OK  English metadata, similar IDs, duplicate names, preview, guarded reviewer and manuscript changes')
