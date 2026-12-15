import assert from 'node:assert/strict'
import { findPackageJSON } from 'node:module'
import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build, createServer, preview } from 'vite'
import { createGeometryPilot } from '../fixtures/pilot-geometry.mjs'
import { listFiles } from '../verify-pilot.mjs'

const webRoot = fileURLToPath(new URL('../../../apps/web/', import.meta.url))
const pilotConfig = fileURLToPath(new URL('../../../apps/web/vite.pilot.config.ts', import.meta.url))
const pilotDist = new URL('../../../apps/web/platform/dist/', import.meta.url)
const cadDist = new URL('../../../apps/web/dist/', import.meta.url)
const loopback = { host: '127.0.0.1', port: 0, strictPort: true }
const servers = []
let pilot
let cad
let pilotIndex
let cadFiles
let cadOnly

function origin(server) {
  return 'http://127.0.0.1:' + server.httpServer.address().port
}

test.beforeAll(async () => {
  pilotIndex = await readFile(new URL('index.html', pilotDist))
  const publicFiles = await listFiles(fileURLToPath(pilotDist))
  cadFiles = await listFiles(fileURLToPath(cadDist))
  cadOnly = new Set(cadFiles.filter((file) => !publicFiles.includes(file)))
  const pilotServer = await preview({ configFile: pilotConfig, preview: loopback })
  servers.push(pilotServer)
  pilot = origin(pilotServer)
  const cadServer = await preview({ configFile: false, root: webRoot, preview: loopback })
  servers.push(cadServer)
  cad = origin(cadServer)
})

test.afterAll(async () => {
  await Promise.all(servers.map((server) => server.close()))
})

async function observe(page, allowedOrigin, info, workerFixture) {
  const requests = []
  const errors = []
  const blocked = []
  const workers = []
  const served = []
  page.context().on('request', (request) => requests.push(new URL(request.url()).pathname))
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url())
  })
  page.on('worker', (worker) => workers.push(worker.url()))
  await page.context().route('**/*', (route) => {
    if (new URL(route.request().url()).origin === allowedOrigin) return route.continue()
    if (workerFixture && route.request().url() === workerFixture.url) {
      served.push(workerFixture.url)
      return route.fulfill({
        body: workerFixture.bytes,
        contentType: 'text/javascript',
        headers: { 'access-control-allow-origin': allowedOrigin },
      })
    }
    blocked.push(route.request().url())
    return route.abort()
  })
  info.annotations.push({ type: 'origin', description: allowedOrigin })
  return { requests, errors, blocked, workers, served }
}

async function observePilot(page, allowedOrigin, info) {
  const network = await observe(page, allowedOrigin, info)
  const workerAttempts = []
  await page.exposeBinding('recordPilotWorkerAttempt', (_source, kind) => workerAttempts.push(kind))
  await page.addInitScript(() => {
    for (const kind of ['Worker', 'SharedWorker']) {
      const Constructor = window[kind]
      if (!Constructor) continue
      window[kind] = new Proxy(Constructor, {
        construct(target, args, newTarget) {
          void window.recordPilotWorkerAttempt(kind)
          return Reflect.construct(target, args, newTarget)
        },
      })
    }
  })
  return { ...network, workerAttempts }
}

function assertPilotIsolated(network) {
  const technicalRequests = network.requests.filter((path) => cadOnly.has(path.slice(1))
    || /\.(?:wasm|dwg|dxf|ifc|stp|step|flproject|flpiece)$/i.test(path))
  assert.deepEqual(
    { workers: network.workers, workerAttempts: network.workerAttempts, technicalRequests, blocked: network.blocked },
    { workers: [], workerAttempts: [], technicalRequests: [], blocked: [] },
    'La navegación del piloto registró actividad técnica o solicitudes bloqueadas',
  )
  expect(network.errors).toEqual([])
}

const productionPilot = test.extend({
  pilotNetwork: async ({ page }, use, info) => {
    const network = await observePilot(page, pilot, info)
    await use(network)
    assertPilotIsolated(network)
  },
})

function heading(page, name) {
  return page.getByRole('heading', { name, level: 1, exact: true })
}

const publicRoutes = [
  ['/', 'FrameLogic'], ['/acceso', 'Iniciar sesión'],
  ['/registro', 'Solicitar acceso'], ['/acceso/pendiente', 'Solicitud pendiente'],
]

productionPilot('pilot production navigation, keyboard focus and history', async ({ page, pilotNetwork: network }) => {
  await page.goto(pilot)
  await expect(heading(page, 'FrameLogic')).toBeVisible()
  const link = page.getByRole('main').getByRole('link', { name: 'Iniciar sesión' })
  for (let i = 0; i < 8 && !await link.evaluate((el) => el.matches(':focus')); i++) {
    await page.keyboard.press('Tab')
  }
  await expect(link).toBeFocused()
  expect(await link.evaluate((el) => {
    const style = getComputedStyle(el)
    return el.matches(':focus-visible') && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0
  })).toBe(true)
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Iniciar sesión')).toBeVisible()
  await expect(page.locator('#platform-content')).toBeFocused()
  await page.goBack()
  await expect(heading(page, 'FrameLogic')).toBeVisible()
  await page.goForward()
  await expect(page).toHaveTitle('Iniciar sesión · FrameLogic')
  await page.reload()
  await expect(heading(page, 'Iniciar sesión')).toBeVisible()
  for (const [path, title] of publicRoutes) {
    await page.goto(pilot + path)
    await expect(heading(page, title)).toBeVisible()
  }
  expect(network.errors).toEqual([])
  expect(network.blocked).toEqual([])
})

