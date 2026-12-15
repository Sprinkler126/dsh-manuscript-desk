/**
 * dsh-manuscript-desk — Host plugin entry (plain ESM).
 * Registers model-facing tools, the HTTP panel API, and the manuscript-review-desk skill.
 * @module dsh-manuscript-desk
 */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { registerManuscriptTools } from './tools.js'
import { registerPanelRoutes } from './routes.js'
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
  let scheduleService

  // Optional DSH Automation service: the workbench uses it for email-organization
  // sessions and scheduled tasks. The plugin still loads if it is unavailable.
  ctx.inject(['schedule'], (scheduleCtx) => {
    scheduleService = scheduleCtx.schedule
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
      const dispose = registerPanelRoutes(webCtx, options, { getSchedule: () => scheduleService })
      ctx.logger.info('manuscript desk: panel routes registered')
      return dispose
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
