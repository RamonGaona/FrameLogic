type ApiErrorKind = 'destination' | 'request' | 'session' | 'aborted' | 'network' | 'redirect' | 'http' | 'response'

const errorMessages: Record<ApiErrorKind, string> = {
  destination: 'El destino no pertenece a la API de FrameLogic.',
  request: 'La solicitud no se pudo preparar.',
  session: 'La operación requiere una sesión válida.',
  aborted: 'Se canceló la solicitud.',
  network: 'No se pudo contactar con la API.',
  redirect: 'La API respondió con una redirección no permitida.',
  http: 'La API no pudo completar la solicitud.',
  response: 'La respuesta de la API no tiene el formato esperado.',
}

// F1-B publica un único campo message para los errores 401 del login.
const loginMessages = {
  invalid_credentials: 'Correo o contraseña incorrectos.',
  account_not_approved: 'La cuenta no está aprobada.',
} as const

type LoginErrorCode = keyof typeof loginMessages

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status?: number
  readonly code?: LoginErrorCode

  constructor(kind: ApiErrorKind, status?: number, code?: LoginErrorCode) {
    super(code ? loginMessages[code] : errorMessages[kind])
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
    this.code = code
  }
}

interface ResponseSchema<T> {
  safeParse(input: unknown): { success: true; data: T } | { success: false }
}

interface ApiClientOptions {
  baseUrl: string
  getAccessToken?: () => string | undefined
  fetch?: typeof globalThis.fetch
}

type ApiRequest = Pick<RequestInit, 'body' | 'headers' | 'method' | 'signal'> & {
  access: 'public' | 'authenticated'
  query?: URLSearchParams
}

type JsonRequest = ApiRequest & { schema?: ResponseSchema<unknown> }
type BinaryRequest = ApiRequest & {
  /** Tipo y subtipo concretos esperados, p. ej. application/pdf. */
  mediaType?: string
}

const segmentPattern = /^[a-z0-9][a-z0-9._~-]*$/i
const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]'])
const mcpRouteRoots = new Set(['sessions', 'poll', 'result', 'close'])
const octetStream = 'application/octet-stream'
const mimeToken = "[!#$%&'*+.^_`|~0-9A-Za-z-]+"
const mimeEssence = mimeToken + '/' + mimeToken
const httpOws = '[ \\t]*'
const concreteMediaType = new RegExp('^' + httpOws + '(' + mimeEssence + ')' + httpOws + '$')
const quotedMimeValue = String.raw`"(?:[\t !#-\[\]-~\x80-\xff]|\\[\t \x21-\x7e\x80-\xff])*"`
const mimeParameter = mimeToken + '=(?:' + mimeToken + '|' + quotedMimeValue + ')'
const contentTypePattern = new RegExp(
  '^' + httpOws + '(' + mimeEssence + ')(?:' + httpOws + ';(?:' + httpOws + mimeParameter + ')?)*' + httpOws + '$',
)

function validateSegments(path: string) {
  const segments = path.split('/').map((segment) => segment.toLowerCase())
  if (
    segments.some((segment) => !segmentPattern.test(segment) || segment === 'mcp')
    || mcpRouteRoots.has(segments[0])
  ) {
    throw new ApiError('destination')
  }
}

function parseBaseUrl(value: string) {
  if (/[\\%?#\s]/u.test(value) || /\/\.{1,2}(?:\/|$)/.test(value)) {
    throw new ApiError('destination')
  }

  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new ApiError('destination')
  }
  if (
    !url || url.username || url.password
    || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopbackHosts.has(url.hostname)))
  ) {
    throw new ApiError('destination')
  }

  const prefix = url.pathname.slice(1).replace(/\/$/, '')
  validateSegments(prefix)
  url.pathname = '/' + prefix + '/'
  return url
}

function matchesJson(contentType: string) {
  return contentType === 'application/json' || contentType.endsWith('+json')
}

function getMediaType(response: Response) {
  const header = response.headers.get('content-type')
  return header ? contentTypePattern.exec(header)?.[1].toLowerCase() ?? '' : ''
}

