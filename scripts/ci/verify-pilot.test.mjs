import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { createGeometryPilot } from './fixtures/pilot-geometry.mjs'
import { verifyPilot } from './verify-pilot.mjs'

const index = '<link rel="icon" href="/favicon.svg"><link href="/assets/p.css" rel="stylesheet"><script src="/assets/p.js" type="module"></script>'
const reference = new Map(Object.entries({
  'index.html': index,
  'assets/p.css': 'body{color:black}',
  'assets/p.js': 'console.log("pilot")',
  'favicon.svg': '<svg/>',
}).map(([path, content]) => [path, Buffer.from(content)]))

async function fixture(t, overrides = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'framelogic-pilot-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  for (const [path, bytes] of Object.entries({ ...Object.fromEntries(reference), ...overrides })) {
    if (bytes === null) continue
    await mkdir(dirname(join(dir, path)), { recursive: true })
    await writeFile(join(dir, path), bytes)
  }
  return dir
}

test('accepts the exact linked production output', async (t) => {
  assert.equal((await verifyPilot(await fixture(t), reference)).length, 4)
})
test('rejects a missing index', async (t) => {
  await assert.rejects(verifyPilot(await fixture(t, { 'index.html': null }), reference), /Missing pilot index/)
})
test('rejects a missing linked asset', async (t) => {
  await assert.rejects(verifyPilot(await fixture(t, { 'assets/p.css': null }), reference), /Missing referenced/)
})
test('rejects a missing favicon reference or an external script', async (t) => {
  const noIcon = await fixture(t, { 'index.html': index.replace(/<link rel="icon"[^>]+>/, '') })
  const external = await fixture(t, { 'index.html': index.replace('/assets/p.js', '//external.invalid/p.js') })
  await assert.rejects(verifyPilot(noIcon, reference), /needs JavaScript, CSS and a favicon/)
  await assert.rejects(verifyPilot(external, reference), /Invalid pilot asset URL/)
})
test('rejects injected CAD, worker, WASM, example and gallery files', async (t) => {
  for (const path of ['assets/BimViewport-ab.js', 'assets/worker-ab.mjs', 'assets/unknown.wasm',
    'examples/step/REC1500.stp', 'assets/ComponentsPreview-ab.js']) {
    await assert.rejects(verifyPilot(await fixture(t, { [path]: 'unexpected' }), reference), /Technical or development/)
  }
})
test('rejects disguised extras and changes to known files', async (t) => {
  await assert.rejects(verifyPilot(await fixture(t, { 'assets/extra.js': 'unexpected' }), reference), /inventory differs/)
  await assert.rejects(verifyPilot(await fixture(t, { 'assets/p.js': 'unexpected' }), reference), /Unexpected pilot output bytes/)
})

test('accepts valid HTML spacing, case, unquoted local references and > in a quoted attribute', async (t) => {
  const html = "<LINK REL=icon HREF=/favicon.svg><link rel=stylesheet href='/assets/p.css'>"
    + '<SCRIPT data-note="a > b" TYPE=module SRC=/assets/p.js></SCRIPT>'
  const expected = new Map(reference).set('index.html', Buffer.from(html))
  assert.equal((await verifyPilot(await fixture(t, { 'index.html': html }), expected)).length, 4)
})

for (const [label, base] of [
  ['absolute', '<base href="https://reference.invalid/">'],
  ['protocol-relative', '<base href=//reference.invalid/>'],
  ['mixed case and HTML whitespace', '<BaSe\f target=_self\n HREF=//reference.invalid/ >'],
  ['HTML slash syntax and a quoted >', '<base/href="https://reference.invalid/a>b/">'],
  ['local', '<base href="./subdir/">'],
]) {
  test('rejects ' + label + ' HTML base before comparing expected bytes', async (t) => {
    const html = base + index
    const expected = new Map(reference).set('index.html', Buffer.from(html))
    await assert.rejects(verifyPilot(await fixture(t, { 'index.html': html }), expected), /does not allow HTML base/)
  })
}

for (const [label, script, error] of [
  ['unquoted protocol-relative script', '<script type=module src=//reference.invalid/pilot.js></script>', /Invalid pilot asset URL/],
  ['quoted absolute script after a > in an attribute', '<script data-note="a>b" type=module src="https://reference.invalid/pilot.js"></script>', /Invalid pilot asset URL/],
  ['encoded slash in a reference', '<script type=module src="&#47;&#47;reference.invalid/pilot.js"></script>', /Invalid pilot asset URL/],
  ['ambiguous duplicate attribute', '<script type=module SRC=//reference.invalid/pilot.js src=/assets/p.js></script>', /Duplicate pilot HTML attribute/],
]) {
  test('rejects ' + label, async (t) => {
    const html = index + script
    const expected = new Map(reference).set('index.html', Buffer.from(html))
    await assert.rejects(verifyPilot(await fixture(t, { 'index.html': html }), expected), error)
  })
}

for (const inline of [false, true]) {
  test('blocks worker compilation in both pilot builds (' + (inline ? 'inline' : 'separate resource') + ')', async (t) => {
    const { root, remove } = await createGeometryPilot({ inline })
    t.after(remove)
    const configFile = fileURLToPath(new URL('../../apps/web/vite.pilot.config.ts', import.meta.url))
    for (const write of [true, false]) {
      await assert.rejects(build({ root, configFile, logLevel: 'silent', build: { write } }),
        /El artefacto del piloto no admite compilaciones de workers/)
    }
  })
}
