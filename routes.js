import { defaultPatterns, organize, ruleSettings, saveRules } from './mail-rules.js'
import { checklist, states, qcFields, plan, summary, qcReport, applyAE } from './ae.js'
import { phrases, labels } from './phrases.js'
import { analysisList, startAnalysis, decideAnalysis } from './analysis.js'
import { hostTools, flatFolderAllowed } from './thunderbird.js'
import { locked, conflict } from './storage.js'
import { reminderStart, correctHistory, recommendations, editorialState, transition, overview, editReviewer, updateRound, check } from './workflow.js'
import { pending,queueMail,changeMail,syncMailbox,folderId } from './mail.js'
import { join } from 'node:path'
/**
 * Host-side HTTP API for the manuscript panel: /manuscript-desk/* JSON
 * routes over the shared ops module, mirroring the taskboard route style.
 * Reads are always safe; writes are limited to status/due/notes and email
 * attach/detach — the same mutations the model tools expose.
 * @module dsh-manuscript-desk/routes
 */
import {
  DEFAULT_STATUSES,
  readManuscript,
  writeManuscript,
  listManuscripts, manuscriptDays,
  appendProgressLine,
  todayString, manuscriptDates, reminderDays,
  loadStatuses,
  loadSettings, revision,
  saveSettings,
  deleteManuscript,
  loadEmailAutomation,
  saveEmailAutomation,
  localTimeZone,
} from './ops.js'
import {
  EMAIL_TASK_TITLE,
  emailTaskMarker,
  normalizeDailyTime,
  displayDailyTime,
  buildEmailTaskPrompt,
} from './mail-task.js'

export const ROUTE_PREFIX = '/manuscript-desk'

const MAX_BODY_BYTES = 1024 * 1024

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(body)
}

function sendOk(res, value) { sendJson(res, 200, { ok: true, value }) }

function sendErr(res, status, code, message) {
  sendJson(res, status, { ok: false, error: { code, message } })
}

async function readBody(req, limit = MAX_BODY_BYTES) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.length
    if (total > limit) throw Object.assign(new Error('request body too large'), { statusCode: 413 })
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function parseJsonBody(raw) {
  if (!raw) return {}
  try { return JSON.parse(raw) } catch { throw Object.assign(new Error('invalid JSON body'), { statusCode: 400 }) }
}

function normalizeId(v) { return String(v ?? '').trim() }
/** Sanitize reviewer array from the panel; preserve nested emails when omitted. */
function normalizeReviewersInput(raw, existing) {
  if (!Array.isArray(raw)) return null
  const out = []
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i]
    if (!r || typeof r !== 'object') continue
    const name = normalizeId(r.name)
    const email = normalizeId(r.email)
    if (!name && !email) continue
    const prev = existing.find(x => r.reviewer_id ? x.reviewer_id === r.reviewer_id :
      email ? x.email === email : x.name === name)
    out.push({
      ...prev, name,
      affiliation: normalizeId(r.affiliation),
      email,
      status: normalizeId(r.status) || '邀请中',
      invited_date: normalizeId(r.invited_date),
      due_date: normalizeId(r.due_date),
      emails: prev?.emails || [],
    })
  }
  return out
}

/** Default statuses shown as board columns (kept for backwards compatibility). */
export const BOARD_COLUMNS = DEFAULT_STATUSES

function managedTask(task,marker) {
  return typeof task?.prompt==='string' && task.prompt.split(/\r?\n/,1)[0]===marker
}

export async function pauseManagedAI(options,schedule) {
  const state=await loadEmailAutomation(options.root)
  if (!schedule) {
    check(!state.taskId,'自动化服务不可用，无法确认原 AI 任务是否暂停')
    return
  }
  const marker=emailTaskMarker(options.root)
  const listed=await schedule.list({limit:500})
  check(Array.isArray(listed?.items),'无法读取 AI 定时任务')
  const tasks=new Map(listed.items.map(task=>[task.id,task]))
  if (state.taskId && !tasks.get(state.taskId)?.prompt) {
    const saved=await schedule.view({id:state.taskId})
    check(saved && (!saved.code || saved.code==='schedule_not_found'),'无法核实原 AI 定时任务')
    if (!saved.code) tasks.set(saved.id,saved)
  }
  for (const task of tasks.values()) {
    if (!managedTask(task,marker) || task.status!=='active') continue
    const result=await schedule.edit({id:task.id,action:'update',patch:{active:false}},undefined,AbortSignal.timeout(30000))
    check(result?.status==='paused','未能暂停 AI 定时任务，请检查自动化服务')
  }
}

