import { createServer } from 'node:http'
import { once } from 'node:events'
import { loginResponseSchema } from '@framelogic/contracts'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, createApiClient } from '../../src/platform/api/client.js'

const baseUrl = 'https://api.example.test:8443/api/v1/'
const publicRequest = { access: 'public' } as const
const authenticatedRequest = { access: 'authenticated' } as const

function fixture(response = new Response(null, { status: 204 })) {
  const transport = vi.fn<typeof fetch>().mockResolvedValue(response)
  const getAccessToken = vi.fn(() => 'sample.jwt.signature')
  const api = createApiClient({ baseUrl, fetch: transport, getAccessToken })
  return { api, transport, getAccessToken }
}

describe('destino y autenticación', () => {
  it.each([
    'http://api.example.test/api/', 'ftp://localhost/api/', 'https://api.example.test/',
    'https://api.example.test/mcp/', 'https://api.example.test/sessions/', 'https://api.example.test/api//v1/',
    'https://test-user@api.example.test/api/',
  ])('rechaza una base no permitida (%s)', (url) => {
    expect(() => createApiClient({ baseUrl: url })).toThrow(ApiError)
  })

  it.each([
    'https://other.example.test:8443/api/v1/projects',
    'https://api.example.test:8444/api/v1/projects',
    '//api.example.test:8443/api/v1/projects',
    '../projects', 'projects/../files', 'projects/%2e%2e', 'projects%2ffiles',
    'projects\\files', 'projects?search=muestra', 'mcp', 'MCP/poll', 'sessions/sample/poll',
    'projects/mcp',
  ])('rechaza la ruta antes de consultar el JWT (%s)', async (path) => {
    const { api, transport, getAccessToken } = fixture()
    await expect(api.json(path, authenticatedRequest)).rejects.toMatchObject({ kind: 'destination' })
    expect(transport).not.toHaveBeenCalled()
    expect(getAccessToken).not.toHaveBeenCalled()
  })

  it('usa el origen, puerto y prefijo configurados y transmite AbortSignal', async () => {
    const { api, transport } = fixture()
    const controller = new AbortController()
    const query = new URLSearchParams({ name: 'Proyecto / muestra' })
    await api.json('projects', { ...authenticatedRequest, query, signal: controller.signal })

    const [url, init] = transport.mock.calls[0]
    expect(String(url)).toBe('https://api.example.test:8443/api/v1/projects?name=Proyecto+%2F+muestra')
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer sample.jwt.signature')
    expect(init).toMatchObject({ redirect: 'error', credentials: 'omit', signal: controller.signal })
  })

  it('omite el Bearer público aunque haya una sesión en memoria', async () => {
    const { api, transport, getAccessToken } = fixture()
    await api.json('auth/login', { ...publicRequest, method: 'POST' })
    expect(new Headers(transport.mock.calls[0][1]?.headers).has('Authorization')).toBe(false)
    expect(getAccessToken).not.toHaveBeenCalled()
  })

  it('bloquea cabeceras de autenticación externas', async () => {
    const { api, transport } = fixture()
    await expect(api.json('auth/login', {
      ...publicRequest, headers: { authorization: 'Bearer ficticio' },
    })).rejects.toMatchObject({ kind: 'destination' })
    expect(transport).not.toHaveBeenCalled()
  })

  it('falla antes de llamar al servidor si no hay token', async () => {
    const transport = vi.fn<typeof fetch>()
    const api = createApiClient({ baseUrl, fetch: transport })
    await expect(api.json('projects', authenticatedRequest)).rejects.toMatchObject({ kind: 'session' })
    expect(transport).not.toHaveBeenCalled()
  })

  it('rechaza una redirección real sin efectuar la segunda solicitud', async () => {
    const requests: string[] = []
    const server = createServer((req, res) => {
      requests.push(req.url ?? '')
      if (req.url === '/api/redirect') res.writeHead(307, { Location: '/api/target' })
      res.end()
    })
    server.listen(0, '127.0.0.1')
    try {
      await once(server, 'listening')
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Falta la dirección de prueba.')
      const api = createApiClient({
        baseUrl: 'http://127.0.0.1:' + address.port + '/api/',
        getAccessToken: () => 'sample.jwt.signature',
      })
      await expect(api.json('redirect', authenticatedRequest)).rejects.toBeInstanceOf(ApiError)
      expect(requests).toEqual(['/api/redirect'])
    } finally {
      const closed = once(server, 'close')
      server.close()
      server.closeAllConnections()
      await closed
    }
  })
})