function requestFailure(signal: AbortSignal | null | undefined, kind: ApiErrorKind = 'network') {
  return new ApiError(signal?.aborted ? 'aborted' : kind)
}

function requireActiveRequest(signal: AbortSignal | null | undefined) {
  if (signal?.aborted) throw new ApiError('aborted')
}

async function loginErrorCode(response: Response, signal: ApiRequest['signal']): Promise<LoginErrorCode | undefined> {
  if (!matchesJson(getMediaType(response))) return

  let body: unknown
  try {
    body = await response.json()
  } catch {
    requireActiveRequest(signal)
    return
  }
  requireActiveRequest(signal)

  if (typeof body !== 'object' || body === null || !('message' in body) || Object.keys(body).length !== 1) return
  if (body.message === loginMessages.invalid_credentials) return 'invalid_credentials'
  if (body.message === loginMessages.account_not_approved) return 'account_not_approved'
}

export function createApiClient(options: ApiClientOptions) {
  const base = parseBaseUrl(options.baseUrl)
  const transport = options.fetch ?? globalThis.fetch
  const getAccessToken = options.getAccessToken

  async function send(path: string, request: ApiRequest, accept: string, method = request.method) {
    validateSegments(path)
    const destination = new URL(path, base)
    if (destination.origin !== base.origin || !destination.pathname.startsWith(base.pathname)) {
      throw new ApiError('destination')
    }
    const { signal } = request
    requireActiveRequest(signal)

    let headers: Headers
    try {
      if (request.query) destination.search = request.query.toString()
      headers = new Headers(request.headers)
      headers.set('Accept', accept)
    } catch {
      throw requestFailure(signal, 'request')
    }
    requireActiveRequest(signal)
    if (headers.has('authorization') || headers.has('proxy-authorization')) {
      throw new ApiError('destination')
    }

    if (request.access === 'authenticated') {
      try {
        const token = getAccessToken?.()
        if (typeof token !== 'string' || !/^[a-z0-9._~+/-]+=*$/i.test(token)) throw new ApiError('session')
        headers.set('Authorization', 'Bearer ' + token)
      } catch {
        throw requestFailure(signal, 'session')
      }
      requireActiveRequest(signal)
    }

    let response: Response
    try {
      response = await transport(destination, {
        body: request.body,
        credentials: 'omit',
        headers,
        method,
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal,
      })
    } catch {
      throw requestFailure(signal)
    }

    if (response.redirected || response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
      throw new ApiError('redirect')
    }
    return response
  }

  async function json<T>(path: string, request: ApiRequest & { schema: ResponseSchema<T> }): Promise<T>
  async function json(path: string, request: JsonRequest): Promise<unknown>
  async function json(path: string, request: JsonRequest) {
    const publicLogin = path === 'auth/login' && request.access === 'public'
    const method = request.method ?? (publicLogin ? 'POST' : undefined)
    const response = await send(path, request, 'application/json', method)
    if (!response.ok) {
      const code = response.status === 401 && publicLogin && method?.toUpperCase() === 'POST'
        ? await loginErrorCode(response, request.signal)
        : undefined
      throw new ApiError('http', response.status, code)
    }

    let data: unknown
    if (response.status !== 204 && response.status !== 205) {
      if (!matchesJson(getMediaType(response))) throw new ApiError('response')
      try {
        data = await response.json()
      } catch {
        requireActiveRequest(request.signal)
        throw new ApiError('response')
      }
    }
    if (!request.schema) return data
    const result = request.schema.safeParse(data)
    if (!result.success) throw new ApiError('response')
    return result.data
  }

  async function binary(path: string, request: BinaryRequest) {
    requireActiveRequest(request.signal)
    const mediaType = concreteMediaType.exec(request.mediaType ?? octetStream)?.[1].toLowerCase()
    if (!mediaType || mediaType.includes('*') || matchesJson(mediaType) || mediaType === 'text/html') {
      throw new ApiError('request')
    }

    const response = await send(path, request, mediaType)
    if (!response.ok) throw new ApiError('http', response.status)
    if (getMediaType(response) !== mediaType) throw new ApiError('response')
    try {
      return await response.blob()
    } catch {
      throw requestFailure(request.signal)
    }
  }

  return { json, binary }
}
