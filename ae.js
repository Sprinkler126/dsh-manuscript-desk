// Brain Sciences rules only apply to matching manuscripts or explicit opt-in.
export const checklist = [
  ['notes','ME 备注与初筛问题',6],['email','机构邮箱与作者信息',29],['correspond','通讯作者',3],
  ['first','共同一作',3],['contribution','作者贡献',30],['coi','利益冲突',30],
  ['human','人体研究伦理',30],['animal','动物研究伦理',31],['consent','知情同意',31],
  ['apc','APC 确认',6],['layout','初步排版与引用',6],['image','原始图片',3],
  ['copyright','图片版权',7],['open','开放评审',9],['ai','GenAI 声明',10],
  ['detection','检测报告与隐形文字',10],['ga','图文摘要（建议）',8]
]
export const states = ['未检查','已通过','待索取','待作者回复','不适用','需上报']
export const qcFields = {
  country:'Country', papers:'Publications ≥8 (5 years)', phd:'PhD', h:'H-index',
  score:'Report score', related:'Related to manuscript', ai:'AI share (%)',
  self:'Self-citations', total:'Total recommended', anonymous:'Anonymous'
}
const requireValue = (ok,message) => {
  if (!ok) throw Object.assign(new Error(message),{statusCode:400})
}
const day = 86400000
const dateAt = (date,n) => new Date(Date.parse(date)+n*day).toISOString().slice(0,10)
const weekday = date => new Date(date).getUTCDay()
function workday(date) {
  return [0,6].includes(weekday(date)) ? dateAt(date,weekday(date)===6?2:1) : date
}
export function enabled(m) {
  return m.ae_mode ? m.ae_mode==='on' : /^brainsci-/i.test(m.manuscript_id) || /^(brain sciences|brainsci)$/i.test(m.journal?.trim())
}
export function warnings(q) {
  const out = []
  if (q.anonymous==='N') out.push('报告含身份信息')
  if (+q.total>3) out.push('推荐文献超过 3 篇')
  if (+q.self>0) out.push('核对自引相关性')
  if (q.related==='N') out.push('核对报告相关性')
  if (q.papers==='N' || q.phd==='N') out.push('核对资格')
  return out
}
export function plan(m,today,now=Date.now()) {
  const reviewers=m.reviewers || []
  const pending=reviewers.filter(r=>r.status==='邀请中')
  const active=pending.filter(r=>r.qualified!=='N' && !r.reminders?.some(e=>e.kind==='invite'))
  const agreed=reviewers.filter(r=>['已接受','已回稿','逾期'].includes(r.status) && r.qualified!=='N')
  const reports=reviewers.filter(r=>r.status==='已回稿')
  const valid=reports.filter(r=>r.qc?.result==='通过' && r.qualified!=='N')
  const target=Number(m.target || 2)
  const first=!m.rounds?.length
  const goal=first?3:target
  const initialFloor=[Number(m.zero_target || 12),6,4][agreed.length] || 0
  const required=Math.max(first?initialFloor:0,target-agreed.length)
  const gap=valid.length>=target?0:Math.max(0,required-active.length)
  const hints=[], events=[]
  function schedule(r,kind,date,label,urgent=false) {
    if (!date || !Number.isFinite(Date.parse(date))) return
    const when=workday(date)
    events.push({rid:r?.reviewer_id || '',kind,when,label:(r?(r.name || r.email)+' · ':'')+label,urgent,
      due:when<=today && workday(today)===today})
  }
  if (m.status==='初审') {
    const needs=checklist.filter(([k])=>m.precheck?.[k]==='待索取')
    if (needs.length) hints.push('向作者索取 '+needs.map(([,name])=>name).join('、'))
  }
  if (m.status==='外审') {
    if (valid.length>=target) hints.push('合格报告已达标，请核对编辑决定')
    else {
      if (gap) hints.push('有效邀请 '+active.length+'/'+required+'，建议补邀 '+gap+' 人')
      if (first && reviewers.length<15 && Number.isFinite(Date.parse(m.started)) && today<=dateAt(m.started,2)) hints.push('核对前两天 Zone 1 邀请是否达到 15 人')
      if (!agreed.length && reviewers.length>=30) hints.push(reviewers.length>=50?'已邀至少 50 人仍无人接受，请寻求办公室协助':'已邀至少 30 人仍无人接受，请咨询 Tutor / QC')
    }
    if (reports.length>valid.length) hints.push((reports.length-valid.length)+' 份报告待核对 QC 或资格')
    for (const r of reviewers) {
      if (r.qualified==='N') continue
      const log=(r.reminders || []).filter(e=>e.date<=today)
      const invites=log.filter(e=>e.kind==='invite')
      if (r.status==='邀请中' && valid.length<target && invites.length<2) {
        const from=invites.at(-1)?.date || r.invited_date
        if (Number.isFinite(Date.parse(from))) schedule(r,'invite',dateAt(from,2),'邀请跟进 '+(invites.length+1)+'/2')
      }
      if (!['已接受','逾期'].includes(r.status)) continue
      const due=r.due_date || ''
      const history=log.filter(e=>e.due===due && e.kind!=='invite')
      const last=history.at(-1)
      if (last?.date===today) continue
      if (valid.length>=target) {
        if (!history.some(e=>e.kind==='enough')) schedule(r,'enough',today,'报告已足，确认进度')
        continue
      }
      const dated=Number.isFinite(Date.parse(due))
      if (r.status==='逾期' || (dated && due<today)) {
        if (!history.some(e=>e.kind==='office')) schedule(r,'office',dated?dateAt(due,1):today,'逾期，申请办公室提醒',true)
      } else if (dated && today===due) schedule(r,'today',due,'今天截止',true)
      else if (dated && dateAt(due,-2)<=today && !history.some(e=>e.kind==='before')) schedule(r,'before',dateAt(due,-2),'截止前催审')
      else if (valid.length===1 && !history.some(e=>['early','before'].includes(e.kind))) schedule(r,'early',today,'已收一份有效报告，询问进度')
      else if (dated) {
        const next=history.some(e=>e.kind==='before')?'today':'before'
        schedule(r,next,next==='today'?due:dateAt(due,-2),next==='today'?'截止当天催审':'截止前催审')
      }
    }
  }
  if (m.status==='返修' && !m.response && !m.attachments) {
    const due=m.due || ''
    const log=(m.author_log || []).filter(e=>e.date<=today && e.due===due)
    const type=m.revision_type || m.decision?.slice(0,2)
    const offset=type==='大修'?3:type==='小修'?1:0
    const start=Date.parse(m.revision_sent)
    if (!offset) hints.push('请确认大修或小修')
    if (!Number.isFinite(start) && m.revision_started!=='Y') hints.push('请登记返修通知时间以核对 48 小时提醒')
    if (log.at(-1)?.date!==today && !log.some(e=>e.kind==='office')) {
      if (log.length>=2 || (log.some(e=>e.kind==='start') && m.revision_started!=='Y')) schedule(null,'office',today,'确认仍无回复后申请办公室提醒')
      else if (due && due<=today) schedule(null,due===today?'due':'over',due,'催交返修稿',true)
      else if (offset && Number.isFinite(Date.parse(due)) && dateAt(due,-offset)<=today && !log.some(e=>['major','minor'].includes(e.kind)))
        schedule(null,offset===3?'major':'minor',dateAt(due,-offset),type+'截止前提醒')
      else if (m.revision_started!=='Y' && !log.length && now-start>=2*day) schedule(null,'start',today,'已满 48 小时，请确认是否开始返修')
      else if (Number.isFinite(Date.parse(due))) {
        const advance=offset && !log.some(e=>['major','minor'].includes(e.kind))
        schedule(null,advance?(offset===3?'major':'minor'):'due',dateAt(due,advance?-offset:0),'返修截止提醒')
      }
    }
  }
  return {enabled:enabled(m),agreed:agreed.length,unverified:agreed.filter(r=>r.qualified!=='Y').length,goal,
    active:active.length,required,gap,valid:valid.length,reports:reports.length,target,hints,events,
    inactive:pending.filter(r=>r.reminders?.filter(e=>e.kind==='invite').length>=2).length}
}

