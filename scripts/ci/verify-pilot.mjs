import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build, normalizePath } from 'vite'

const pilotOrigin = 'http://pilot.invalid'
const webRoot = fileURLToPath(new URL('../../apps/web/', import.meta.url))
const technicalAsset = /(?:^|\/)(?:examples|wasm|data|cad)(?:\/|$)|\.(?:wasm|dwg|dxf|ifc|stp|step|flproject|flpiece)$|(?:worker|BimViewport|NativeStepViewer|ComponentsPreview|OpenCascade|web-ifc|dwgdxf|occt)/i

export async function listFiles(directory) {
  const files = []
  for (const entry of await readdir(directory, { withFileTypes: true, recursive: true })) {
    const path = normalizePath(resolve(entry.parentPath, entry.name)).slice(normalizePath(resolve(directory)).length + 1)
    assert(entry.isDirectory() || entry.isFile(), 'Unexpected filesystem entry: ' + path)
    if (entry.isFile()) files.push(path)
  }
  return files.sort()
}

function assetPath(reference, extension) {
  assert(reference && /^(?:\/(?!\/)|\.?\/?[A-Za-z0-9])[A-Za-z0-9._/-]*$/.test(reference)
    && !reference.split('/').includes('..'), 'Invalid pilot asset URL: ' + reference)
  const url = new URL(reference, pilotOrigin)
  assert(url.origin === pilotOrigin && extension.test(url.pathname), 'Invalid pilot asset type: ' + reference)
  return url.pathname.slice(1)
}

function entryTags(html) {
  // Este piloto no usa <base>. La política también rechaza sus variantes
  // toleradas por HTML y aplica incluso si la etiqueta está en un comentario.
  assert(!/<base(?=[\t\n\f\r />])/i.test(html), 'The pilot does not allow HTML base elements')

  const tags = /<(script|link)(?=[\t\n\f\r />])/gi
  const attribute = /[\t\n\f\r ]+([^\t\n\f\r /"'=<>\x60]+)(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"([^"]*)"|'([^']*)'|([^\t\n\f\r "'=<>\x60]+)))?/gy
  const close = /[\t\n\f\r ]*\/?>/gy
  const entries = []
  for (const match of html.matchAll(tags)) {
    const attrs = Object.create(null)
    attribute.lastIndex = match.index + match[0].length
    let end = attribute.lastIndex
    let field
    while ((field = attribute.exec(html))) {
      const [, rawName, doubleQuoted, singleQuoted, unquoted] = field
      const name = rawName.toLowerCase()
      assert(!Object.hasOwn(attrs, name), 'Duplicate pilot HTML attribute: ' + name)
      attrs[name] = doubleQuoted ?? singleQuoted ?? unquoted ?? ''
      end = attribute.lastIndex
    }
    close.lastIndex = end
    assert(close.test(html), 'Unsupported markup in pilot script or link')
    entries.push([match[1].toLowerCase(), attrs])
  }
  return entries
}

function entryReferences(html) {
  const refs = { scripts: [], styles: [], icons: [], preload: [] }
  for (const [tag, attrs] of entryTags(html)) {
    const relation = attrs.rel?.toLowerCase()
    if (tag === 'script') {
      assert.equal(attrs.type?.toLowerCase(), 'module', 'The pilot entry script must be a module')
      refs.scripts.push(assetPath(attrs.src, /\.m?js$/))
    } else if (relation === 'stylesheet') {
      refs.styles.push(assetPath(attrs.href, /\.css$/))
    } else if (relation === 'icon') {
      refs.icons.push(assetPath(attrs.href, /\.svg$/))
    } else if (relation === 'modulepreload') {
      refs.preload.push(assetPath(attrs.href, /\.m?js$/))
    } else {
      assert.fail('Unsupported pilot link relation')
    }
  }
  assert(refs.scripts.length && refs.styles.length && refs.icons.length, 'Pilot needs JavaScript, CSS and a favicon')
  return Object.values(refs).flat()
}

export async function verifyPilot(directory, expected) {
  const files = await listFiles(directory)
  assert(files.includes('index.html'), 'Missing pilot index.html')
  assert(!files.some((path) => technicalAsset.test(path)), 'Technical or development asset in pilot: ' + files.find((path) => technicalAsset.test(path)))
  const index = await readFile(resolve(directory, 'index.html'), 'utf8')
  for (const path of entryReferences(index)) {
    assert(files.includes(path), 'Missing referenced pilot asset: ' + path)
  }
  assert.deepEqual(files, [...expected.keys()].sort(), 'Distribution inventory differs from the pilot build graph')
  for (const path of files) {
    const content = await readFile(resolve(directory, path))
    assert(content.length > 0 && content.equals(expected.get(path)), 'Unexpected pilot output bytes: ' + path)
  }
  return files
}

async function verifyBuild() {
  // Vite runs the existing CAD graph guard and emits a reference in memory.
  const result = await build({
    configFile: resolve(webRoot, 'vite.pilot.config.ts'),
    build: { write: false },
  })
  const expected = new Map()
  for (const { output } of Array.isArray(result) ? result : [result]) {
    for (const entry of output) {
      if (entry.type === 'chunk') {
        assert(!Object.keys(entry.modules).some((id) => /\/ComponentsPreview\.tsx(?:\?|$)/.test(normalizePath(id))),
          'Development gallery appears in the production graph')
      }
      expected.set(entry.fileName, Buffer.from(entry.type === 'chunk' ? entry.code : entry.source))
    }
  }
  const files = await verifyPilot(resolve(webRoot, 'platform/dist'), expected)
  console.log('Verified pilot distribution: ' + files.join(', '))
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await verifyBuild()
}
