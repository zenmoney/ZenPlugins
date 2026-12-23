import fetchMock from 'fetch-mock'
import { ZPAPIError } from '../../../errors'
import { fetchChargingSessionsPage, fetchPaymentMethods, fetchToken, fetchUserInfo, GrantRejectedError, SessionRejectedError } from '../fetchApi'

function loggedEntries (spy: jest.SpyInstance): Record<string, unknown> {
  return Object.fromEntries(spy.mock.calls.map(([kind, entry]) => [kind, entry]))
}

const TOKEN_URL = 'https://batteryfly.app/auth/realms/batteryfly/protocol/openid-connect/token'

// Keycloak token and user info layouts; values are model sentinels.
describe('BatteryFly transport', () => {
  afterEach(() => {
    fetchMock.restore()
    jest.restoreAllMocks()
  })

  it('posts a form-encoded refresh and masks both tokens in logs', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.post(TOKEN_URL, { access_token: 'secret-access', refresh_token: 'secret-refresh', expires_in: 300, token_type: 'Bearer' })

    await expect(fetchToken({ grant_type: 'refresh_token', client_id: 'api-dev', refresh_token: 'old-refresh' })).resolves.toEqual({
      access_token: 'secret-access', refresh_token: 'secret-refresh', expires_in: 300, token_type: 'Bearer'
    })

    expect(fetchMock.lastOptions()?.body).toBe('grant_type=refresh_token&client_id=api-dev&refresh_token=old-refresh')
    const { request, response } = loggedEntries(debug) as { request: { body: unknown }, response: { body: unknown } }
    expect(request.body).toEqual({ grant_type: 'refresh_token', client_id: 'api-dev', refresh_token: '<string[11]>' })
    expect(response.body).toEqual({ access_token: '<string[13]>', refresh_token: '<string[14]>', expires_in: 300, token_type: 'Bearer' })
  })

  it('reports invalid_grant as a rejected grant', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.post(TOKEN_URL, { status: 400, body: { error: 'invalid_grant', error_description: 'Token is not active' } })
    await expect(fetchToken({ grant_type: 'refresh_token', client_id: 'api-dev', refresh_token: 'old-refresh' })).rejects.toBeInstanceOf(GrantRejectedError)
  })

  it('keeps other token errors reportable', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.post(TOKEN_URL, { status: 400, body: { error: 'invalid_client', error_description: 'Invalid client credentials' } })
    const error = await fetchToken({ grant_type: 'refresh_token', client_id: 'api-dev', refresh_token: 'old-refresh' }).catch((error: Error) => error) as Error
    expect(error).not.toBeInstanceOf(GrantRejectedError)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect(error.message).toContain('invalid_client')
  })

  it('masks the profile in user info logs and keeps the subject', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.get('https://batteryfly.app/auth/realms/batteryfly/protocol/openid-connect/userinfo', {
      sub: 'user-1', name: 'Иван Петров', given_name: 'Иван', family_name: 'Петров', email: 'user@example.com', email_verified: true
    })

    await fetchUserInfo('secret-access')

    const { request, response } = loggedEntries(debug) as { request: { headers: Record<string, string> }, response: { body: unknown } }
    expect(request.headers.Authorization).toBe('<string[20]>')
    expect(response.body).toEqual({ sub: 'user-1', name: '<string[11]>', given_name: '<string[4]>', family_name: '<string[6]>', email: '<string[16]>', email_verified: true })
  })

  it('keeps balances in account logs and masks the business owner', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.get('https://batteryfly.app/api/payment/payment-methods', {
      accountList: [{ id: '81234', type: 'business', amount: 999, owner: 'ООО Пример' }, { id: '80456', type: 'personal', amount: 42.5, kwAmount: '73.25' }]
    })

    await fetchPaymentMethods('secret-access')

    const { request, response } = loggedEntries(debug) as { request: { headers: Record<string, string> }, response: { body: unknown } }
    expect(request.headers.Authorization).toBe('<string[20]>')
    expect(response.body).toEqual({
      accountList: [{ id: '81234', type: 'business', amount: 999, owner: '<string[10]>' }, { id: '80456', type: 'personal', amount: 42.5, kwAmount: '73.25' }]
    })
  })

  it('masks the vehicle number in session logs and keeps the session', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.get('*', { content: [{ id: 520001, finalPrice: 40.85, electricVehicleRegNumber: 'model-plate' }], totalElements: 1 })

    await fetchChargingSessionsPage('secret-access', new Date('2026-06-25T00:00:00.000Z'), new Date('2026-07-24T23:59:59.999Z'), 0)

    expect(fetchMock.lastUrl()).toBe('https://batteryfly.app/api/transaction/by-user?sort=id%2Cdesc&page=0&size=100&from=2026-06-25T00%3A00%3A00.000Z&to=2026-07-24T23%3A59%3A59.999Z')
    const { response } = loggedEntries(debug) as { response: { body: unknown } }
    expect(response.body).toEqual({ content: [{ id: 520001, finalPrice: 40.85, electricVehicleRegNumber: '<string[11]>' }], totalElements: 1 })
  })

  it('reports HTTP 401 as a rejected session', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.get('https://batteryfly.app/api/payment/payment-methods', { status: 401, body: '' })
    await expect(fetchPaymentMethods('expired')).rejects.toBeInstanceOf(SessionRejectedError)
  })
})
