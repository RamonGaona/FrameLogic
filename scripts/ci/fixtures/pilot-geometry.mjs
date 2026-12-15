import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export async function createGeometryPilot({ inline = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'framelogic-pilot-geometry-'))
  const remove = () => rm(root, { recursive: true, force: true })
  const constructor = inline
    ? 'new GeometrySummary()'
    : "new Worker(new URL('./geometry-summary.ts', import.meta.url), { type: 'module' })"
  const entry = (inline ? "import GeometrySummary from './geometry-summary.ts?worker&inline'\n" : '') + [
    "if (location.pathname === '/registro') {",
    '  const summary = ' + constructor,
    '  summary.onmessage = ({ data }) => {',
    '    document.documentElement.dataset.auditSpan = String(data.span)',
    '    summary.terminate()',
    '  }',
    '}',
  ].join('\n')

  try {
    await Promise.all([
      writeFile(join(root, 'index.html'), '<!doctype html><meta charset="utf-8"><script type="module" src="/main.js"></script>'),
      writeFile(join(root, 'main.js'), entry),
      writeFile(join(root, 'geometry-summary.ts'), 'self.postMessage({ span: Math.max(1, 3) - Math.min(1, 3) })'),
    ])
    return { root, remove }
  } catch (error) {
    await remove()
    throw error
  }
}