describe('lectura y normalización de respuestas', () => {
  it('valida JSON con el contrato de login del workspace', async () => {
    const session = { accessToken: 'sample.jwt.signature', user: { id: 'sample', name: 'Muestra', email: 'sample@example.test', approved: true } }
    const { api } = fixture(Response.json(session))
    const result = await api.json('auth/login', { ...publicRequest, schema: loginResponseSchema })
    expect(result).toEqual(session)
  })

  it('rechaza formas inesperadas y HTML', async () => {
    const invalid = fixture(Response.json({ invalid: true }))
    await expect(invalid.api.json('auth/login', { ...publicRequest, schema: loginResponseSchema }))
      .rejects.toMatchObject({ kind: 'response' })
    const fallback = fixture(new Response('<h1>SPA</h1>', { headers: { 'Content-Type': 'text/html' } }))
    await expect(fallback.api.binary('files/sample/download', authenticatedRequest))
      .rejects.toMatchObject({ kind: 'response' })
  })

  it('devuelve un Blob y admite respuestas JSON sin contenido', async () => {
    const file = fixture(new Response(Uint8Array.of(10, 50), { headers: { 'Content-Type': 'application/octet-stream' } }))
    const blob = await file.api.binary('files/sample/download', authenticatedRequest)
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(Uint8Array.of(10, 50))
    await expect(fixture().api.json('projects', authenticatedRequest)).resolves.toBeUndefined()
  })

  it('normaliza errores sin filtrar datos de la API ni de fetch', async () => {
    const { api, transport } = fixture(Response.json({ detail: 'dato privado ficticio' }, { status: 401 }))
    await expect(api.json('projects', authenticatedRequest)).rejects.toMatchObject({
      kind: 'http', status: 401, message: 'La API no pudo completar la solicitud.',
    })
    transport.mockRejectedValueOnce(new Error('mensaje privado ficticio'))
    await expect(api.json('projects', authenticatedRequest)).rejects.toMatchObject({
      kind: 'network', message: 'No se pudo contactar con la API.',
    })
  })

  it('mantiene el tipo de error de una operación cancelada', async () => {
    const { api, transport } = fixture()
    const controller = new AbortController()
    transport.mockImplementationOnce(async () => {
      controller.abort()
      throw new DOMException('cancelado', 'AbortError')
    })
    await expect(api.json('projects', { ...authenticatedRequest, signal: controller.signal }))
      .rejects.toMatchObject({ kind: 'aborted' })
  })
})


