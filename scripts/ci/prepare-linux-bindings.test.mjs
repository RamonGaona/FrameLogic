import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { linuxBindingPlan, verifyInstalledTree } from './prepare-linux-bindings.mjs'

const modulePath = 'node_modules/@thatopen/fragments'
const optionalPath = 'node_modules/platform-only'
const lock = { [modulePath]: { version: '3.4.7' }, [optionalPath]: { version: '1.0.0', optional: true } }

function fixture(t, packages) {
  const root = mkdtempSync(join(tmpdir(), 'framelogic-installed-tree-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const [path, version] of Object.entries(packages)) {
    const manifest = join(root, path, 'package.json')
    mkdirSync(dirname(manifest), { recursive: true })
    writeFileSync(manifest, JSON.stringify({ version }))
  }
  return root
}

test('matches the installed dependency and permits an absent platform optional', (t) => {
  assert.equal(verifyInstalledTree(fixture(t, { [modulePath]: '3.4.7' }), lock), 1)
})

test('rejects a version drift even when the lock data have not changed', (t) => {
  assert.throws(() => verifyInstalledTree(fixture(t, { [modulePath]: '3.6.2' }), lock),
    /fragments differs from the approved version/)
})

test('rejects a missing required package and an unexpected second copy in a workspace', (t) => {
  assert.throws(() => verifyInstalledTree(fixture(t, {}), lock), /Missing locked package/)
  const root = fixture(t, { [modulePath]: '3.4.7', ['apps/web/' + modulePath]: '3.6.2' })
  assert.throws(() => verifyInstalledTree(root, { ...lock, 'apps/web': {} }), /Unexpected installed package/)
})

test('takes binding versions from the locked consumer and rejects an unapproved upgrade', () => {
  const locked = {
    'node_modules/rolldown': { optionalDependencies: { '@rolldown/binding-linux-x64-gnu': '1.2.8' } },
    'node_modules/rolldown/node_modules/@rolldown/binding-linux-x64-gnu': { version: '1.2.8', integrity: 'fixture' },
    'node_modules/lightningcss': { optionalDependencies: { 'lightningcss-linux-x64-gnu': '1.33.0' } },
  }
  assert.deepEqual(linuxBindingPlan(locked).map(({ version }) => version), ['1.2.8', '1.33.0'])
  locked['node_modules/lightningcss'].optionalDependencies['lightningcss-linux-x64-gnu'] = '1.34.0'
  assert.throws(() => linuxBindingPlan(locked), /No approved archive/)
})