productionPilot('pilot production stays public at direct private, technical and dev URLs', async ({ page, pilotNetwork: network }) => {
  await page.goto(pilot)
  await page.evaluate(() => {
    localStorage.setItem('accessToken', 'fixture-only')
    sessionStorage.setItem('approved', 'true')
  })
  for (const path of ['/workspace', '/workspace/proyectos/muestra?threeNative=1']) {
    await page.goto(pilot + path)
    await expect(page).toHaveURL(pilot + '/acceso')
    await expect(heading(page, 'Iniciar sesión')).toBeVisible()
    await page.reload()
    await expect(page).toHaveURL(pilot + '/acceso')
    await expect(page.locator('[data-layout=workspace]')).toHaveCount(0)
  }
  for (const path of ['/cad', '/modelador/proyectos/muestra?threeNative=1', '/features/bim', '/ruta-desconocida', '/desarrollo/componentes']) {
    await page.goto(pilot + path)
    await expect(heading(page, 'Página no encontrada')).toBeVisible()
    await expect(page.locator('canvas, [data-framelogic-main-renderer]')).toHaveCount(0)
  }
  await page.goto(pilot + '/?threeNative=1')
  await expect(heading(page, 'FrameLogic')).toBeVisible()
  await expect(page.locator('canvas, [data-framelogic-main-renderer]')).toHaveCount(0)
  expect(network.requests.filter((path) => cadOnly.has(path.slice(1)) || /\.(?:wasm|dwg|dxf|ifc|stp|step)$/i.test(path))).toEqual([])
  expect(network.workers).toEqual([])
  expect(network.errors).toEqual([])
  expect(network.blocked).toEqual([])
})

test('pilot serves either a real 404 or its exact HTML for technical assets', async ({ request }) => {
  const paths = cadFiles.filter((file) => /\.(?:m?js|wasm|stp)$/i.test(file))
  expect(paths).toContain('assets/wasm/dwgdxf_bg.wasm')
  for (const path of [...paths, 'cad.html', 'src/main.tsx']) {
    const response = await request.get(pilot + '/' + path, {
      headers: { accept: 'text/html' },
      maxRedirects: 0,
    })
    if (response.status() === 404) continue
    expect(response.status(), path).toBe(200)
    expect(response.headers()['content-type'], path).toMatch(/^text\/html(?:\s*;|$)/i)
    expect((await response.body()).equals(pilotIndex), path).toBe(true)
  }
})

productionPilot('pilot auth layout fits the audited breakpoint widths', async ({ page, pilotNetwork: _network }) => {
  await page.goto(pilot + '/acceso')
  await expect(heading(page, 'Iniciar sesión')).toBeVisible()
  for (const width of [320, 390, 760, 761, 1049, 1050]) {
    await page.setViewportSize({ width, height: 850 })
    const result = await page.locator('.fl-auth').evaluate((node) => ({
      fits: document.documentElement.scrollWidth <= innerWidth,
      columns: getComputedStyle(node).gridTemplateColumns.split(' ').length,
    }))
    expect(result, 'viewport width ' + width).toEqual({ fits: true, columns: width >= 761 ? 2 : 1 })
  }
})