export function summary(m) {
  const names=new Map(), lines=[]
  const decisions={'录用':'Accept','小修':'Minor revision','大修':'Major revision','退稿':'Reject'}
  for (const [i,round] of [...(m.rounds || []),m].entries()) {
    const records=[]
    for (const r of round.reviewers || []) {
      const key=r.email?.trim().toLowerCase() || r.reviewer_id || i+'-'+records.length
      if (!names.has(key)) names.set(key,names.size+1)
      const value=r.status==='已回稿' ? decisions[r.recommendation] || 'Recommendation pending' :
        r.status==='已拒绝' ? (r.withdrawn?'Withdrew':'Declined') : 'Awaiting review'
      records.push('Reviewer '+names.get(key)+': '+value)
    }
    if (round.response || round.attachments) records.push('Author response or revised files recorded')
    if (records.length) lines.push('Round '+(i+1)+'\n'+records.join('\n'))
  }
  return lines.length?'Summary of Review\n'+lines.join('\n\n'):''
}
export function qcReport(m) {
  const reports=m.reviewers.filter(r=>r.status==='已回稿')
  if (!reports.length || reports.some(r=>Object.keys(qcFields).some(k=>!r.qc?.[k]))) return ''
  return reports.map((r,i)=>'R'+(i+1)+'\n'+Object.entries(qcFields).map(([k,label])=>label+': '+r.qc[k]).join('\n')).join('\n\n')
}

