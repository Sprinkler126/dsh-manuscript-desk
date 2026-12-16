import assert from 'node:assert/strict'
import {mkdtemp,rm,mkdir,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const {writeManuscript,readManuscript}=await import('../ops.js')
const {pending}=await import('../mail.js')
const {defaultPatterns,subjectMatcher,organize,ruleSettings,saveRules,runDailyRules}=await import('../mail-rules.js')
const id='brainsci-1234567',account='test'
const match=subjectMatcher([id,'MS-12'],defaultPatterns)
assert.deepEqual(match('Re: [Brain Sciences] Manuscript ID: BRAINSCI-1234567 ('+id+')'),{id,known:true})
assert.equal(match('MS-123').id,undefined)
assert.equal(match('MS-12.R1').id,undefined)
assert.ok(match(id+' MS-12').reason)
assert.equal(match('other-123456').known,false)
assert.equal(match('2026-1234567').id,undefined)
assert.equal(subjectMatcher([],'AE-??-####')('AE-AB-1234').id,'ae-ab-1234')
assert.throws(()=>subjectMatcher([],'(.*)+'))
const root=await mkdtemp(join(tmpdir(),'msd-match-'))
const opts={root,folderPrefix:'Manuscripts',account,autoFile:true,flatFolders:true}
const now=new Date(2026,11,17,12)
const mail=(uid,subject)=>({uid,subject,date:now.toISOString(),message_id:uid+'@test.org',from:'test@example.org',
  folder:'INBOX',account_id:account,reference:'ref'+uid,unread:true})
const inbox=[mail(1,id),mail(2,id+' sensors-7654321'),mail(3,'sensors-7654321'),mail(4,'no id'),
  {...mail(5,id),date:'2026-12-01T00:00:00Z'},mail(6,'Re: SENSORS-7654321')]
const folders=['INBOX']
const writes=[]
async function call(name,a) {
  switch(name) {
    case 'mcp__thunderbird__list_accounts':return {accounts:[{account_id:account,from_email:'desk@example.org'}]}
    case 'mcp__thunderbird__search_live_email':{
      assert.equal(a.account,account)
      const results=inbox.filter(m=>m.folder===a.folder && (!a.subject || m.subject.includes(a.subject)))
      return {account,folder:a.folder,results,matched:results.length}
    }
    case 'mcp__thunderbird__imap_list_folders':return {account_id:account,folders}
    case 'mcp__thunderbird__create_folder':
      writes.push('create '+a.name)
      folders.push(a.name)
      return {folder:a.name,created:true}
    case 'mcp__thunderbird__organize_emails':{
      const m=inbox.find(m=>m.reference===a.references[0])
      assert.equal(m.folder,'INBOX')
      writes.push('move '+m.reference)
      m.folder=a.destination
      return {complete:true,results:[{status:'completed',reference:m.reference,account_id:account,source:'INBOX',destination:m.folder}]}
    }
    default:throw Error('Unexpected tool '+name)
  }
}
try {
  await mkdir(join(root,'Manuscripts'))
  await writeManuscript(join(root,'Manuscripts',id+'.md'),{type:'manuscript',manuscript_id:id,title:'Example',status:'外审',
    reviewers:[{name:'Reviewer',email:'test@example.org',status:'已接受',emails:[]}],emails:[]},'## 进度记录',true)
  const rules=await ruleSettings(opts)
  assert.equal(rules.ai,false)
  assert.equal(rules.daily,false)
  const preview=await organize(opts,call,rules,true,+now)
  assert.equal(preview.scanned,5)
  assert.equal(preview.queued,1)
  assert.equal(preview.groups.find(g=>!g.known).count,2)
  assert.deepEqual(writes,[])
  assert.deepEqual(await readdir(root),['Manuscripts'])
  assert.equal((await readManuscript(root,id)).meta.reviewers[0].emails.length,0)
  const result=await organize(opts,call,rules,false,+now)
  assert.deepEqual(result.errors,[])
  assert.equal(result.attached,1)
  assert.equal(result.filed,1)
  assert.deepEqual(writes,['create '+id,'move ref1'])
  assert.equal((await pending(root)).length,1)
  assert.equal((await readManuscript(root,id)).meta.reviewers[0].emails[0].folder,id)
  assert.equal((await organize(opts,call,rules,false,+now)).attached,0)
  assert.equal((await pending(root)).length,1)
  inbox.push(mail(7,id))
  assert.equal((await organize({...opts,autoFile:false},call,rules,false,+now)).attached,1)
  assert.equal(writes.length,2)
  await saveRules(opts,{...rules,daily:true,time:'11:00'})
  assert.equal(await runDailyRules(opts,call,new Date(2026,11,17,10)),undefined)
  const last=await runDailyRules(opts,call,now)
  assert.equal(last.day,'2026-12-17')
  assert.deepEqual(writes,['create '+id,'move ref1','move ref7'])
  assert.equal(await runDailyRules(opts,call,now),undefined)
  assert.equal((await runDailyRules(opts,call,new Date(2026,11,18,12))).day,'2026-12-18')
  console.log('Mail rules PASS')
} finally { await rm(root,{recursive:true,force:true}) }
