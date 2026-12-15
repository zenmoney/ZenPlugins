import fetchMock from 'fetch-mock'
import { fetchSsoApi, fetchUpApi, openRedirect, registerCustomerNames } from '../fetchApi'

afterEach(() => {
  fetchMock.restore()
  jest.restoreAllMocks()
})

function debugLogs (): string {
  return jest.mocked(console.debug).mock.calls.map(args => JSON.stringify(args)).join('\n')
}

describe('UP Online transport', () => {
  // Header set of the web client's axios interceptors (bundle 2fe157cbc449e7632531): Session-ID, Bearer token, device time.
  // The record is reduced from an observed account posting (2026-12-13, anonymized) that repeats the holder's full name.
  it('sends the web client headers and masks session data and customer names in logs', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    registerCustomerNames(['ИВАНОВ ИВАН ИВАНОВИЧ', 'ИВАНОВ И.И.'])
    fetchMock.post('https://up.by/api/history/operations-history', {
      headers: { 'Set-Cookie': 'APP_SESSIONID=session-cookie-value; Path=/; Secure; HttpOnly' },
      body: {
        history: [{
          transAmount: 1000,
          detailsOperation: 'СО СЧ. 792078-020 НА СЧ. 100AB1-001ПЛ.ЕРИП ОТ 16.02.2026 6422480319 ПОПОЛН.ТЕК.(РАСЧ.) БАНК.СЧ. БЕЗ НДС ИВАНОВ ИВАН ИВАНОВИЧ',
          serviceProvider: 'зачис.в деп.100AB1002 сог.дог от 02.12.26 Зручны анл@йн ИВАНОВ ИВАН ИВАНОВИЧ',
          detailsOperation1: 'Пополнение карты 375290000000',
          personalAccount: '375290000000'
        }],
        pagination: [{ pageOffset: 0, pageSize: 100, totalObject: 1 }]
      }
    })

    const response = await fetchUpApi('/history/operations-history', { method: 'POST', body: { filters: {} }, sessionId: 'session-id-value', accessToken: 'jwt-value' })

    const headers = fetchMock.lastOptions()?.headers as Record<string, string>
    const logs = debugLogs()
    expect({
      status: response.status,
      sessionId: headers['Session-ID'],
      authorization: headers.Authorization,
      localTime: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(headers['Local-Time']),
      leaked: ['session-id-value', 'jwt-value', 'session-cookie-value', 'ИВАНОВ', '375290000000'].filter(value => logs.includes(value)),
      visible: ['ПОПОЛН.ТЕК.(РАСЧ.) БАНК.СЧ. БЕЗ НДС <name>', 'Зручны анл@йн <name>'].filter(value => logs.includes(value))
    }).toEqual({
      status: 200,
      sessionId: 'session-id-value',
      authorization: 'Bearer jwt-value',
      localTime: true,
      leaked: [],
      visible: ['ПОПОЛН.ТЕК.(РАСЧ.) БАНК.СЧ. БЕЗ НДС <name>', 'Зручны анл@йн <name>']
    })
  })

  // Response of the password login observed on 2026-12-13, with model values for the device identifier and phone.
  it('masks credentials and the device identifier of an SSO login in logs', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.post('https://sso.up.by/sso/auth/login', {
      body: { userUuid: 'device-uuid-value', phone: '+37529***0000', using2FA: true, newUser: false, userDocRenewStatus: 0, userDocRenewDateTo: null, valid: true }
    })

    const response = await fetchSsoApi('/auth/login', 'POST', { valueType: 'PASSWORD', value: 'password-value', userName: 'login-value' })

    const logs = debugLogs()
    expect({
      body: response.body,
      leaked: ['password-value', 'login-value', 'device-uuid-value', '+37529***0000'].filter(value => logs.includes(value)),
      visible: ['PASSWORD', 'using2FA'].filter(value => logs.includes(value))
    }).toEqual({
      body: { userUuid: 'device-uuid-value', phone: '+37529***0000', using2FA: true, newUser: false, userDocRenewStatus: 0, userDocRenewDateTo: null, valid: true },
      leaked: [],
      visible: ['PASSWORD', 'using2FA']
    })
  })

  // The callback of 2026-12-13 answered 302 to the web client with the token in the query and set APP_SESSIONID.
  it('returns the redirect of the OAuth callback and masks the code, token and cookie in logs', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.get('begin:https://up.by/api/access/oauth2/callback', {
      status: 302,
      headers: { Location: 'https://up.by/home?token=jwt-value', 'Set-Cookie': 'APP_SESSIONID=session-cookie-value; Path=/; Secure; HttpOnly' }
    })

    const redirect = await openRedirect('https://up.by/api/access/oauth2/callback?code=code-value&state=Ab1Cd2&cfids=')

    const logs = debugLogs()
    expect({
      redirect,
      leaked: ['code-value', 'jwt-value', 'session-cookie-value'].filter(value => logs.includes(value)),
      visible: logs.includes('state=Ab1Cd2')
    }).toEqual({
      redirect: { status: 302, location: 'https://up.by/home?token=jwt-value' },
      leaked: [],
      visible: true
    })
  })
})
