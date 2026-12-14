import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { PlatformRoutes } from './PlatformRoutes.js'
import { TextArea, TextField } from '../../design-system/components/Fields.js'

function renderRoute(path: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <PlatformRoutes />
    </MemoryRouter>,
  )
}

describe('rutas y layouts de plataforma', () => {
  it.each([
    ['/', 'public', '<h1>FrameLogic</h1>'],
    ['/acceso', 'auth', '<h1>Iniciar sesión</h1>'],
    ['/registro', 'auth', '<h1>Solicitar acceso</h1>'],
    ['/acceso/pendiente', 'auth', '<h1>Solicitud pendiente</h1>'],
    ['/cad', 'public', '<h1>Página no encontrada</h1>'],
    ['/modelador/project/sample?threeNative=1', 'public', '<h1>Página no encontrada</h1>'],
    ['/?threeNative=1', 'public', '<h1>FrameLogic</h1>'],
  ])('muestra la vista esperada en %s', (path, layout, heading) => {
    const html = renderRoute(path)
    expect(html).toContain('data-layout="' + layout + '"')
    expect(html).toContain(heading)
    expect(html).not.toContain('<canvas')
  })
})

describe('asociaciones accesibles de los campos', () => {
  it('asocia etiqueta, indicación y error en el campo de texto', () => {
    const html = renderToStaticMarkup(<TextField id="sample" label="Nombre" hint="Indicación" error="Error de muestra" />)
    expect(html).toContain('for="sample"')
    expect(html).toContain('aria-describedby="sample-hint sample-error"')
    expect(html).toContain('aria-invalid="true"')
    expect(html).toContain('id="sample-error" role="alert"')
  })

  it('combina la descripción del consumidor con la indicación del área de texto', () => {
    const html = renderToStaticMarkup(<TextArea id="notes" label="Notas" hint="Indicación" aria-describedby="external" />)
    expect(html).toContain('for="notes"')
    expect(html).toContain('aria-describedby="external notes-hint"')
    expect(html).not.toContain('aria-invalid')
  })
})
