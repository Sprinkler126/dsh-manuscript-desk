import { readFile, writeFile, rename, unlink, open } from 'node:fs/promises'
import { randomUUID, createHash } from 'node:crypto'

export const digest = text => createHash('sha256').update(text).digest('hex')
export const conflict = () => Object.assign(new Error('数据已变化或正在写入，请刷新后重试'), { statusCode: 409 })

export async function locked(file, work) {
  const path = file + '.lock'
  const handle = await open(path, 'wx').catch(e => {
    if (e.code === 'EEXIST') throw conflict()
    throw e
  })
  try { return await work() }
  finally { await handle.close(); await unlink(path) }
}

export async function atomic(file, text) {
  const tmp = file + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(tmp, text, { flag: 'wx', mode: 0o600 })
    await rename(tmp, file)
  } finally {
    await unlink(tmp).catch(e => { if (e.code !== 'ENOENT') throw e })
  }
}

export async function optional(file, fallback) {
  try { return await readFile(file, 'utf8') }
  catch (e) { if (e.code === 'ENOENT') return fallback; throw e }
}