describe('FRONT-1-R1: 401 público de login', () => {
  it.each([
    ['Correo o contraseña incorrectos.', 'invalid_credentials'],
    ['La cuenta no está aprobada.', 'account_not_approved'],
  ])('clasifica el motivo publicado por F1-B (%s)', async (message, code) => {
    const { api, transport } = fixture(Response.json({ message }, { status: 401 }))

    await expect(api.json('auth/login', publicRequest)).rejects.toMatchObject({
      name: 'ApiError', kind: 'http', status: 401, code, message,
    })
    expect(transport.mock.calls[0][1]?.method).toBe('POST')
  })

  it.each([
    ['motivo desconocido', '{"message":"detalle-interno-ficticio"}', 'application/json'],
    ['JSON inválido', '{"message":"detalle-interno-ficticio"', 'application/json'],
    ['cuerpo con campos adicionales', '{"message":"La cuenta no está aprobada.","debug":"detalle-interno-ficticio"}', 'application/json'],
    ['mensaje de tipo incorrecto', '{"message":["La cuenta no está aprobada."]}', 'application/json'],
    ['MIME incorrecto', '{"message":"La cuenta no está aprobada."}', 'text/plain'],
  ])('usa un 401 genérico para %s', async (_label, body, contentType) => {
    const { api } = fixture(new Response(body, { status: 401, headers: { 'Content-Type': contentType } }))

    await expect(api.json('auth/login', publicRequest)).rejects.toMatchObject({
      kind: 'http', status: 401, code: undefined, message: 'La API no pudo completar la solicitud.',
    })
  })

  it.each([
    ['projects', authenticatedRequest, 401],
    ['auth/login', authenticatedRequest, 401],
    ['auth/login', { ...publicRequest, method: 'GET' }, 401],
    ['auth/login', { ...publicRequest, method: 'POST' }, 403],
  ] as const)('conserva el error genérico fuera del 401 de POST público (%s, %o, %d)', async (path, request, status) => {
    const { api } = fixture(Response.json({ message: 'La cuenta no está aprobada.' }, { status }))

    await expect(api.json(path, request)).rejects.toMatchObject({
      kind: 'http', status, code: undefined, message: 'La API no pudo completar la solicitud.',
    })
  })
})

describe('FRONT-1-R1: representación binaria', () => {
  const bytes = Uint8Array.of(0, 255, 31, 128, 13, 10)

  it('admite el octet-stream firmado, con parámetros MIME, y preserva todos los bytes', async () => {
    const { api, transport } = fixture(new Response(bytes, {
      headers: { 'Content-Type': 'Application/Octet-Stream; profile="demo;v1"' },
    }))

    const blob = await api.binary('files/demo', authenticatedRequest)

    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes)
    expect(new Headers(transport.mock.calls[0][1]?.headers).get('Accept')).toBe('application/octet-stream')
  })

  it('usa el tipo específico declarado por la operación', async () => {
    const { api, transport } = fixture(new Response(bytes, { headers: { 'Content-Type': 'application/pdf' } }))

    const blob = await api.binary('files/demo', { ...authenticatedRequest, mediaType: 'Application/PDF' })

    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes)
    expect(new Headers(transport.mock.calls[0][1]?.headers).get('Accept')).toBe('application/pdf')
  })

  it.each([
    ['application/pdf', 'tipo distinto del octet-stream esperado'],
    [undefined, 'cabecera ausente'],
    ['application/octet-stream; profile=demo, text/html', 'cabecera ambigua con varios tipos'],
    ['application/octet-stream; profile="demo', 'parámetro malformado'],
  ])('rechaza el MIME %s (%s)', async (contentType, _scenario) => {
    const { api } = fixture(new Response(bytes, {
      headers: contentType ? { 'Content-Type': contentType } : undefined,
    }))

    await expect(api.binary('files/demo', authenticatedRequest)).rejects.toMatchObject({
      kind: 'response', message: 'La respuesta de la API no tiene el formato esperado.',
    })
  })

  it('rechaza una página de mantenimiento text/plain con HTTP 200', async () => {
    const { api } = fixture(new Response('mantenimiento: diagnóstico-ficticio', {
      headers: { 'Content-Type': 'text/plain' },
    }))

    await expect(api.binary('files/demo', authenticatedRequest)).rejects.toMatchObject({
      kind: 'response', message: 'La respuesta de la API no tiene el formato esperado.',
    })
  })

  it('rechaza un tipo esperado genérico antes de solicitar el binario', async () => {
    const { api, transport, getAccessToken } = fixture()

    await expect(api.binary('files/demo', { ...authenticatedRequest, mediaType: '*/*' }))
      .rejects.toMatchObject({ kind: 'request' })
    expect(getAccessToken).not.toHaveBeenCalled()
    expect(transport).not.toHaveBeenCalled()
  })
})

