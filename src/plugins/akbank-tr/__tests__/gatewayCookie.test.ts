import fetchMock from 'fetch-mock'
import { AkbankFetchApi } from '../fetchApi'
import { DeviceIdentity } from '../types'

const SAFETY_NET = { status: 503, body: { MessageList: [{ Code: 'UNSTUBBED-REQUEST' }] } }
const ENTRY_POINT = 'https://akbankmobil.akbank.com.tr/EntryPointServiceNative/EntryPointService/EntryPointJson'
const SECURE_SERVER_STATUS = 'https://apimobile.akbank.com.tr/splash/v4/secureserversessionless/status/active'
const identity: DeviceIdentity = { clientUid: '0011223344556677', model: 'Pixel 8' }
const login = '10000000146'
const deviceOs = 'ANDROID 15|V4.72.0|Google Pixel 8|TR|nonce|Pixel 8'

// The official app replays a Set-Cookie value that starts with NSC, attributes included, with every request to the
// host that set it (NetScalerCookieNetworkInterceptor, wb7/f.java, app 4.72.0). No Set-Cookie of the bank has ever
// been observed: the three production replies carry none. Both values are written from the app's interceptor; they
// are invented and hold no customer data, and the first production Set-Cookie replaces them. The login and the
// device text of the status request are written values too.
const gatewayCookie = 'NSC_written-gateway=ffffffff0956c7c8;path=/'
const statusCookie = 'NSC_written-status=ffffffff0956c7c9;path=/'

interface SentRequest {
  headers: Record<string, string>
  cookies?: unknown
}

function sentRequests (url: string): SentRequest[] {
  return fetchMock.calls(url).map(([, options]) => {
    const init = (options ?? {}) as RequestInit & { cookies?: unknown }
    return {
      headers: (init.headers ?? {}) as Record<string, string>,
      cookies: init.cookies
    }
  })
}

// The status reply is an empty written object: no reply to the status request has ever been observed.
let statusReply: { status?: number, body?: unknown, headers?: Record<string, string> } = { status: 200, body: {} }

beforeEach(() => {
  fetchMock.catch(SAFETY_NET)
  statusReply = { status: 200, body: {} }
  fetchMock.mock(SECURE_SERVER_STATUS, () => statusReply, { method: 'POST' })
})

afterEach(() => {
  fetchMock.restore()
  jest.restoreAllMocks()
})

describe('Akbank gateway cookie', () => {
  it('replays the gateway cookie verbatim with the next request to the same host', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.once(ENTRY_POINT, { status: 200, headers: { 'set-cookie': gatewayCookie, 'content-type': 'text/html' }, body: {} }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    const api = new AkbankFetchApi({ identity })
    await api.request('Mobile/Probe', {})
    await api.request('Mobile/Probe', {})
    const [first, second] = sentRequests(ENTRY_POINT)
    expect(first.headers.Cookie).toBeUndefined()
    expect(second.headers.Cookie).toBe(gatewayCookie)
  })

  it('disables the shared fetch cookie jar for its requests', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    const api = new AkbankFetchApi({ identity })
    await api.request('Mobile/Probe', {})
    await api.checkSecureServerStatus(login, deviceOs)
    expect(sentRequests(ENTRY_POINT)[0].cookies).toBe('omit')
    expect(sentRequests(SECURE_SERVER_STATUS)[0].cookies).toBe('omit')
  })

  it('keeps the gateway cookies of the status host and the entry-point host separate', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    statusReply = { status: 200, body: {}, headers: { 'set-cookie': statusCookie, 'content-type': 'application/json' } }
    fetchMock.once(ENTRY_POINT, { status: 200, headers: { 'set-cookie': gatewayCookie, 'content-type': 'text/html' }, body: {} }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    const api = new AkbankFetchApi({ identity })
    await api.checkSecureServerStatus(login, deviceOs)
    await api.request('Mobile/Probe', {})
    await api.request('Mobile/Probe', {})
    statusReply = { status: 200, body: {} }
    await api.checkSecureServerStatus(login, deviceOs)
    const statusRequests = sentRequests(SECURE_SERVER_STATUS)
    expect(statusRequests[0].headers.Cookie).toBeUndefined()
    expect(sentRequests(ENTRY_POINT)[0].headers.Cookie).toBeUndefined()
    expect(sentRequests(ENTRY_POINT)[1].headers.Cookie).toBe(gatewayCookie)
    expect(statusRequests[1].headers.Cookie).toBe(statusCookie)
  })

  it('ignores a Set-Cookie that does not name an NSC cookie', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.once(ENTRY_POINT, { status: 200, headers: { 'set-cookie': 'written-session=ffffffff0956c7c8;path=/', 'content-type': 'text/html' }, body: {} }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    const api = new AkbankFetchApi({ identity })
    await api.request('Mobile/Probe', {})
    await api.request('Mobile/Probe', {})
    expect(sentRequests(ENTRY_POINT)[1].headers.Cookie).toBeUndefined()
  })

  it('does not replace the stored gateway cookie when the response says saveCookie: H', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.once(ENTRY_POINT, { status: 200, headers: { 'set-cookie': gatewayCookie, 'content-type': 'text/html' }, body: {} }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, headers: { 'set-cookie': 'NSC_written-replacement=ffffffff0956c7d;path=/', saveCookie: 'H', 'content-type': 'text/html' }, body: {} }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    const api = new AkbankFetchApi({ identity })
    await api.request('Mobile/Probe', {})
    await api.request('Mobile/Probe', {})
    await api.request('Mobile/Probe', {})
    expect(sentRequests(ENTRY_POINT)[2].headers.Cookie).toBe(gatewayCookie)
  })

  it('does not store the gateway cookie without a Content-Type in the response', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.once(ENTRY_POINT, { status: 200, headers: { 'set-cookie': gatewayCookie }, body: {} }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    const api = new AkbankFetchApi({ identity })
    await api.request('Mobile/Probe', {})
    await api.request('Mobile/Probe', {})
    expect(sentRequests(ENTRY_POINT)[1].headers.Cookie).toBeUndefined()
  })

  it('captures the gateway cookie from an error reply', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.once(ENTRY_POINT, { status: 500, headers: { 'set-cookie': gatewayCookie, 'content-type': 'text/html' }, body: {} }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    const api = new AkbankFetchApi({ identity })
    await expect(api.request('Mobile/Probe', {})).rejects.toThrow('Unexpected Akbank HTTP response')
    await api.request('Mobile/Probe', {})
    expect(sentRequests(ENTRY_POINT)[1].headers.Cookie).toBe(gatewayCookie)
  })

  it('masks the gateway cookie in the response log and in the request log', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.once(ENTRY_POINT, { status: 200, headers: { 'set-cookie': gatewayCookie, 'content-type': 'text/html' }, body: {} }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    const api = new AkbankFetchApi({ identity })
    await api.request('Mobile/Probe', {})
    await api.request('Mobile/Probe', {})
    const responseLog = debug.mock.calls
      .map(([, data]) => data as { headers?: Record<string, string> })
      .find(data => data.headers?.['set-cookie'] !== undefined)
    const requestLog = debug.mock.calls
      .map(([, data]) => data as { headers?: Record<string, string> })
      .find(data => data.headers?.Cookie !== undefined)
    expect(responseLog?.headers?.['set-cookie']).toBe(`<string[${gatewayCookie.length}]>`)
    expect(responseLog?.headers?.['content-type']).toBe('text/html')
    expect(requestLog?.headers?.Cookie).toBe(`<string[${gatewayCookie.length}]>`)
    expect(requestLog?.headers?.['Accept-Language']).toBe('TR')
  })
})
