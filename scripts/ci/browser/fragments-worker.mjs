import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFile, realpath } from 'node:fs/promises'
import { createRequire, findPackageJSON } from 'node:module'
import { dirname, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const packageName = '@thatopen/fragments'
const workspace = fileURLToPath(new URL('../../../', import.meta.url))
const bimPackage = new URL('../../../packages/bim/core/package.json', import.meta.url)
const captureUrl = (
  "import { FragmentsManager } from '@thatopen/components'\n" +
  "const requests = []\n" +
  "globalThis.fetch = async (url) => { requests.push(String(url)); return new Response('fixture') }\n" +
  "await FragmentsManager.getWorker()\n" +
  "console.log(JSON.stringify(requests))"
)

export function validateWorkerUrl(requested, version, exportPath) {
  const prefix = 'https://unpkg.com/' + packageName + '@' + version + '/'
  const published = prefix + exportPath
  // Fragments 3.4.7 uses the lowercase CDN alias for its capitalized export.
  // Capture the consumer URL first, then allow only that exact URL in Chromium.
  const legacyAlias = prefix + exportPath.replace(/^dist\/Worker\//, 'dist/worker/')
  assert(requested === published || requested === legacyAlias,
    'Unexpected That Open worker URL: ' + requested + '; expected export ' + published)
  return requested
}

export function matchesWorkerRequest(requested, worker) {
  return worker !== undefined && requested === worker.url
}

export async function fragmentsWorker() {
  const manifestPath = findPackageJSON(packageName, import.meta.url)
  assert(manifestPath, 'Cannot locate @thatopen/fragments package metadata')
  const [{ name, version }, lock] = await Promise.all([
    readFile(manifestPath, 'utf8').then(JSON.parse),
    readFile(new URL('../../../package-lock.json', import.meta.url), 'utf8').then(JSON.parse),
  ])
  assert.equal(name, packageName)
  const lockPath = relative(workspace, dirname(manifestPath)).split(sep).join('/')
  assert.equal(version, lock.packages[lockPath]?.version, 'Installed Fragments differs from lockfile: ' + lockPath)

  const exportFile = await realpath(fileURLToPath(import.meta.resolve('@thatopen/fragments/worker')))
  const componentsManifest = findPackageJSON('@thatopen/components', bimPackage)
  assert(componentsManifest, 'Cannot locate the CAD consumer @thatopen/components')
  const consumerWorker = createRequire(componentsManifest).resolve('@thatopen/fragments/worker')
  assert.equal(await realpath(consumerWorker), exportFile, 'CAD and Playwright resolve different Fragments workers')
  const exportPath = relative(dirname(await realpath(manifestPath)), exportFile).split(sep).join('/')
  assert(!exportPath.startsWith('../'), 'Worker export is outside the Fragments package')

  // Isolate the real consumer and its worker cache from the test runner and Vite.
  const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '--eval', captureUrl], {
    cwd: dirname(fileURLToPath(bimPackage)), timeout: 15_000,
  })
  const requests = JSON.parse(stdout)
  assert.equal(requests.length, 1, 'FragmentsManager should request exactly one worker')
  return {
    url: validateWorkerUrl(requests[0], version, exportPath),
    bytes: await readFile(exportFile),
  }
}
