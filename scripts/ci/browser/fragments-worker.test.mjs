import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { fragmentsWorker, matchesWorkerRequest, validateWorkerUrl } from './fragments-worker.mjs'

const origin = 'https://unpkg.com/@thatopen/fragments@'
const version = '3.4.7'
const path = 'dist/Worker/worker.mjs'
const requested = origin + version + '/dist/worker/worker.mjs'

test('uses the exact consumer URL and serves the bytes from the public export', async () => {
  const worker = await fragmentsWorker()
  const bytes = await readFile(new URL(import.meta.resolve('@thatopen/fragments/worker')))
  assert(bytes.equals(worker.bytes))
  assert(worker.bytes.length > 0)
  assert(matchesWorkerRequest(worker.url, worker))
})

test('recognizes the published path and the lowercase CDN alias the old consumer actually requests', () => {
  assert.equal(validateWorkerUrl(origin + version + '/' + path, version, path), origin + version + '/' + path)
  assert.equal(validateWorkerUrl(requested, version, path), requested)
})

for (const [label, url] of [
  ['wrong version', origin + '3.6.2/' + path],
  ['wrong path', origin + version + '/dist/other/worker.mjs'],
  ['unapproved external host', 'https://example.invalid/@thatopen/fragments@' + version + '/' + path],
]) {
  test('rejects ' + label, () => {
    assert.throws(() => validateWorkerUrl(url, version, path), /Unexpected That Open worker URL/)
    assert.equal(matchesWorkerRequest(url, { url: requested }), false)
  })
}

test('does not serve a different spelling of the path observed from the consumer', () => {
  assert.equal(matchesWorkerRequest(origin + version + '/' + path, { url: requested }), false)
})
