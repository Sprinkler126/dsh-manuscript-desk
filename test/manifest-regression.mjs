// Packaging/portability checks for the public bundle.
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => readFileSync(join(root, rel), 'utf8')
let failures = 0
const check = (name, cond, extra = '') => {
  if (cond) console.log(`OK  ${name}${extra ? '  ' + extra : ''}`)
  else { failures++; console.error(`FAIL ${name}${extra ? '  ' + extra : ''}`) }
}

const pkg = JSON.parse(read('package.json'))
check('publishable package name', pkg.name === 'dsh-manuscript-desk')
check('not private', pkg.private !== true)
check('license declared', pkg.license === 'MIT' && existsSync(join(root, 'LICENSE')))
check('bundle patch declared', pkg.dsh?.bundle?.patch === './cordis.patch.yml')
check('client manifest declared', pkg.dsh?.client?.inject?.includes('slots'))
check('runtime files included',
  ['index.js', 'ops.js', 'workflow.js', 'storage.js', 'thunderbird.js', 'mail.js', 'mail-rules.js', 'ae.js', 'phrases.js', 'analysis.js', 'analysis-search.js', 'mail-task.js', 'tools.js', 'editor-tools.js', 'routes.js', 'client.js', 'skill.md', 'cordis.patch.yml', 'icon.svg']
    .every(f => Array.isArray(pkg.files) && pkg.files.includes(f)))
check('locale and examples included',
  pkg.files.includes('locale/*.json') && pkg.files.includes('examples') && pkg.files.includes('test'))
check('READMEs included', existsSync(join(root, 'README.md')) && pkg.files.includes('README.zh.md'))
check('portable installer included',pkg.files.includes('desk-check.mjs') &&
  pkg.files.includes('skills/install-manuscript-desk') &&
  existsSync(join(root,'skills/install-manuscript-desk/SKILL.md')))
check('agent deployment docs included',
  pkg.files.includes('docs') && pkg.files.includes('AGENTS.md')
  && existsSync(join(root, 'docs', 'AGENT_DEPLOY.md'))
  && existsSync(join(root, 'docs', 'AGENT_DEPLOY.zh.md'))
  && existsSync(join(root, 'docs', 'EDITOR_GUIDE.md')))
const examples=[...read('docs/EDITOR_GUIDE.md').matchAll(/```json\s+([\s\S]*?)```/g)].map(m=>JSON.parse(m[1]))
check('editor examples are guarded previews',examples.length===3 && examples.every(x=>x.revision && x.round && x.expected_status && x.apply===false))

const patch = read('cordis.patch.yml')
check('patch names public package', patch.includes("name: 'dsh-manuscript-desk'"))
check('patch has no machine-specific paths', !/[A-Za-z]:\\|\/Users\/|\/home\//.test(patch))
check('patch does not bundle Thunderbird MCP', !patch.includes('mcp-thunderbird'))

const client = read('client.js')
check('client module id matches package', client.includes("id: 'dsh-manuscript-desk'"))
check('client has no local package id', !client.includes('@local/'))
check('no personal/developer paths in runtime',
  !['index.js', 'ops.js', 'workflow.js', 'storage.js', 'thunderbird.js', 'mail.js', 'mail-rules.js', 'ae.js', 'phrases.js', 'analysis.js', 'analysis-search.js', 'mail-task.js', 'tools.js', 'editor-tools.js', 'routes.js', 'client.js', 'skill.md', 'cordis.patch.yml']
    .some(f => /D:[\\/]Project|C:[\\/]Users|1692629591|liuha/i.test(read(f))))

for (const locale of ['en', 'zh']) {
  const meta = JSON.parse(read(`locale/${locale}.json`)).meta
  check(`${locale} locale has title/description`, Boolean(meta?.title && meta?.description))
  check(`${locale} locale has no dangling detail doc`, meta?.detail === undefined)
}

const skill = read('skill.md')
check('skill has no hard-coded personal account', !skill.includes('account3') && !skill.includes('1692629591'))
check('skill keeps safety rules', skill.includes('禁止发送邮件') && skill.includes('禁止删除邮件'))
check('skill documents sync tool', skill.includes('ms_sync_folders'))

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURES`)
process.exitCode = failures === 0 ? 0 : 1