export function applyAE(m,a,today) {
  const r=a.rid && m.reviewers.find(x=>x.reviewer_id===a.rid)
  requireValue(!a.rid || r,'审稿人不存在')
  const data=a.data
  if (a.action==='record') {
    requireValue(enabled(m),'请先在规则设置中启用手册提醒')
    const event=plan(m,today).events.find(e=>e.rid===(a.rid || '') && e.kind===a.kind && e.due)
    requireValue(event,'提醒已记录或当前无需提醒')
    const entry={kind:a.kind,date:today,due:(r?r.due_date:m.due) || ''}
    if (r) (r.reminders ??= []).push(entry)
    else (m.author_log ??= []).push(entry)
    return '已确认处理 · '+event.label
  }
  requireValue(data && typeof data==='object','缺少表单')
  function fields(keys) {
    return Object.fromEntries(keys.map(k=>{
      requireValue(typeof data[k]==='string' && data[k].length<=1500,'字段无效 '+k)
      return [k,data[k].trim()]
    }))
  }
  if (a.action==='pre') {
    const pre=fields(checklist.map(([k])=>k))
    requireValue(Object.values(pre).every(x=>states.includes(x)),'检查结果无效')
    m.precheck=pre
    return '保存初审清单'
  }
  if (a.action==='rules') {
    const f=fields(['ae_mode','zero_target','revision_type','revision_sent','revision_started','ms_link','author_email'])
    requireValue(['on','off',''].includes(f.ae_mode) && ['10','12'].includes(f.zero_target) &&
      ['大修','小修',''].includes(f.revision_type) && ['Y','N',''].includes(f.revision_started),'规则设置无效')
    requireValue(!f.revision_sent || (/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(f.revision_sent) && Number.isFinite(Date.parse(f.revision_sent))),'返修通知时间无效')
    requireValue(!f.ms_link || /^https:\/\/\S+$/i.test(f.ms_link),'稿件链接须使用 HTTPS')
    Object.assign(m,f)
    return '更新手册规则和稿件联系信息'
  }
  if (a.action==='contact' && r) {
    const f=fields(['qualified','agreed','review_link'])
    requireValue(['Y','N',''].includes(f.qualified) && (!f.review_link || /^https:\/\/\S+$/i.test(f.review_link)),'资格或审稿链接无效')
    requireValue(!f.agreed || (/^\d{4}-\d\d-\d\d$/.test(f.agreed) && Number.isFinite(Date.parse(f.agreed)) && dateAt(f.agreed,0)===f.agreed && f.agreed<=today && (!r.invited_date || f.agreed>=r.invited_date)),'同意日期无效')
    Object.assign(r,f)
    return '更新审稿人资格和联系信息'
  }
  if (a.action==='qc' && r?.status==='已回稿') {
    const q=fields([...Object.keys(qcFields),'result','checked'])
    requireValue(['待复核','通过','不通过'].includes(q.result) && ['Y','N'].includes(q.checked),'QC 状态无效')
    for (const k of ['papers','phd','related','anonymous']) requireValue(['Y','N',''].includes(q[k]),'请选择 Y/N')
    for (const k of ['h','score','ai','self','total']) requireValue(!q[k] || (/^\d+(\.\d+)?$/.test(q[k]) && Number.isFinite(+q[k]) && (['score','ai'].includes(k) || Number.isInteger(+q[k]))),'QC 数值无效')
    requireValue(+q.ai<=100 && (!q.total || +q.self<=+q.total),'请核对 AI 占比和自引数')
    if (q.result==='通过') {
      requireValue(Object.values(q).every(Boolean) && q.anonymous==='Y' && r.qualified!=='N','请补全 QC、确认匿名和资格')
      requireValue((!warnings(q).length && r.recommendation!=='录用') || q.checked==='Y','请先确认已完成额外复核')
    }
    r.qc=q
    return '报告 QC · '+(r.name || r.email)+' · '+q.result
  }
  requireValue(false,'未知的助手操作')
}
