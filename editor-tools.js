import { readManuscript, writeManuscript, revision, loadSettings, todayString, appendProgressLine } from './ops.js'
import { check, editReviewer, editorialState, recommendations, transition, validateDate } from './workflow.js'

const text = {type:'string'}
const guards = {
  manuscript_id:{...text,description:'ms_get 返回的完整稿号，保留大小写和修订后缀'},
  revision:{...text,description:'本次 ms_get 返回的版本，不得复用旧值'},
  round:{type:'integer',minimum:1,description:'当前轮次，R2 传 2'},
  expected_status:{...text,description:'当前稿件阶段，照抄 ms_get'},
  note:{...text,description:'本次操作依据，勿粘贴邮件全文'},
  apply:{type:'boolean',description:'默认 false 只预览。编辑已授权且核对无误后传 true'},
}

export function verifyIdentity(meta,id) {
  check(meta.manuscript_id===id,'文件名与稿号不一致，停止写入并核对原稿')
}

function changeReviewer(meta,a,settings) {
  check(!settings.closed.includes(meta.status) && meta.status!=='返修','已结稿或等待返修，不能登记本轮评审')
  const matches=meta.reviewers.filter(r=>r.reviewer_id===a.reviewer_id)
  check(matches.length===1,'当前轮次未找到唯一审稿人')
  const r=matches[0]
  const identity=x=>(x.email || x.name || '').trim().toLowerCase()
  check(identity(r) && identity(r)===a.identity?.trim().toLowerCase() &&
    meta.reviewers.filter(x=>identity(x)===identity(r)).length===1,'审稿人身份不唯一或不匹配，请核对完整邮箱')
  check(r.status===a.expected_reviewer_status,'审稿人状态已变化，请重新读取')
  check(['已接受','已拒绝','已回稿'].includes(a.reviewer_status),'只支持接受邀请、拒审和回稿')
  check(!r.withdrawn && !['已拒绝','已回稿'].includes(r.status),'该审稿人已结束本轮，请在详情核对更正')
  check(a.reviewer_status!=='已接受' || r.status==='邀请中','仅邀请中的审稿人可以接受邀请')
  const patch={reviewer_id:r.reviewer_id,status:a.reviewer_status}
  if (patch.status==='已回稿') {
    check(typeof a.submitted==='string' && a.submitted,'请提供实际回稿日期 YYYY-MM-DD')
    patch.submitted=a.submitted
    if (a.recommendation!==undefined) {
      check(recommendations.includes(a.recommendation),'推荐决定无效')
      patch.recommendation=a.recommendation
    }
  } else check(a.submitted===undefined && a.recommendation===undefined,'未回稿不能填写回稿日期或推荐决定')
  const event=editReviewer(meta,patch)
  return event+' · '+identity(r)+(patch.submitted?' · 回稿 '+patch.submitted:'')
}

function changeStage(meta,a,settings) {
  const before=meta.status
  const oldDue=meta.due || ''
  if (a.due!==undefined) {
    check(typeof a.due==='string','截止日期格式不正确')
    if (a.due) validateDate(a.due)
  }
  if (a.flow!==undefined) {
    check(a.status===undefined,'阶段更正和正式流转必须分开')
    const choice=editorialState(meta,settings).actions.find(x=>x.key===a.flow)
    check(choice,'当前阶段不可执行此操作，请重新读取')
    if (choice.closes || (a.flow==='review' && meta.decision) || ['major','minor','accept','reject','verify','revise','archive'].includes(a.flow)) {
      check(!a.apply || a.confirmed===true,'需编辑明确决定后传 confirmed=true')
    }
    check(!choice.closes || !a.due,'结稿将清空截止日期')
    const cleared = a.flow==='review' && meta.decision ? ' · 清除先前决定 '+meta.decision : ''
    const event=transition(meta,{key:a.flow,due:a.due,reason:a.note},settings)
    return event+cleared+(oldDue && !meta.due?' · 清除截止 '+oldDue:'')
  }
  const changes=[]
  if (a.status!==undefined) {
    check(settings.statuses.includes(a.status),'请使用 ms_get 返回的阶段原文')
    if (before!==a.status) {
      check(!settings.closed.includes(a.status) && !['录用','退稿'].includes(a.status),'结稿请使用正式 flow 或在工作台确认')
      check(!a.apply || a.confirmed===true,'仅限编辑明确更正阶段，需 confirmed=true')
      meta.status=a.status
      changes.push('阶段更正 '+before+' → '+meta.status)
    }
  }
  if (a.due!==undefined && oldDue!==a.due) {
    check(!a.due || !settings.closed.includes(meta.status),'已结稿不能设置截止日期')
    meta.due=a.due
    changes.push('截止 '+(oldDue || '未定')+' → '+(a.due || '清空'))
  }
  check(changes.length || (a.status===undefined && a.due===undefined),'与现有值相同，未写入')
  return 'R'+a.round+' · '+(changes.join(' · ') || '补充进度')
}