describe('FRONT-1-R2: gramática de Content-Type HTTP', () => {
  const octetStream = 'application/octet-stream'
  const bytes = Uint8Array.of(0, 70, 76, 255)

  function rawContentType(value: string) {
    // Expone al analizador el valor exacto, sin la normalización de Headers.
    const response = new Response(bytes)
    vi.spyOn(response.headers, 'get').mockReturnValue(value)
    return fixture(response)
  }

  const tokenSamples = [
    '0123456789',
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    'abcdefghijklmnopqrstuvwxyz',
    "!#$%&'*+-.^_`|~",
  ]

  it.each([
    'profile=frame_logic',
    'frame_logic=v1',
    ...tokenSamples.map((token) => token + '=' + token),
  ])('admite el parámetro MIME %s', async (parameter) => {
    const header = octetStream + '; ' + parameter
    const { api } = fixture(new Response(bytes, { headers: { 'Content-Type': header } }))

    expect(new Uint8Array(await (await api.binary('files/demo', publicRequest)).arrayBuffer())).toEqual(bytes)
  })

  it('admite el subtipo con guion bajo y preserva los bytes', async () => {
    const mediaType = 'application/vnd.frame_logic'
    const { api, transport } = fixture(new Response(bytes, { headers: { 'Content-Type': mediaType } }))

    const blob = await api.binary('files/demo', { ...publicRequest, mediaType })

    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes)
    expect(new Headers(transport.mock.calls[0][1]?.headers).get('Accept')).toBe(mediaType)
  })

  it('rechaza en tokens cada carácter ASCII fuera de tchar', async () => {
    const allowed = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#$%&'*+-.^_`|~"
    for (let code = 0; code <= 0x7f; code++) {
      const character = String.fromCharCode(code)
      if (allowed.includes(character)) continue

      const { api } = rawContentType(octetStream + '; profile=a' + character + 'b')
      await expect(api.binary('files/demo', publicRequest), 'ASCII 0x' + code.toString(16))
        .rejects.toMatchObject({ kind: 'response' })
    }
  })

  it.each([
    ['espacio y tabulador alrededor de punto y coma', ' \t' + octetStream + '\t ; \tprofile=demo \t'],
    ['parámetros vacíos', octetStream + '; \t ; profile=demo \t; \t'],
    ['valor entrecomillado con espacios y delimitadores', octetStream + '; profile="a b\tc;d,e"'],
    ['valor entrecomillado con escapes', octetStream + '; profile="a\\"b\\\\c"'],
    ['U+00A0 dentro de un valor entrecomillado', octetStream + '; profile="a\u00a0b"'],
  ])('admite %s', async (_scenario, header) => {
    const { api } = rawContentType(header)
    const blob = await api.binary('files/demo', publicRequest)

    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes)
  })

  it.each([
    ['U+00A0 al inicio', '\u00a0' + octetStream],
    ['U+00A0 al final', octetStream + '\u00a0'],
    ['U+00A0 alrededor del separador', octetStream + '\u00a0; profile=demo'],
    ['U+2003 fuera de comillas', octetStream + ';\u2003profile=demo'],
    ['U+2003 fuera de obs-text incluso entre comillas', octetStream + '; profile="a\u2003b"'],
    ['U+FEFF al final', octetStream + '\ufeff'],
    ['espacio alrededor de la barra', 'application /octet-stream'],
    ['espacio antes de igual', octetStream + '; profile =demo'],
    ['tabulador después de igual', octetStream + '; profile=\tdemo'],
    ['coma entre representaciones', octetStream + ', text/plain'],
    ['parámetro sin nombre', octetStream + '; =demo'],
    ['tabulador vertical entrecomillado', octetStream + '; profile="a\vb"'],
  ])('rechaza %s en Content-Type', async (_scenario, header) => {
    const { api } = rawContentType(header)
    await expect(api.binary('files/demo', publicRequest)).rejects.toMatchObject({ kind: 'response' })
  })

  it('acepta OWS HTTP alrededor del tipo esperado y normaliza su capitalización', async () => {
    const { api, transport } = fixture(new Response(bytes, { headers: { 'Content-Type': octetStream } }))

    const blob = await api.binary('files/demo', { ...publicRequest, mediaType: '\t Application/Octet-Stream \t' })

    expect(new Headers(transport.mock.calls[0][1]?.headers).get('Accept')).toBe(octetStream)
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes)
  })

  it.each([
    ['U+00A0', '\u00a0' + octetStream],
    ['U+2003', octetStream + '\u2003'],
    ['U+212A que se convertiría en ASCII al bajar a minúsculas', 'application/vnd.\u212Atest'],
    ['salto de línea', octetStream + '\n'],
    ['espacio dentro del tipo', 'application/ octet-stream'],
    ['parámetros en la declaración de tipo y subtipo', octetStream + '; profile=demo'],
  ])('rechaza el tipo esperado con %s antes de fetch', async (_scenario, mediaType) => {
    const { api, transport } = fixture()

    await expect(api.binary('files/demo', { ...publicRequest, mediaType })).rejects.toMatchObject({ kind: 'request' })
    expect(transport).not.toHaveBeenCalled()
  })
})

