import { enabled, plan } from './ae.js'
import { randomUUID } from 'node:crypto'
import { conflict } from './storage.js'
import { reviewOverdue, todayString, REVIEWER_STATUSES } from './ops.js'

export function check(ok, message) {
  if (!ok) throw Object.assign(new Error(message), { statusCode: 400 })
}
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000

export function overview(rows, today = todayString()) {
  const tasks = []
  const durations = [], turnaround = []
  let invited = 0, accepted = 0, overdue = 0, active = 0
  for (const m of rows) {
    const reviewers = m.reviewer_summary
    const notices = []
    let priority = Infinity
    const add = (reason, rank = 1, kind = 'action') => {
      priority = Math.min(priority,rank)
      if (reason) notices.push({ kind, label:reason })
    }
    let reports = 0, committed = 0
    if (m.decided && days(m.started, m.decided) >= 0) durations.push(days(m.started, m.decided))
    for (const r of reviewers) {
      invited++
      if (r.withdrawn) accepted++
      if (['已接受','已回稿','逾期'].includes(r.status)) { accepted++; committed++ }
      if (r.status === '已回稿') {
        reports++
        if (days(r.invited_date, r.submitted) >= 0) turnaround.push(days(r.invited_date, r.submitted))
      }
      if (m.closed || ['返修','终审'].includes(m.status) || ['已拒绝','已回稿'].includes(r.status)) continue
      if (m.ae) {
        if (reviewOverdue(r,today)) overdue++
        continue
      }
      const name = r.name || '审稿人'
      if (reviewOverdue(r,today)) {
        overdue++
        add(name + ' 审稿逾期，请催审', 0)
      } else if (r.status === '邀请中' && days(r.invited_date, today) >= 5) add(name + ' 邀请已满 5 天，请跟进')
      else if (r.status === '邀请中' && r.due_date && r.due_date < today) add(name + ' 邀请已超期，请确认是否补邀')
    }
    const pending = reviewers.filter(r => r.status === '邀请中').length
    Object.assign(m, { reports, committed, pending, refused: reviewers.filter(r => r.status === '已拒绝').length })
    if (m.closed) continue
    active++
    if (m.reminder_date===today) add('周期提醒 · '+(m.reminder_days===0?'每天':'间隔 '+m.reminder_days+' 天'),1,'reminder')
    const returned = m.status === '返修' && m.returned
    const due = returned ? '' : m.due
    const left = due ? days(today,due) : NaN
    if (left <= 7) add('', left <= 0 ? 0 : 3)
    if (m.ae) {
      for (const msg of m.ae.hints) add(msg)
      for (const e of m.ae.events.filter(e=>e.due)) add((e.kind==='office'?'':'核对系统通知 · ')+e.label,e.urgent?0:1)
    }
    if (m.status === '返修') {
      if (returned) add('已记录作者回复，请核对返修')
    } else if (m.status === '初审') add('待初审，请核对稿件材料')
    else if (m.status === '终审') add('待终审，请确认编辑决定')
    else if (m.decision) add('已有编辑决定，请核对稿件阶段')
    else if (m.ae && m.status==='外审') {
      if (!notices.length) add('等待审稿进展',2,'waiting')
    }
    else if (reports >= m.target) add('意见已收齐，请准备编辑决定')
    else if (reviewers.length || m.status === '外审') {
      const gap = m.target - committed - pending
      if (gap > 0) add('建议补邀 '+gap+' 人')
      else if (committed < m.target && !notices.length) add('等待邀请回复',2,'waiting')
    }
    if (!Number.isFinite(priority)) continue
    const deadline = !Number.isFinite(left) ? '' : left < 0 ? '已逾期 '+(-left)+' 天'
      : left === 0 ? '今天截止' : '剩余 '+left+' 天'
    const reason = notices.map(n=>n.label).join('；')
    tasks.push({ id:m.id, priority, due, deadline, reason, notices,
      group:['紧急处理','需要我操作','等待他人','即将到期'][priority],
      pending, reports, target:m.target, committed })
  }
  const mean = values => values.length ? (values.reduce((a,b) => a+b,0) / values.length).toFixed(1) + ' 天' : '—'
  const stats = { 进行中: active, 邀请接受率: invited ? Math.round(100*accepted/invited)+'%' : '—',
    逾期审稿人: overdue, 平均回稿用时: mean(turnaround), 平均决定用时: mean(durations) }
  return { tasks: tasks.sort((a,b) => a.priority-b.priority || (a.due || '9999').localeCompare(b.due || '9999') || a.id.localeCompare(b.id)), stats }
}

const moves = {
  review: ['送外审','外审'],
  final: ['提交终审','终审'],
  major: ['大修','返修'],
  minor: ['小修','返修'],
  revise: ['收到返修，重新外审','外审'],
  verify: ['收到返修，编辑复核','终审'],
  accept: ['录用','录用'],
  reject: ['退稿','退稿'],
}