export function registerEditorTools(reg,root) {
  for (const reviewer of [false,true]) {
    const fields=reviewer ? {
      reviewer_id:text, identity:{...text,description:'完整邮箱，无邮箱时用唯一全名'},
      expected_reviewer_status:text,reviewer_status:{...text,enum:['已接受','已拒绝','已回稿']},
      submitted:text,recommendation:{...text,enum:recommendations},
    } : {
      flow:{...text,description:'正式流转用 ms_get 的 actions.key。未指定 due 会清空原截止日期'},
      status:{...text,description:'仅更正阶段，不归档、不生成编辑决定，不可与 flow 混用'},
      due:{...text,description:'YYYY-MM-DD，空串清空。单独更正阶段时省略则保留'},
      confirmed:{type:'boolean',description:'仅在编辑明确授权该决定或更正后传 true'},
    }
    const properties={...guards,...fields}
    const required=['manuscript_id','revision','round','expected_status','note']
    if (reviewer) required.push('reviewer_id','identity','expected_reviewer_status','reviewer_status')
    reg({
      name:reviewer?'ms_update_reviewer':'ms_update_status',
      description:(reviewer?'登记本轮单个审稿人的接受、拒审或回稿。不会改变稿件阶段。':'更正稿件阶段、截止或进度，或按 flow 正式流转。不能登记审稿人状态。')+'先 ms_get。默认预览，apply=true 写入，写后再 ms_get 核对。',
      parameters:{type:'object',properties,required,additionalProperties:false},
      output:{schema:{type:'object'},render(_a,v){return [{type:'text',text:JSON.stringify(v)}]}},
      async execute(a={}) {
        check(Object.keys(a).every(k=>Object.hasOwn(properties,k)),'参数不属于该操作')
        check(a.apply===undefined || typeof a.apply==='boolean','apply 必须是布尔值')
        check(typeof a.note==='string' && a.note.trim() && a.note.length<=600,'需要简短操作依据，最多 600 字')
        const id=a.manuscript_id
        check(typeof id==='string' && id && id===id.trim(),'请使用完整稿号')
        const {meta,file,body}=await readManuscript(root,id)
        verifyIdentity(meta,id)
        check(a.revision===revision(meta) && a.round===(meta.rounds?.length || 0)+1 && a.expected_status===meta.status,
          '版本、轮次或阶段不一致，请重新 ms_get 核对，禁止直接重试')
        const settings=await loadSettings(root)
        const input={...a,note:a.note.trim().replace(/\s+/g,' ')}
        const event=reviewer?changeReviewer(meta,input,settings):changeStage(meta,input,settings)
        const line=event+(a.flow?'':' · '+input.note)
        if (a.apply===true) await writeManuscript(file,meta,appendProgressLine(body,todayString()+' · AI 协助 · '+line))
        return {applied:a.apply===true,manuscript_id:id,title:meta.title,round:(meta.rounds?.length || 0)+1,
          status:meta.status,due:meta.due || '',event:line,revision:revision(meta)}
      },
    })
  }
}
