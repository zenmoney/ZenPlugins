import fetchMock from 'fetch-mock'
import { ZPAPIError } from '../../../errors'
import { fetchBalance, fetchChargingSessionsPage, fetchLogin, SessionRejectedError } from '../fetchApi'

function loggedEntries (spy: jest.SpyInstance): Record<string, unknown> {
  return Object.fromEntries(spy.mock.calls.map(([kind, entry]) => [kind, entry]))
}

// Request and response layout of the web client; values are model sentinels.
describe('Malanka transport', () => {
  afterEach(() => {
    fetchMock.restore()
    jest.restoreAllMocks()
  })

  it('masks the credentials and the token in login logs but keeps the user id', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.post('https://apigateway.malankabn.by/auth/login', { token: 'secret-jwt', userId: 'user-1' })

    const response = await fetchLogin('user@example.com', 'fixture-password')

    expect(response.body).toEqual({ token: 'secret-jwt', userId: 'user-1' })
    expect(JSON.parse(fetchMock.lastOptions()?.body as string)).toEqual({ username: 'user@example.com', password: 'fixture-password', entryPoint: 'WEB_APP' })
    const { request, response: responseLog } = loggedEntries(debug) as { request: { body: unknown }, response: { body: unknown } }
    expect(request.body).toEqual({ username: '<string[16]>', password: '<string[16]>', entryPoint: 'WEB_APP' })
    expect(responseLog.body).toEqual({ token: '<string[10]>', userId: 'user-1' })
  })

  it('masks the bearer token and keeps the balance in logs', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.get('https://apigateway.malankabn.by/payment/balance/', { balance: 1250 })

    await expect(fetchBalance('secret-jwt')).resolves.toEqual({ balance: 1250 })

    const headers = fetchMock.lastOptions()?.headers as Record<string, string>
    expect(headers.Authorization).toBe('Bearer secret-jwt')
    const { request, response } = loggedEntries(debug) as { request: { headers: Record<string, string> }, response: { body: unknown } }
    expect(request.headers.Authorization).toBe('<string[17]>')
    expect(response.body).toEqual({ balance: 1250 })
  })

  // Without `page` and `size` the server silently returns only the latest 100 sessions.
  it('requests charging sessions by page', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.get('*', [])
    await expect(fetchChargingSessionsPage('jwt', 1, 100, new Date('2024-01-01T00:00:00.000Z'), new Date('2026-12-23T08:58:50.467Z'))).resolves.toEqual([])
    expect(fetchMock.lastUrl()).toBe('https://apigateway.malankabn.by/central-system/api/v1/device-session-histories/all?timeFrom=2024-01-01T00%3A00%3A00.000Z&timeTo=2026-12-23T08%3A58%3A50.467Z&page=1&size=100')
  })

  // The server answers an invalid token with an empty body.
  it('reports HTTP 401 as a rejected session', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.get('https://apigateway.malankabn.by/payment/balance/', { status: 401, body: '' })
    await expect(fetchBalance('expired-jwt')).rejects.toBeInstanceOf(SessionRejectedError)
  })

  // [model] The status decides before the body is parsed.
  it('recognizes a rejected session behind a body that is not JSON', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.get('https://apigateway.malankabn.by/payment/balance/', { status: 401, body: 'not json' })
    await expect(fetchBalance('expired-jwt')).rejects.toBeInstanceOf(SessionRejectedError)
  })

  it('keeps other HTTP failures reportable', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.get('https://apigateway.malankabn.by/payment/balance/', { status: 503, body: { error: 'Service Unavailable' } })
    const error = await fetchBalance('jwt').catch((error: Error) => error) as Error
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect(error.message).toContain('Malanka /payment/balance/ failed')
  })
})