export function editorialState(meta, settings) {
  const completed = meta.reviewers.filter(r => r.status === '已回稿')
  const target = Number(meta.target || 2)
  const pending = meta.reviewers.filter(r => r.status === '邀请中').length
  const active = meta.reviewers.filter(r => ['已接受','逾期'].includes(r.status)).length
  const need = Math.max(0, target - completed.length - active)
  const closed = settings.closed.includes(meta.status)
  const waiting = meta.status === '返修'
  const ae=enabled(meta) ? plan(meta,todayString()) : null
  const ready = (ae ? ae.valid : completed.length) >= target
  const split = new Set(completed.map(r => r.recommendation?.trim()).filter(Boolean)).size > 1
  let hint = '等待 '+active+' 位审稿人回稿'
  let choices = ['final','major','minor','reject']
  if (closed) {
    choices = []
    hint = '已结稿。如需更正，请先在顶部调整稿件阶段。'
  } else if (waiting) {
    choices = ['revise','verify','reject']
    hint = meta.response ? '已记录作者回复，请选择复审方式' : '等待作者返修，可在下方登记回复和修订稿'
  } else if (meta.status === '初审') {
    choices = ['review','reject','minor']
    hint = '核对期刊范围与材料完整性，再决定送审、退修或退稿'
  } else if (meta.status === '终审') {
    choices = ['accept','minor','major','reject','review']
    hint = '核对审稿意见和作者回复，确认最终决定'
  } else if (ready) hint = '意见已收齐，请核对后提交终审'
  else if (ae && meta.status==='外审') hint=ae.hints.join('；') || '等待合格报告'
  else if (need) hint = pending >= need ? '等待邀请回复，还需 '+need+' 人接受' :
    '建议补邀 '+(need-pending)+' 人，另有 '+pending+' 人待回复'
  if (!closed && !waiting && split) hint += '。推荐意见不一致，可追加独立评审'
  if (!closed && !waiting && meta.decision?.trim() && !['初审','终审'].includes(meta.status)) choices.push('archive')
  const available = {...moves,archive:['归档并开启下一轮',meta.status]}
  const actions = choices.filter(k => settings.statuses.includes(available[k][1])).map(key => {
    const [label,to] = available[key]
    return { key, label, to, closes:settings.closed.includes(to) }
  })
  return { closed, waiting, hint, actions, ready, reports:completed.length, pending, active }
}

export function transition(meta, flow, settings) {
  const state = editorialState(meta,settings)
  const action = state.actions.find(a => a.key === flow.key)
  check(action,'稿件阶段已变化，请重新打开详情')
  const { key,label,to,closes } = action
  const from = meta.status
  const round = (meta.rounds || []).length+1
  const due = String(flow.due || '')
  if (due) { validateDate(due); check(due >= todayString(),'新阶段截止日期不能早于今天') }
  const reason = String(flow.reason || '').trim()
  const archive = key === 'revise' || key === 'verify'
  if (key === 'review' && meta.decision) {
    meta.decision = ''
    meta.decided = ''
  }
  if (key === 'archive') {
    updateRound(meta,{nextRound:true})
  } else if (archive) {
    check(meta.decision?.trim(),'请先补录上轮决定')
    check(meta.response?.trim() || meta.attachments?.trim(),'请先登记作者回复或修订稿')
    updateRound(meta,{nextRound:true})
  } else if (['major','minor','accept','reject'].includes(key)) {
    if (to==='返修') Object.assign(meta,{revision_type:label,revision_started:'',revision_sent:'',author_log:[]})
    meta.decision = label + (reason ? ' · '+reason : '')
    meta.decided = todayString()
  }
  meta.status = to
  meta.due = closes ? '' : due
  return 'R'+round+(archive || key === 'archive'?' → R'+(round+1):'')+' · '+from+' → '+to+' · '+label+
    (reason?' · '+reason:'')+(meta.due?' · 截止 '+meta.due:'')
}

export function reminderStart(value, today=todayString()) {
  if (value===undefined) return today
  check(typeof value==='string','提醒起算日期无效')
  validateDate(value)
  check(value>='1000-01-01' && value<='9899-12-31','起算日期超出可用范围')
  return value
}

export function validateDate(s) {
  const time = Date.parse(s)
  check(/^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(time) && new Date(time).toISOString().startsWith(s),'日期无效')
}

export function updateRound(meta, a) {
  const today = todayString()
  if (a.nextRound) {
    const { reviewers, emails, decision, response, attachments, started, decided, target, due, status } = meta
    check(decision?.trim(), '请先保存本轮编辑决定')
    meta.rounds = [...(meta.rounds || []), { number: String((meta.rounds || []).length+1), started, decided, status,
      target: target || '2', due, decision, response, attachments, reviewers, emails,
      author_log:meta.author_log || [],revision_type:meta.revision_type || '',revision_sent:meta.revision_sent || '',revision_started:meta.revision_started || '' }]
    Object.assign(meta,{author_log:[],revision_type:'',revision_sent:'',revision_started:''})
    Object.assign(meta, { reviewers: [], emails: [], started: today, decided: '', decision: '', response: '', attachments: '', due: '' })
    return '开启第 ' + (meta.rounds.length+1) + ' 轮审稿'
  }
  const { target, decision, response, attachments } = a.round
  check(Number.isInteger(+target) && +target >= 1 && +target <= 100, '目标人数应为 1–100 的整数')
  check([decision,response,attachments].every(v => typeof v === 'string'), '轮次信息不完整')
  if (meta.decision !== decision) meta.decided = decision.trim() ? today : ''
  Object.assign(meta, { target: String(+target), decision, response, attachments })
  return '更新本轮审稿记录'
}