test('development fixture exercises native dialog focus without exposing the gallery in production', async ({ page }, info) => {
  const previousEnvironment = process.env.NODE_ENV
  let server
  try {
    // Vite preview may set NODE_ENV=production earlier in this worker.
    process.env.NODE_ENV = 'development'
    server = await createServer({ configFile: pilotConfig, server: { ...loopback, hmr: false, watch: null } })
    await server.listen()
    const dev = origin(server)
    await observe(page, dev, info)
    await page.goto(dev + '/desarrollo/componentes')
    const trigger = page.getByRole('button', { name: 'Abrir diálogo' })
    const dialog = page.getByRole('dialog')
    await expect(trigger).toBeVisible()
    await trigger.focus()
    await page.keyboard.press('Enter')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Cerrar' })).toBeFocused()
    await page.locator('[name=sampleName]').evaluate((field) => field.focus())
    await expect(dialog.getByRole('button', { name: 'Cerrar' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previousEnvironment
    await server?.close()
  }
})

async function observeFrames(page) {
  await page.addInitScript(() => {
    const frames = new WeakMap()
    window.front1CadFrames = (canvas) => frames.get(canvas) ?? 0
    for (const renderer of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
      for (const name of ['clear', 'clearBufferfv', 'drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
        const method = renderer?.prototype[name]
        if (!method) continue
        renderer.prototype[name] = function (...args) {
          const result = method.apply(this, args)
          frames.set(this.canvas, (frames.get(this.canvas) ?? 0) + 1)
          return result
        }
      }
    }
  })
}

async function fragmentsWorker() {
  const specifier = '@thatopen/fragments'
  const manifest = findPackageJSON(specifier, import.meta.url)
  assert(manifest, 'Cannot locate @thatopen/fragments package metadata')
  const { name, version } = JSON.parse(await readFile(manifest, 'utf8'))
  assert.equal(name, specifier)
  const bytes = await readFile(new URL(import.meta.resolve('@thatopen/fragments/worker')))
  return {
    url: 'https://unpkg.com/@thatopen/fragments@' + version + '/dist/worker/worker.mjs',
    bytes,
  }
}

for (const native of [false, true]) {
  test('CAD starts ' + (native ? 'the native STEP viewer' : 'Model Space'), async ({ page }, info) => {
    const worker = native ? undefined : await fragmentsWorker()
    const network = await observe(page, cad, info, worker)
    await observeFrames(page)
    const response = await page.goto(cad + (native ? '/?threeNative=1' : '/'))
    expect(response.status()).toBe(200)
    expect(response.headers()['content-type']).toMatch(/^text\/html\b/)
    const mainRenderer = page.locator('[data-framelogic-main-renderer=three]')
    if (native) {
      await expect(mainRenderer).toHaveCount(0)
    } else {
      await expect(mainRenderer).toBeVisible()
      await expect(page.locator('[data-framelogic-bim-core-ready]').first()).toBeAttached({ timeout: 45_000 })
    }
    const canvas = native ? page.locator('#root canvas').first() : mainRenderer.locator('canvas').first()
    await expect(canvas).toBeVisible({ timeout: 45_000 })
    await expect.poll(() => canvas.evaluate((element) => window.front1CadFrames(element)), {
      message: 'Expected a WebGL frame operation from the actual CAD canvas',
      timeout: 30_000,
    }).toBeGreaterThan(0)
    expect(network.requests.some((path) => path.includes(native ? '/NativeStepViewer-' : '/BimViewport-'))).toBe(true)
    if (native) expect(network.requests.some((path) => path.includes('/BimViewport-'))).toBe(false)
    else expect(network.served).toContain(worker.url)
    expect(network.blocked).toEqual([])
    expect(network.errors).toEqual([])
  })
}

test('CAD serves valid local WASM, DWG glue and workers', async ({ request }) => {
  expect(cadFiles).toContain('assets/wasm/dwgdxf_bg.wasm')
  const wasm = cadFiles.filter((name) => name.startsWith('assets/') && name.endsWith('.wasm'))
  const workers = cadFiles.filter((name) => /\/(?:worker|CadReferenceImportWorker)-/.test(name))
  expect(workers.length).toBeGreaterThan(0)
  for (const path of wasm) {
    const response = await request.get(cad + '/' + path)
    expect(response.status(), path).toBe(200)
    expect(response.headers()['content-type'], path).toMatch(/^application\/wasm\b/)
    expect(WebAssembly.validate(await response.body()), path).toBe(true)
  }
  for (const path of ['assets/wasm/dwgdxf.js', ...workers]) {
    const response = await request.get(cad + '/' + path)
    expect(response.status(), path).toBe(200)
    expect(response.headers()['content-type'], path).toMatch(/javascript/)
    expect((await response.body()).length, path).toBeGreaterThan(0)
  }
})

test('pilot observer rejects the executed geometry worker on /registro', async ({ page }, info) => {
  const { root, remove } = await createGeometryPilot()
  let server
  try {
    // Compilación aislada sin la política del piloto para probar solo el navegador.
    await build({ root, configFile: false, logLevel: 'silent' })
    server = await preview({ root, configFile: false, preview: loopback })
    const fixtureOrigin = origin(server)
    const network = await observePilot(page, fixtureOrigin, info)

    await page.goto(fixtureOrigin)
    assertPilotIsolated(network)
    await page.goto(fixtureOrigin + '/registro')
    await expect(page.locator('html')).toHaveAttribute('data-audit-span', '2')
    await expect.poll(() => network.workers).toHaveLength(1)
    const workerUrl = new URL(network.workers[0])
    expect(workerUrl.origin).toBe(fixtureOrigin)
    expect(workerUrl.pathname).toMatch(/^\/assets\/geometry-summary-[\w-]+\.js$/)
    expect(network.requests).toContain(workerUrl.pathname)
    assert.throws(() => assertPilotIsolated(network), /actividad técnica/)
  } finally {
    await server?.close()
    await remove()
  }
})

test('pilot observer reports a blocked external request as a failure', async ({ page }, info) => {
  const network = await observePilot(page, pilot, info)
  await page.goto(pilot + '/registro')
  await expect(heading(page, 'Solicitar acceso')).toBeVisible()

  const rejected = await page.evaluate(async () => {
    try {
      await fetch('https://reference.invalid/probe')
      return false
    } catch {
      return true
    }
  })
  expect(rejected).toBe(true)
  expect(network.blocked).toEqual(['https://reference.invalid/probe'])
  assert.throws(() => assertPilotIsolated(network), /solicitudes bloqueadas/)
})