/** Register panel routes on ctx.webServer; returns the disposal. */
export function registerPanelRoutes(ctx, options, access = {}) {
  const { root } = options
  const webServer = ctx.webServer
  if (webServer === undefined) {
    ctx.logger.warn('manuscript-desk: webServer unavailable; panel API disabled')
    return () => {}
  }
  const disposers = []
  const reg = route => disposers.push(webServer.register({
    ...route,
    async handler(req,res) {
      try { return await route.handler(req,res) }
      catch (e) { return sendErr(res,e.statusCode || 500,'request_failed',e.message) }
    },
  }))
  const getSchedule = access.getSchedule ?? (() => ctx.get?.('schedule'))
  const emailTaskMarkerValue = emailTaskMarker(root)
  const fallbackTimeZone = options.emailTimeZone || localTimeZone()
  const fallbackTime = displayDailyTime(options.emailTime || '09:00')

  /** Strip internal fields before returning a schedule task to the panel. */
  function taskSummary(task) {
    if (!task || task.code) return null
    const timeZone = task.kind === 'daily' ? task.timeZone : fallbackTimeZone
    let nextRunLocal = null
    if (typeof task.scheduledAt === 'string') {
      try {
        nextRunLocal = new Intl.DateTimeFormat('zh-CN', {
          year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', hour12: false,
          timeZone,
        }).format(new Date(task.scheduledAt))
      } catch { nextRunLocal = task.scheduledAt }
    }
    return {
      id: task.id,
      title: task.title,
      status: task.status,
      kind: task.kind,
      time: task.kind === 'daily' ? displayDailyTime(task.time) : null,
      timeZone,
      scheduledAt: task.scheduledAt ?? null,
      nextRunLocal,
      updatedAt: task.updatedAt ?? null,
    }
  }

  function scheduleTarget() {
    const create = {}
    if (options.sessionCwd) create.cwd = options.sessionCwd
    if (options.agentPreset) create.agentPreset = options.agentPreset
    return { kind: 'new', create }
  }

  function dailyTiming(time, timeZone) {
    const normalized = normalizeDailyTime(time)
    if (!normalized) throw Object.assign(new Error('时间格式应为 HH:mm'), { statusCode: 400 })
    try {
      new Intl.DateTimeFormat('en-US', { timeZone }).format()
    } catch {
      throw Object.assign(new Error('时区无效，请使用 IANA 时区，如 Asia/Shanghai'), { statusCode: 400 })
    }
    return { kind: 'daily', daily: { time: normalized, time_zone: timeZone } }
  }

  async function findManagedTask(schedule, state) {
    if (state.taskId) {
      try {
        const current = await schedule.view({ id: state.taskId })
        if (current && !current.code && managedTask(current,emailTaskMarkerValue)) {
          return current
        }
      } catch { /* fall through to list search */ }
    }
    try {
      const listed = await schedule.list({ limit: 500 })
      const found = (Array.isArray(listed?.items) ? listed.items : [])
        .find(t => managedTask(t,emailTaskMarkerValue))
      if (found) return found
    } catch { /* unavailable or provider error */ }
    return null
  }

  async function createManagedTask(schedule, time, timeZone, active) {
    const created = await schedule.create({
      title: EMAIL_TASK_TITLE,
      prompt: buildEmailTaskPrompt(options, emailTaskMarkerValue),
      timing: dailyTiming(time, timeZone),
      target: scheduleTarget(),
    }, undefined, AbortSignal.timeout(30000))
    if (!created || created.code) throw new Error('创建自动化任务失败')
    if (active) return created
    const paused = await schedule.edit({
      id: created.id,
      action: 'update',
      patch: { active: false },
    }, undefined, AbortSignal.timeout(30000))
    return paused && !paused.code ? paused : created
  }

  async function updateManagedTask(schedule, task, time, timeZone, active) {
    const updated = await schedule.edit({
      id: task.id,
      action: 'update',
      patch: {
        title: EMAIL_TASK_TITLE,
        prompt: buildEmailTaskPrompt(options, emailTaskMarkerValue),
        timing: dailyTiming(time, timeZone),
        target: scheduleTarget(),
        active,
      },
    }, undefined, AbortSignal.timeout(30000))
    if (updated?.code === 'schedule_not_found') throw Object.assign(new Error('自动化任务不存在'), { statusCode: 404 })
    if (updated?.code === 'schedule_conflict') throw Object.assign(new Error('自动化任务已被其他操作修改，请刷新后重试'), { statusCode: 409 })
    return updated
  }

  function automationPayload(task, time, timeZone) {
    return {
      available: true,
      task: taskSummary(task),
      autoFile: options.autoFile === true,
      needsRefresh: Boolean(task && task.prompt !== buildEmailTaskPrompt(options,emailTaskMarkerValue)),
      time: displayDailyTime(time),
      timeZone,
      defaultTime: fallbackTime,
      defaultTimeZone: fallbackTimeZone,
      account: options.account,
      root: options.root,
      lookbackHours: options.emailLookbackHours,
      reportDir: options.reportDir || `${options.root}/邮件整理`,
      sessionCwd: options.sessionCwd,
    }
  }

  const callTool = hostTools(ctx)
  reg({
    kind:'exact',path:ROUTE_PREFIX+'/analysis',
    async handler(req,res) {
      if (req.method==='GET') return sendOk(res,await analysisList(root))
      if (req.method!=='POST') return sendErr(res,405,'method_not_allowed','GET or POST only')
      const a=parseJsonBody(await readBody(req))
      check(typeof a.id==='string' && a.id,'缺少稿号')
      if (a.action==='start') return sendOk(res,await startAnalysis(root,a.id,getSchedule(),scheduleTarget()))
      return sendOk(res,await decideAnalysis(root,a))
    },
  })

  reg({
    kind: 'exact', path: ROUTE_PREFIX + '/mail-review',
    async handler(req,res) {
      if (req.method !== 'POST') return sendErr(res,405,'method_not_allowed','POST only')
      try { sendOk(res, await queueMail(root, parseJsonBody(await readBody(req)))) }
      catch (e) { sendErr(res,e.statusCode || 500,'mail_failed',e.message) }
    },
  })

  // GET /manuscript-desk/board — full board snapshot (columns + rows).
  reg({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/board`,
    handler: async (_req, res) => {
      const today=todayString()
      const dates=[-2,-1,0,1,2].map(offset=>new Date(Date.parse(today)+offset*86400000).toISOString().slice(0,10))
      const byDay=await manuscriptDays(root,dates,today)
      const rows=byDay[today]
      const dailyTasks={}
      for (const date of dates) {
        if (date!==today) dailyTasks[date]=overview(byDay[date],date).tasks
      }
      const { statuses: configured, closed } = await loadSettings(root)
      const extras = [...new Set(rows.map(r => r.status).filter(s => s && !configured.includes(s)))]
      const statuses = [...configured, ...extras]
      const columns = statuses.map(status => ({
        status,
        manuscripts: rows.filter(r => r.status === status),
      }))
      sendOk(res, { phrases, labels, checklist, states, qcFields, columns, rows, today, dailyTasks, statuses, closed, ...overview(rows,today), pending: await pending(root) })
    },
  })

  // GET/POST /manuscript-desk/settings — customizable board statuses.
  reg({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/settings`,
    handler: async (req, res) => {
      if (req.method === 'GET') {
        return sendOk(res, await loadSettings(root))
      }
      if (req.method !== 'POST') return sendErr(res, 405, 'method_not_allowed', 'GET or POST only')
      try {
        const a = parseJsonBody(await readBody(req))
        let statuses = Array.isArray(a.statuses)
          ? a.statuses.map(s => normalizeId(s)).filter(Boolean)
          : null
        if (!statuses || statuses.length === 0) {
          return sendErr(res, 400, 'bad_request', 'statuses must be a non-empty array')
        }
        statuses = [...new Set(statuses)]
        if (statuses.length > 30) return sendErr(res, 400, 'bad_request', 'too many statuses')
        // Rename migration: move manuscripts whose status matches a renamed stage.
        const renames = Array.isArray(a.renames)
          ? a.renames.filter(r => r && typeof r.from === 'string' && typeof r.to === 'string' && r.from !== r.to)
          : []
        // Removed-status migration: move manuscripts to a still-existing status.
        const migrationMap = new Map()
        const rawMigrations = Array.isArray(a.migrations) ? a.migrations : []
        for (const m of rawMigrations) {
          if (!m || typeof m.from !== 'string' || typeof m.to !== 'string') continue
          const from = normalizeId(m.from)
          const to = normalizeId(m.to)
          if (!from || !to || from === to) continue
          if (!statuses.includes(to)) {
            return sendErr(res, 400, 'bad_request', `迁移目标状态不存在：${to}`)
          }
          migrationMap.set(from, to)
        }
        for (const { from, to } of renames) {
          check(statuses.includes(to), '重命名目标无效')
          migrationMap.set(from,to)
        }
        await locked(join(root,'settings.json'), async () => {
          const old = await loadSettings(root)
          if (a.revision && a.revision !== old.revision) throw conflict()
          const closed = a.closed ?? old.closed.map(s => renames.find(r => r.from === s)?.to || s).filter(s => statuses.includes(s))
          check(Array.isArray(closed) && closed.every(s => statuses.includes(s)), '结稿状态无效')
          const rows = await listManuscripts(root)
          const changes = []
          for (const row of rows) {
            const to = migrationMap.get(row.status)
            if (!to) {
              check(!old.statuses.includes(row.status) || statuses.includes(row.status), '请为已有稿件选择迁移目标')
              continue
            }
            const ms = await readManuscript(root,row.id)
            if (revision(ms.meta) !== row.revision) throw conflict()
            changes.push({ ...ms, to, from: row.status })
          }
          const done = []
          try {
            for (const ms of changes) {
              const label = renames.some(r => r.from === ms.from) ? '状态重命名' : '删除状态迁移'
              ms.meta.status = ms.to
              await writeManuscript(ms.file, ms.meta, appendProgressLine(ms.body,
                todayString()+' · '+label+'：'+ms.from+' → '+ms.to))
              done.push(ms)
            }
            await saveSettings(root, { statuses, closed })
          } catch (e) {
            const failed = []
            for (const ms of done) {
              ms.meta.status = ms.from
              try { await writeManuscript(ms.file,ms.meta,ms.body) }
              catch (err) { failed.push(ms.file+' '+err.message) }
            }
            if (failed.length) throw new Error(e.message+'；回滚失败：'+failed.join('、'))
            throw e
          }
        })
        return sendOk(res, { statuses })
      } catch (error) {
        const status = error?.statusCode ?? 500
        return sendErr(res, status, 'settings_failed', error instanceof Error ? error.message : String(error))
      }
    },
  })

  reg({
    kind:'exact',
    path:ROUTE_PREFIX+'/mail-rules',
    async handler(req,res) {
      const payload=rules=>({...rules,defaultPatterns,account:options.account,
        warning:access.getAIWarning?.() || '',
        autoFile:!!(options.autoFile && options.flatFolders),hours:options.emailLookbackHours || 24})
      const rules=await ruleSettings(options)
      if(req.method==='GET') return sendOk(res,payload(rules))
      if(req.method!=='POST') return sendErr(res,405,'method_not_allowed','GET or POST only')
      const a=parseJsonBody(await readBody(req))
      if(a.action==='settings') {
        const next=await saveRules(options,a,()=>pauseManagedAI(options,getSchedule()))
        return sendOk(res,payload(next))
      }
      check(['preview','run'].includes(a.action),'未知的整理操作')
      return sendOk(res,await organize(options,callTool,rules,a.action==='preview'))
    },
  })

  // GET/POST /manuscript-desk/email-automation — review-mail workflow button and DSH Automation task.
  reg({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/email-automation`,
    handler: async (req, res) => {
      const schedule = getSchedule()
      if (req.method === 'GET') {
        try {
          const state = await loadEmailAutomation(root)
          const savedTime = state.time || fallbackTime
          const savedTimeZone = state.timeZone || fallbackTimeZone
          if (!schedule) {
            return sendOk(res, {
              available: false,
              reason: '当前 DSH 没有启用自动化任务服务（schedule），暂时无法启动或设置定时整理。',
              task: null,
              time: displayDailyTime(savedTime),
              timeZone: savedTimeZone,
              defaultTime: fallbackTime,
              defaultTimeZone: fallbackTimeZone,
              account: options.account,
              root: options.root,
              lookbackHours: options.emailLookbackHours,
              reportDir: options.reportDir || `${options.root}/邮件整理`,
              sessionCwd: options.sessionCwd,
            })
          }
          let task = await findManagedTask(schedule, state)
          let changed = false
          if (task && state.taskId !== task.id) { state.taskId = task.id; changed = true }
          if (!task && state.taskId) { delete state.taskId; changed = true }
          if (changed) await saveEmailAutomation(root, state)
          let time = displayDailyTime(savedTime)
          let timeZone = savedTimeZone
          if (task?.kind === 'daily') {
            time = displayDailyTime(task.time)
            timeZone = task.timeZone
          }
          return sendOk(res, automationPayload(task, time, timeZone))
        } catch (error) {
          const status = error?.statusCode ?? 500
          return sendErr(res, status, 'automation_failed', error instanceof Error ? error.message : String(error))
        }
      }
      if (req.method !== 'POST') return sendErr(res, 405, 'method_not_allowed', 'GET or POST only')
      try {
        if (!schedule) {
          return sendErr(res, 503, 'automation_unavailable', '当前 DSH 没有启用自动化任务服务（schedule）')
        }
        const a = parseJsonBody(await readBody(req))
        const action = normalizeId(a.action)
        check((await ruleSettings(options)).ai,'请先在邮件整理设置中开启 AI 增强整理')
        const state = await loadEmailAutomation(root)
        const currentTime = state.time || fallbackTime
        const currentTimeZone = state.timeZone || fallbackTimeZone

        if (action === 'run') {
          let task = await findManagedTask(schedule, state)
          if (!task) task = await createManagedTask(schedule, currentTime, currentTimeZone, false)
          const prompt = buildEmailTaskPrompt(options,emailTaskMarkerValue)
          if (task.prompt !== prompt) {
            const saved = await schedule.edit({id:task.id,action:'update',patch:{prompt}},undefined,AbortSignal.timeout(30000))
            if (saved?.prompt !== prompt) throw new Error('整理规则未更新，请重新保存定时设置')
          }
          const ran = await schedule.run({ id: task.id }, AbortSignal.timeout(30000))
          if (ran?.code === 'schedule_not_found') return sendErr(res, 404, 'schedule_not_found', '自动化任务不存在')
          if (ran?.code === 'schedule_execution_pending') {
            return sendErr(res, 409, 'execution_pending', '上一次邮件整理仍在运行，请稍后再试')
          }
          state.taskId = task.id
          state.time = displayDailyTime(currentTime)
          state.timeZone = currentTimeZone
          await saveEmailAutomation(root, state)
          return sendOk(res, {
            ...automationPayload(ran, currentTime, currentTimeZone),
            started: true,
            sessionId: ran?.lastDelivery?.targetSessionId ?? null,
          })
        }

        if (action === 'schedule') {
          if (typeof a.enabled !== 'boolean') return sendErr(res, 400, 'bad_request', 'enabled 需为布尔值')
          const time = normalizeId(a.time) || displayDailyTime(currentTime)
          const timeZone = normalizeId(a.timeZone) || currentTimeZone
          dailyTiming(time, timeZone)
          let task = await findManagedTask(schedule, state)
          if (!task && !a.enabled) {
            state.time = displayDailyTime(time)
            state.timeZone = timeZone
            await saveEmailAutomation(root, state)
            return sendOk(res, automationPayload(null, time, timeZone))
          }
          if (!task) {
            task = await createManagedTask(schedule, time, timeZone, true)
          } else {
            task = await updateManagedTask(schedule, task, time, timeZone, a.enabled)
          }
          state.taskId = task.id
          state.time = displayDailyTime(time)
          state.timeZone = timeZone
          await saveEmailAutomation(root, state)
          return sendOk(res, automationPayload(task, time, timeZone))
        }

        return sendErr(res, 400, 'bad_request', 'action 必须是 run 或 schedule')
      } catch (error) {
        const status = error?.statusCode ?? 500
        return sendErr(res, status, 'automation_failed', error instanceof Error ? error.message : String(error))
      }
    },
  })

  // GET /manuscript-desk/manuscripts/:id — one manuscript with emails and progress preview.
  reg({
    kind: 'prefix',
    path: `${ROUTE_PREFIX}/manuscripts`,
    handler: async (req, res) => {
      const target = new URL(req.url ?? '/', 'http://x')
      const parts = target.pathname.split('/').filter(Boolean)
      const id = parts[2]
      if (!id) return sendErr(res, 400, 'bad_request', 'missing manuscript id')
      try {
        const { meta, body } = await readManuscript(root, decodeURIComponent(id))
        sendOk(res, {
          ...manuscriptDates(meta,body),
          ae:plan(meta,todayString()), precheck:meta.precheck || {}, author_log:meta.author_log || [],
          summary:summary(meta),qc:qcReport(meta),
          rules:{ae_mode:meta.ae_mode || '',zero_target:meta.zero_target || '12',revision_type:meta.revision_type || '',
            revision_sent:meta.revision_sent || '',revision_started:meta.revision_started || '',ms_link:meta.ms_link || '',author_email:meta.author_email || ''},
          recommendations, editorial: editorialState(meta,await loadSettings(root)),
          revision: revision(meta), rounds: meta.rounds || [], target: meta.target || '2',
          response: meta.response || '', decision: meta.decision || '', attachments: meta.attachments || '',
          manuscript_id: meta.manuscript_id || decodeURIComponent(id),
          title: meta.title || '',
          authors: meta.authors || '',
          status: meta.status || '',
          due: meta.due || '',
          journal: meta.journal || '',
          category: meta.category || '',
          tags: Array.isArray(meta.tags) ? meta.tags : [],
          reviewers: Array.isArray(meta.reviewers) ? meta.reviewers : [],
          emails: Array.isArray(meta.emails) ? meta.emails : [],
          body,
          body_preview: body.split('\n').slice(0, 40).join('\n'),
        })
      } catch (e) {
        return sendErr(res, e.code === 'ENOENT' ? 404 : e.statusCode || 500, 'read_failed', e.message)
      }
    },
  })

  // POST /manuscript-desk/manuscripts/:id — update status/due/note.
  reg({
    kind: 'prefix',
    path: `${ROUTE_PREFIX}/update`,
    handler: async (req, res) => {
      if (req.method !== 'POST') return sendErr(res, 405, 'method_not_allowed', 'POST only')
      const target = new URL(req.url ?? '/', 'http://x')
      const parts = target.pathname.split('/').filter(Boolean)
      const id = parts[2]
      if (!id) return sendErr(res, 400, 'bad_request', 'missing manuscript id')
      try {
        const raw = await readBody(req)
        const a = parseJsonBody(raw)
        const { meta, body, file } = await readManuscript(root, decodeURIComponent(id))
        const oldStatus = meta.status
        if (a.revision && a.revision !== revision(meta)) throw conflict()
        const settings = await loadSettings(root)
        const statuses = settings.statuses
        let event = ''
        if (a.ae) {
          check(a.revision && Object.keys(a).every(k=>['revision','ae'].includes(k)), '助手操作需单独提交并校验版本')
          check(!settings.closed.includes(oldStatus),'已结稿，无法更新助手记录')
          event=applyAE(meta,a.ae,todayString())
        }
        if (a.history) {
          check(a.revision && Object.keys(a).every(k => ['revision','history'].includes(k)), '历史更正需要单独提交并校验版本')
          event = correctHistory(meta,a.history)
        }
        if (a.flow) {
          check(a.revision && Object.keys(a).every(k=>['revision','flow'].includes(k)),'阶段操作需要独立提交并校验版本')
          event = transition(meta,a.flow,settings)
        }
        if (a.reviewer || a.reviewers || a.nextRound || a.round) check(!settings.closed.includes(oldStatus),'请先重新打开已结稿的稿件')
        if (a.status && a.status !== oldStatus) check(statuses.includes(a.status), '状态无效')
        if (a.reminder_days!==undefined || a.reminder_start!==undefined) {
          check(a.revision,'设置提醒周期需要校验稿件版本')
          const period=reminderDays(a.reminder_days===undefined?meta.reminder_days ?? -1:a.reminder_days)
          const start=reminderStart(a.reminder_start,meta.reminder_start || todayString())
          if (period!==Number(meta.reminder_days ?? -1) || start!==meta.reminder_start) {
            meta.reminder_days=String(period)
            meta.reminder_start=start
            const label=period===0?'每天':'间隔 '+period+' 天'
            const schedule=settings.closed.includes(a.status || oldStatus)?'结稿期间全部提醒暂停':
              '提醒日期 '+manuscriptDates(meta,body).reminder_date
            event=period<0?'周期提醒关闭 · 起算 '+start:
              '提醒周期 · '+label+' · 起算 '+start+' · '+schedule
          }
        }
        let changed = !!event
        let reviewersChanged = false
        if (typeof a.status === 'string' && statuses.includes(a.status)) {
          if (meta.status !== a.status) { meta.status = a.status; changed = true }
        }
        if (typeof a.title === 'string' && a.title.trim() !== '') {
          if (meta.title !== a.title.trim()) { meta.title = a.title.trim(); changed = true }
        }
        if (typeof a.authors === 'string') {
          const v = a.authors.trim()
          if ((meta.authors || '') !== v) { meta.authors = v; changed = true }
        }
        if (a.due !== undefined) {
          const v = normalizeId(a.due)
          if ((meta.due || '') !== v) { meta.due = v; changed = true }
        }
        if (typeof a.journal === 'string') {
          const v = a.journal.trim()
          if ((meta.journal || '') !== v) { meta.journal = v; changed = true }
        }
        if (typeof a.category === 'string') {
          const v = a.category.trim()
          if ((meta.category || '') !== v) { meta.category = v; changed = true }
        }
        if (a.reviewer) {
          event = editReviewer(meta,a.reviewer)
          changed = reviewersChanged = true
        }
        const roundNote = a.round || a.nextRound ? updateRound(meta,a) : ''
        if (roundNote) changed = true
        if (Array.isArray(a.reviewers)) {
          const next = normalizeReviewersInput(a.reviewers, Array.isArray(meta.reviewers) ? meta.reviewers : [])
          if (next) {
            const kept = new Set(next.map(r => r.reviewer_id))
            for (const r of meta.reviewers) {
              if (!kept.has(r.reviewer_id)) meta.emails.push(...r.emails)
            }
            meta.reviewers = next
            reviewersChanged = changed = true
          }
        }
        if (a.tags !== undefined) {
          const tags = Array.isArray(a.tags)
            ? a.tags.map(t => normalizeId(t)).filter(Boolean)
            : (typeof a.tags === 'string'
                ? a.tags.split(/[,，;；]/).map(t => t.trim()).filter(Boolean)
                : null)
          if (tags !== null) {
            // keep the internal `manuscript` marker
            const merged = new Set(['manuscript', ...tags])
            meta.tags = [...merged]
            changed = true
          }
        }
        const note = normalizeId(a.note)
        if (!changed && !note) return sendErr(res, 400, 'bad_request', '没有可更新的字段（status / due / tags / reviewers / note 至少提供一个）')
        const line = event || roundNote || note || (meta.status !== oldStatus
          ? `状态更新：${oldStatus} → ${meta.status}`
          : (reviewersChanged
              ? `审稿人更新：${(meta.reviewers ?? []).map(r => r.name || r.email).join('、') || '—'}`
              : `元数据更新（标签：${(meta.tags ?? []).filter(t => t !== 'manuscript').join('/') || '—'}）`))
        await writeManuscript(file, meta, appendProgressLine(body, `${todayString()} · ${line}`))
        sendOk(res, {
          manuscript_id: meta.manuscript_id,
          status: meta.status,
          due: meta.due || '',
          journal: meta.journal || '',
          category: meta.category || '',
          tags: Array.isArray(meta.tags) ? meta.tags : [],
        })
      } catch (error) {
        const status = error?.statusCode ?? 500
        return sendErr(res, status, 'update_failed', error instanceof Error ? error.message : String(error))
      }
    },
  })

  // POST /manuscript-desk/delete — permanently remove one manuscript note.
  reg({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/delete`,
    handler: async (req, res) => {
      if (req.method !== 'POST') return sendErr(res, 405, 'method_not_allowed', 'POST only')
      try {
        const a = parseJsonBody(await readBody(req))
        const id = normalizeId(a.manuscript_id)
        if (!id) return sendErr(res, 400, 'bad_request', 'manuscript_id 必填')
        const result = await deleteManuscript(root, id)
        return sendOk(res, { manuscript_id: result.manuscript_id })
      } catch (error) {
        const status = error?.statusCode ?? 500
        return sendErr(res, status, 'delete_failed', error instanceof Error ? error.message : String(error))
      }
    },
  })

  // POST /manuscript-desk/new — create a manuscript and its Thunderbird folder.
  reg({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/new`,
    handler: async (req, res) => {
      if (req.method !== 'POST') return sendErr(res, 405, 'method_not_allowed', 'POST only')
      try {
        const a = parseJsonBody(await readBody(req))
        const id = normalizeId(a.manuscript_id)
        const title = normalizeId(a.title)
        if (!id || !title) return sendErr(res, 400, 'bad_request', 'manuscript_id 和 title 必填')
        const existing=normalizeId(a.existing_folder)
        if (existing && (!options.flatFolders || folderId(existing,options.folderPrefix)!==id || !flatFolderAllowed(id,options.folderPrefix)))
          return sendErr(res,400,'bad_request','目录与稿号不匹配')
        // Reject duplicates early for a clear message.
        try {
          await readManuscript(root, id)
          return sendErr(res, 409, 'already_exists', `稿件 ${id} 已存在`)
        } catch (e) { if (e.code !== 'ENOENT') throw e }

        const statuses = await loadStatuses(root)
        if (a.status && !statuses.includes(a.status)) return sendErr(res,400,'bad_request','无效的稿件阶段')
        const created = await callTool('ms_new', {
          reminder_start:reminderStart(a.reminder_start),
          reminder_days:reminderDays(a.reminder_days===undefined?-1:a.reminder_days),
          manuscript_id: id,
          title,
          authors: normalizeId(a.authors),
          due: normalizeId(a.due),
          status: statuses.includes(a.status) ? a.status : (statuses[0] || '初审'),
          journal: normalizeId(a.journal),
          category: normalizeId(a.category),
          tags: normalizeId(a.tags),
        })

        if (existing) return sendOk(res,{manuscript_id:id,file:created?.file,existing_folder:existing})
        // Best-effort: create the manuscript's Thunderbird folder.
        const prefix = options.folderPrefix || 'Manuscripts'
        const folderName = options.flatFolders ? id : `${prefix}.${id}`
        let folderCreated = false
        let folderWarning = null
        try {
          if (options.flatFolders && !flatFolderAllowed(id,prefix)) throw new Error('稿号与系统目录或旧版前缀冲突')
          const createdFolder = await callTool('mcp__thunderbird__create_folder', { name: folderName, account: options.account || 'account1' })
          if (typeof createdFolder?.created !== 'boolean') throw new Error('Thunderbird 未确认创建结果')
          folderCreated = createdFolder.created
        } catch (e) {
          folderWarning = `Thunderbird 文件夹 ${folderName} 创建失败：${e instanceof Error ? e.message : String(e)}`
        }

        return sendOk(res, {
          manuscript_id: id,
          file: created?.file,
          folder: folderCreated || folderWarning ? folderName : null,
          folder_created: folderCreated,
          warning: folderWarning,
        })
      } catch (error) {
        return sendErr(res, error.statusCode || 500, 'create_failed', error instanceof Error ? error.message : String(error))
      }
    },
  })

  // POST /manuscript-desk/attach — attach an email to a manuscript.
  reg({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/attach`,
    handler: async (req, res) => {
      if (req.method !== 'POST') return sendErr(res, 405, 'method_not_allowed', 'POST only')
      try {
        const a = parseJsonBody(await readBody(req))
        return sendOk(res, await changeMail(root,a,false))
      } catch (error) {
        return sendErr(res, error.statusCode || (error.code === 'ENOENT' ? 404 : 500), 'attach_failed', error instanceof Error ? error.message : String(error))
      }
    },
  })

  // POST /manuscript-desk/detach — remove an email association.
  reg({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/detach`,
    handler: async (req, res) => {
      if (req.method !== 'POST') return sendErr(res, 405, 'method_not_allowed', 'POST only')
      try {
        const a = parseJsonBody(await readBody(req))
        return sendOk(res, await changeMail(root,a,true))
      } catch (error) {
        return sendErr(res, error.statusCode || (error.code === 'ENOENT' ? 404 : 500), 'detach_failed', error instanceof Error ? error.message : String(error))
      }
    },
  })

  // POST /manuscript-desk/sync — scan Thunderbird manuscript folders and sync mails.
  reg({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/sync`,
    handler: async (req, res) => {
      if (req.method !== 'POST') return sendErr(res, 405, 'method_not_allowed', 'POST only')
      try {
        const a = parseJsonBody(await readBody(req))
        const account = normalizeId(a.account) || options.account || 'account1'
        const prefix = normalizeId(a.folder_prefix) || options.folderPrefix || 'Manuscripts'

        return sendOk(res, await syncMailbox(options,callTool,account,prefix))
      } catch (error) {
        return sendErr(res, 500, 'sync_failed', error instanceof Error ? error.message : String(error))
      }
    },
  })

  return () => { for (const dispose of disposers) dispose() }
}