export const recommendations = ['录用','小修','大修','退稿']

export function correctHistory(meta, change) {
  const round = meta.rounds?.find(r => r.number === change.number)
  check(round,'历史轮次不存在，请刷新后重试')
  check(!!change.fields !== !!change.reviewer,'请分别保存轮次信息和审稿人')
  if (change.reviewer) {
    round.reviewers ??= []
    round.emails ??= []
    const event = editReviewer(round,change.reviewer,true)
    return '更正 R'+round.number+' 历史 · '+event
  }
  const labels = { target:'目标人数',started:'开始日期',due:'截止日期',decided:'决定日期',
    decision:'编辑决定',response:'作者回复',attachments:'附件',status:'归档阶段' }
  const changed = []
  for (const [k,v] of Object.entries(change.fields)) {
    check(Object.hasOwn(labels,k) && typeof v === 'string','历史字段无效')
    const value = v.trim()
    if (value === (round[k] || '')) continue
    if (k === 'target') check(/^(?:[1-9]\d?|100)$/.test(value),'目标人数应为 1–100 的整数')
    if (k === 'decision' || k === 'status') check(value,'编辑决定和归档阶段不能为空')
    if (value && ['started','due','decided'].includes(k)) validateDate(value)
    round[k] = value
    changed.push(labels[k])
  }
  check(changed.length,'未修改历史记录')
  check(!round.started || !round.decided || round.started <= round.decided,'决定日期不能早于开始日期')
  check(!round.started || !round.due || round.started <= round.due,'截止日期不能早于开始日期')
  return '更正 R'+round.number+' 历史 · '+changed.join('、')
}

export function editReviewer(meta, patch, historical = false) {
  const i = meta.reviewers.findIndex(r => r.reviewer_id === patch.reviewer_id)
  if (patch.reviewer_id && i < 0) throw conflict()
  if (patch.remove) {
    check(i >= 0, '审稿人不存在')
    const [removed] = meta.reviewers.splice(i,1)
    meta.emails.push(...removed.emails)
    return '移除审稿人 '+(removed.name || removed.email)+'，邮件转入稿件往来'
  }
  const r = meta.reviewers[i] || { reviewer_id: randomUUID(), emails: [] }
  if (patch.recommendation !== undefined && patch.recommendation !== r.recommendation) {
    check(patch.recommendation === '' || recommendations.includes(patch.recommendation),'推荐决定无效')
  }
  const previous = r.status || '新增'
  const oldDue = r.due_date
  const changedReport=['review','recommendation','status','email'].some(k=>typeof patch[k]==='string' && patch[k].trim()!==(r[k] || ''))
  if (r.qc && changedReport) Object.assign(r.qc,{result:'待复核',checked:'N'})
  if (typeof patch.email==='string' && patch.email.trim()!==r.email && r.review_link) r.review_link=''
  for (const k of ['name','email','affiliation','status','invited_date','due_date','recommendation','review','submitted']) {
    if (typeof patch[k] === 'string') r[k] = patch[k].trim()
  }
  check((r.name || r.email) && REVIEWER_STATUSES.includes(r.status), '请检查审稿人姓名、邮箱和状态')
  check(!r.email || !meta.reviewers.some(x => x !== r && x.email?.trim().toLowerCase() === r.email.toLowerCase()),'本轮已邀请该邮箱，请编辑已有审稿人')
  if (!historical && i < 0 && !r.invited_date) r.invited_date = r.submitted || todayString()
  if (r.status === '已回稿') r.submitted ||= historical ? '' : todayString()
  else r.submitted = ''
  for (const date of [r.invited_date,r.due_date,r.submitted]) if (date) validateDate(date)
  check(!r.due_date || !r.invited_date || r.due_date >= r.invited_date,'截止日期不能早于邀请日期')
  check(!r.submitted || ((!r.invited_date || r.submitted >= r.invited_date) && r.submitted <= todayString()),'回稿日期须在邀请日至今天之间')
  if (i < 0) meta.reviewers.push(r)
  const change = previous === r.status ? '更新记录' : previous+' → '+r.status
  if (previous !== r.status) r.withdrawn = r.status === '已拒绝' && ['已接受','逾期'].includes(previous)
  return (historical ? '' : 'R'+((meta.rounds || []).length+1)+' · ')+(r.name || r.email)+' · '+change+
    (oldDue !== r.due_date ? ' · 截止 '+(r.due_date || '未定') : '')+
    (r.status === '已回稿' && r.recommendation ? ' · 建议'+r.recommendation : '')
}
