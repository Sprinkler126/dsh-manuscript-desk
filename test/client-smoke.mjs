// Smoke test: load client.js through a fake __ModuleLoader__ and run apply().
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

globalThis.window = {}
globalThis.document = {
  getElementById: () => null,
  createElement: () => ({ id: '', textContent: '' }),
  head: { appendChild: () => {} },
}

const react = {
  createElement: (type, props, ...kids) => ({ type, props: props || {}, kids }),
  useState: (v) => [v, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  useRef: () => ({ current: null }),
  useLayoutEffect: () => {},
  useSyncExternalStore: (_s, g) => g(),
  Fragment: 'Fragment',
}

const registered = []
globalThis.window.__ModuleLoader__ = {
  load(entry) {
    if (!entry.id || typeof entry.factory !== 'function') throw new Error('bad module entry')
    const plugin = entry.factory((name) => {
      if (name === 'react') return react
      throw new Error('unexpected require ' + name)
    })
    if (!plugin || typeof plugin.apply !== 'function') throw new Error('factory returned no apply')
    const slots = {
      inject(key, cb) { registered.push({ key }); return cb() },
      register(opts) { registered.push({ slot: opts.name, key: opts.id ?? opts.key }); return () => {} },
    }
    const ctx = { slots, get: (n) => (n === 'slots' ? slots : undefined), effect: () => {} }
    plugin.apply(ctx)
  },
}
new Function(src)()
console.log(JSON.stringify(registered, null, 2))
const names = registered.filter(r => r.slot).map(r => r.slot)
if (!names.includes('main') || !names.includes('sidebar.panellist')) {
  throw new Error('missing slot registrations: ' + names.join(','))
}
console.log('CLIENT SMOKE OK')
