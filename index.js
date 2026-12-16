/**
 * dsh-manuscript-desk — Host plugin entry (plain ESM).
 * Registers model-facing tools, the HTTP panel API, and the manuscript-review-desk skill.
 * @module dsh-manuscript-desk
 */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { registerManuscriptTools } from './tools.js'
import { hostTools } from './thunderbird.js'
import { ruleSettings, runDailyRules } from './mail-rules.js'
import { registerPanelRoutes, pauseManagedAI } from './routes.js'
import { resolveDeskOptions } from './ops.js'

export const inject = ['tools', 'skills']

const SKILL_NAME = 'manuscript-review-desk'

async function loadSkillBody() {
  const url = new URL('./skill.md', import.meta.url)
  return readFile(fileURLToPath(url), 'utf8')
}

export async function apply(ctx, config) {
  const options = resolveDeskOptions(config ?? {})
  ctx.logger.info(`manuscript desk root: ${options.root}`)

  const disposers = []
  let scheduleService, aiWarning

  // Optional DSH Automation service: the workbench uses it for email-organization
  // sessions and scheduled tasks. The plugin still loads if it is unavailable.
  ctx.inject(['schedule'], (scheduleCtx) => {
    scheduleService = scheduleCtx.schedule
    ruleSettings(options).then(rules=>rules.ai ? undefined : pauseManagedAI(options,scheduleCtx.schedule))
      .then(()=>{ aiWarning='' })
      .catch(e=>{
        aiWarning='无法确认旧 AI 定时任务是否已暂停，请在 DSH 自动化任务中核对。'+e.message
        ctx.logger.warn(aiWarning)
      })
    ctx.logger.info('manuscript desk: schedule service ready')
    return () => {
      if (scheduleService === scheduleCtx.schedule) scheduleService = undefined
    }
  })

  // Agent tools
  disposers.push(registerManuscriptTools(ctx, options))

  // HTTP panel API — wait for webServer service (Cordis conditional inject pattern).
  // The callback runs when webServer is ready and is auto-disposed on plugin unload.
  ctx.inject(['webServer'], (webCtx) => {
    try {
      const dispose = registerPanelRoutes(webCtx, options, { getSchedule: () => scheduleService, getAIWarning:()=>aiWarning })
      ctx.logger.info('manuscript desk: panel routes registered')
      const call=hostTools(webCtx)
      const timer=setInterval(()=>runDailyRules(options,call)
        .catch(e=>ctx.logger.warn('定时匹配邮件失败：'+e.message)),60000)
      timer.unref()
      return ()=>{ clearInterval(timer); dispose() }
    } catch (err) {
      ctx.logger.warn(`manuscript desk: panel routes failed: ${String(err)}`)
    }
  })

  // Skill
  try {
    const content = await loadSkillBody()
    disposers.push(ctx.skills.register({
      name: SKILL_NAME,
      description: '审稿工作台：稿件状态流转、截止日期与邮件关联的操作规程与硬规则',
      whenToUse: '用户提到稿件、审稿进度、外审、返修、终审、录用/退稿，或要求把邮件挂到稿件、检索往来邮件时使用。',
      source: 'bundled',
      content,
    }))
    ctx.logger.info(`registered skill ${SKILL_NAME}`)
  } catch (err) {
    ctx.logger.warn(`skill ${SKILL_NAME} unavailable: ${String(err)}`)
  }

  return () => {
    for (const dispose of disposers) dispose()
  }
}
