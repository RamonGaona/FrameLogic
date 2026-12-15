import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))

export function verifyInstalledTree(root, locked, extra = {}) {
  const expected = { ...locked, ...extra }
  const seen = new Set()

  function packageAt(key) {
    const directory = join(root, key)
    const installed = readJson(join(directory, 'package.json'))
    const entry = expected[key]
    assert(entry, 'Unexpected installed package: ' + key + '@' + installed.version)
    if (entry.link) {
      assert.equal(realpathSync(directory), realpathSync(join(root, entry.resolved)), key + ' link target')
    } else {
      assert.equal(installed.version, entry.version, key + ' differs from the approved version')
      if (entry.name) assert.equal(installed.name, entry.name, key + ' package name')
      scanModules(key + '/node_modules')
    }
    seen.add(key)
  }

  function scanModules(key) {
    if (!existsSync(join(root, key))) return
    for (const entry of readdirSync(join(root, key), { withFileTypes: true })) {
      if (entry.name.startsWith('.') || !(entry.isDirectory() || entry.isSymbolicLink())) continue
      const path = key + '/' + entry.name
      if (entry.name.startsWith('@')) {
        for (const scoped of readdirSync(join(root, path), { withFileTypes: true })) {
          if (scoped.isDirectory() || scoped.isSymbolicLink()) packageAt(path + '/' + scoped.name)
        }
      } else {
        packageAt(path)
      }
    }
  }

  scanModules('node_modules')
  for (const key of Object.keys(locked)) {
    if (key && !key.split('/').includes('node_modules')) scanModules(key + '/node_modules')
  }
  for (const [key, entry] of Object.entries(expected)) {
    // npm may omit optional dependencies on platforms where they do not apply.
    if (key.split('/').includes('node_modules') && !entry.optional) {
      assert(seen.has(key), 'Missing locked package: ' + key)
    }
  }
  return seen.size
}

const lightningBinding = 'lightningcss-linux-x64-gnu'
// The optional package is declared by the locked lightningcss consumer, but its
// Linux tarball is missing from this lockfile. Approve exactly these npm bytes.
const lightningTarball = {
  version: '1.33.0',
  integrity: 'sha512-ar+Ju7LmcN0Jo4FpL4hpFybwNG9/3A/Br5KW2n2jyODg3MEZXaDYADdemoNS+BDNfMgKvylJLj4S5tyRActuAg==',
}

export function linuxBindingPlan(locked) {
  const consumers = [
    ['rolldown', '@rolldown/binding-linux-x64-gnu'],
    ['lightningcss', lightningBinding],
  ]
  return consumers.map(([consumer, name]) => {
    const parent = 'node_modules/' + consumer
    const version = locked[parent]?.optionalDependencies?.[name]
    assert(version, 'Missing Linux optional dependency for ' + consumer)
    const nested = parent + '/node_modules/' + name
    const path = locked[nested] ? nested : locked['node_modules/' + name] ? 'node_modules/' + name : nested
    const entry = locked[path] ?? (name === lightningBinding ? lightningTarball : undefined)
    assert(entry?.integrity && entry.version === version, 'No approved archive for ' + name + '@' + version)
    return { parent, name, version, path, integrity: entry.integrity }
  })
}

function materializeBinding(root, binding) {
  const destination = join(root, binding.path)
  if (existsSync(destination)) return

  mkdirSync(dirname(destination), { recursive: true })
  const temporary = mkdtempSync(join(dirname(destination), '.framelogic-native-'))
  try {
    const archive = JSON.parse(execFileSync('npm', [
      'pack', binding.name + '@' + binding.version, '--ignore-scripts', '--json',
    ], { cwd: temporary, encoding: 'utf8' }))[0]
    assert.equal(archive.name, binding.name)
    assert.equal(archive.version, binding.version)
    const tarball = join(temporary, archive.filename)
    const integrity = 'sha512-' + createHash('sha512').update(readFileSync(tarball)).digest('base64')
    assert.equal(integrity, binding.integrity, 'Unexpected npm tarball for ' + binding.name)
    const unpacked = join(temporary, 'unpacked')
    mkdirSync(unpacked)
    execFileSync('tar', ['-xzf', tarball, '--strip-components=1', '-C', unpacked])
    const manifest = readJson(join(unpacked, 'package.json'))
    assert.equal(manifest.name, binding.name)
    assert.equal(manifest.version, binding.version)
    renameSync(unpacked, destination)
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
}

async function prepare(root) {
  assert(process.platform === 'linux' && process.arch === 'x64'
    && process.report.getReport().header.glibcVersionRuntime, 'Validate requires Linux x64 with glibc')
  const locked = readJson(join(root, 'package-lock.json')).packages
  const before = verifyInstalledTree(root, locked)
  const plan = linuxBindingPlan(locked)
  for (const binding of plan) {
    materializeBinding(root, binding)
    const requireFromConsumer = createRequire(join(root, binding.parent, 'package.json'))
    const entry = realpathSync(requireFromConsumer.resolve(binding.name))
    assert.equal(dirname(entry), realpathSync(join(root, binding.path)), 'Wrong binding used by ' + binding.parent)
    console.log(binding.name + '@' + binding.version + ' -> ' + binding.path)
  }
  const extras = Object.fromEntries(plan.filter((item) => !locked[item.path])
    .map(({ path, name, version }) => [path, { name, version }]))
  const after = verifyInstalledTree(root, locked, extras)
  const { rolldown } = await import('rolldown')
  const { transform } = await import('lightningcss')
  const bundle = await rolldown({
    input: 'native-probe',
    plugins: [{
      name: 'native-probe',
      resolveId: (id) => id === 'native-probe' ? '\0native-probe' : null,
      load: (id) => id === '\0native-probe' ? 'export const probe = 1' : null,
    }],
  })
  try {
    assert((await bundle.generate()).output.some((entry) => entry.type === 'chunk'))
  } finally {
    await bundle.close()
  }
  assert(transform({ filename: 'probe.css', code: Buffer.from('a { color: red }') }).code.length > 0)
  console.log('Verified installed package paths and versions: ' + before + ' before, ' + after + ' after')
  console.log('Rolldown and Lightning CSS loaded their native bindings')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await prepare(process.cwd())
}