describe('FRONT-1-R1: fallos antes de fetch', () => {
  const privateMarker = 'marcador-privado-ficticio'

  it('normaliza una cabecera inválida antes de consultar la sesión', async () => {
    const { api, transport, getAccessToken } = fixture()
    const result = api.json('projects', {
      ...authenticatedRequest, headers: { ['bad header ' + privateMarker]: 'value' },
    })

    await expect(result).rejects.toBeInstanceOf(ApiError)
    await expect(result).rejects.toMatchObject({ kind: 'request', message: 'La solicitud no se pudo preparar.' })
    await expect(result).rejects.not.toHaveProperty('cause')
    expect(getAccessToken).not.toHaveBeenCalled()
    expect(transport).not.toHaveBeenCalled()
  })

  it('normaliza un fallo del proveedor de sesión sin conservar su mensaje ni su causa', async () => {
    const { api, transport, getAccessToken } = fixture()
    getAccessToken.mockImplementationOnce(() => { throw new Error(privateMarker) })
    const result = api.json('projects', authenticatedRequest)

    await expect(result).rejects.toBeInstanceOf(ApiError)
    await expect(result).rejects.toMatchObject({ kind: 'session', message: 'La operación requiere una sesión válida.' })
    await expect(result).rejects.not.toHaveProperty('cause')
    expect(transport).not.toHaveBeenCalled()
  })

  it('evita leer el token y llamar a fetch si la señal ya está cancelada', async () => {
    const { api, transport, getAccessToken } = fixture()

    await expect(api.json('projects', { ...authenticatedRequest, signal: AbortSignal.abort(privateMarker) }))
      .rejects.toMatchObject({ kind: 'aborted', message: 'Se canceló la solicitud.' })
    expect(getAccessToken).not.toHaveBeenCalled()
    expect(transport).not.toHaveBeenCalled()
  })

  it('conserva la cancelación si falla la preparación de cabeceras', async () => {
    const { api, transport, getAccessToken } = fixture()
    const controller = new AbortController()
    const headers = {
      get 'x-fixture'(): string {
        controller.abort(privateMarker)
        throw new Error(privateMarker)
      },
    }

    await expect(api.json('projects', { ...authenticatedRequest, headers, signal: controller.signal }))
      .rejects.toMatchObject({ kind: 'aborted', message: 'Se canceló la solicitud.' })
    expect(getAccessToken).not.toHaveBeenCalled()
    expect(transport).not.toHaveBeenCalled()
  })

  it.each([true, false])('conserva la cancelación durante la consulta del proveedor si lanza: %s', async (throws) => {
    const { api, transport, getAccessToken } = fixture()
    const controller = new AbortController()
    getAccessToken.mockImplementationOnce(() => {
      controller.abort(privateMarker)
      if (throws) throw new Error(privateMarker)
      return 'sample.jwt.signature'
    })

    await expect(api.json('projects', { ...authenticatedRequest, signal: controller.signal }))
      .rejects.toMatchObject({ kind: 'aborted', message: 'Se canceló la solicitud.' })
    expect(transport).not.toHaveBeenCalled()
  })
})
