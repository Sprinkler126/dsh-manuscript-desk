// Local preflight and optional read-only verification. Never print a board or a credential.
import { readFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Readable } from 'node:stream'
import { strict as assert } from 'node:assert'

const target = fileURLToPath(new URL('.', import.meta.url))
const read = name => readFile(join(target, name), 'utf8')
const pkg = JSON.parse(await read('package.json'))

async function checkRoutes(get) {
  const board = await get('/manuscript-desk/board')
  assert.ok(board?.ok && Array.isArray(board.value?.rows) && Array.isArray(board.value?.columns)
    && board.value?.dailyTasks && board.value?.phrases, 'Unexpected board response')
  const rules = await get('/manuscript-desk/mail-rules')
  assert.ok(rules?.ok && typeof rules.value?.patterns === 'string'
    && ['ai','daily','autoFile'].every(k=>typeof rules.value[k]==='boolean'), 'Unexpected mail-rules response')
  const { ai, daily, autoFile } = rules.value
  return { board:true, ai, daily, autoFile }
}

async function preflight() {
  assert.ok(Number(process.versions.node.split('.')[0]) >= 20, 'Requires Node.js 20+')
  assert.equal(pkg.name, 'dsh-manuscript-desk')
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml')
  assert.ok(pkg.dsh?.client?.inject?.includes('slots'), 'Missing DSH client declaration')
  const patch = await read(pkg.dsh.bundle.patch)
  assert.ok(/^\s*- id: manuscript-desk\s*$/m.test(patch) &&
    /^\s*name: 'dsh-manuscript-desk'\s*$/m.test(patch), 'Invalid public bundle patch')
  await Promise.all(['client.js','skills/install-manuscript-desk/SKILL.md','docs/AGENT_DEPLOY.zh.md'].map(read))
  const { apply } = await import('./index.js')
  const root = await mkdtemp(join(tmpdir(),'desk-preflight-'))
  const disposers = [], tools = new Set(), routes = new Map(), skills = new Set()
  function registry(ids) {
    return { register(item) { ids.add(item.name); return ()=>ids.delete(item.name) } }
  }
  const ctx = {
    logger:{ info(){}, warn(message){throw Error(message)} },
    tools:registry(tools), skills:registry(skills),
    webServer:{register(route){routes.set(route.path,route); return ()=>routes.delete(route.path)}},
    inject(names,fn){if(names.includes('webServer')) disposers.push(fn(ctx))}
  }
  try {
    disposers.push(await apply(ctx,{root,account:'test'}))
    assert.ok(skills.has('manuscript-review-desk'), 'Missing workflow skill')
    for (const name of ['ms_list','ms_get','ms_today','ms_new']) assert.ok(tools.has(name),'Missing '+name)
    const defaults = await checkRoutes(async path=>{
      const req = Object.assign(Readable.from([]),{method:'GET',url:path})
      let data
      await routes.get(path).handler(req,{writeHead(status){assert.equal(status,200)},end(s){data=JSON.parse(s)}})
      return data
    })
    assert.deepEqual(defaults,{board:true,ai:false,daily:false,autoFile:false})
    return {mode:'preflight',package:pkg.name,version:pkg.version,tools:tools.size,defaults,
      plugin_manager:{action:'install_bundle',target}}
  } finally {
    try { for (const dispose of disposers.reverse()) dispose() }
    finally { await rm(root,{recursive:true,force:true}) }
  }
}

async function live(base) {
  const url = new URL(base)
  assert.ok(['http:','https:'].includes(url.protocol) && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)
    && url.pathname==='/' && !url.username && !url.password && !url.search && !url.hash, 'Use a loopback origin without credentials or path')
  const result = await checkRoutes(async path=>{
    const response = await fetch(new URL(path,url),{redirect:'manual',signal:AbortSignal.timeout(12000)})
    if (!response.ok) throw Error(path+' HTTP '+response.status+' (use authenticated DSH UI if login is required)')
    if (!response.headers.get('content-type')?.includes('application/json')) throw Error(path+' expected JSON, check DSH login')
    try { return await response.json() }
    catch { throw Error(path+' invalid JSON response') }
  })
  return {mode:'live', ...result}
}

try {
  const args=process.argv.slice(2)
  if (args.length && !(args.length===2 && args[0]==='--live')) throw Error('Usage: node desk-check.mjs [--live http://127.0.0.1:PORT]')
  console.log(JSON.stringify(args.length ? await live(args[1]) : await preflight(),null,2))
} catch(error) {
  console.error('Desk check failed: '+error.message)
  process.exitCode=1
}
