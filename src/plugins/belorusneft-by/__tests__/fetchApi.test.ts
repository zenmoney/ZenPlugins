import fetchMock from 'fetch-mock'
import { ZPAPIError } from '../../../errors'
import { fetchCardBalance, fetchChargingSessionsPage, fetchCodeRequest, fetchCodeValidation, fetchMalankaProvision, fetchOrdersPage, SessionRejectedError } from '../fetchApi'

interface LogEntry { headers: Record<string, string>, body: unknown }

// Request and response layout of the web client; values are model sentinels.
describe('Belorusneft transport', () => {
  let debug: jest.SpyInstance

  function logged (kind: 'request' | 'response'): LogEntry {
    return debug.mock.calls.find(([name]) => name === kind)?.[1] as LogEntry
  }

  function sentHeaders (): Record<string, string> {
    return fetchMock.lastOptions()?.headers as Record<string, string>
  }

  beforeEach(() => { debug = jest.spyOn(console, 'debug').mockImplementation(() => {}) })
  afterEach(() => {
    fetchMock.restore()
    jest.restoreAllMocks()
  })

  it('requests an SMS code without logging the phone and the attempt token', async () => {
    fetchMock.post('https://sapcrm.beloil.by/ma/loy/code_verif/initialization', { isSuccess: true, token: 'secret-challenge', isPhoneReg: true })
    const response = await fetchCodeRequest('+375290000000')
    expect(response.body).toEqual({ isSuccess: true, token: 'secret-challenge', isPhoneReg: true })
    expect(sentHeaders()).toMatchObject({ Source: 'MA', Platform: 'iOS' })
    expect(JSON.parse(fetchMock.lastOptions()?.body as string)).toEqual({ phone: '+375290000000' })
    expect(logged('request').body).toEqual({ phone: '<string[13]>' })
    expect(logged('response').body).toEqual({ isSuccess: true, token: '<string[16]>', isPhoneReg: true })
  })

  it('validates the SMS code without logging it or either token', async () => {
    fetchMock.post('https://sapcrm.beloil.by/ma/loy/code_verif/validate', { isSuccess: true, token: 'secret-session' })
    await fetchCodeValidation('secret-challenge', '+375290000000', 1234)
    expect(sentHeaders()).toMatchObject({ Source: 'MA', 'WWW-Authenticate': 'secret-challenge' })
    expect(JSON.parse(fetchMock.lastOptions()?.body as string)).toEqual({ phone: '+375290000000', phoneCode: 1234 })
    expect(logged('request').headers['WWW-Authenticate']).toBe('<string[16]>')
    expect(logged('request').body).toEqual({ phone: '<string[13]>', phoneCode: '<number>' })
    expect(logged('response').body).toEqual({ isSuccess: true, token: '<string[14]>' })
  })

  it('links the user to the charging service and accepts an empty answer', async () => {
    fetchMock.post('https://apigateway.malankabn.by/auth/api/v1/auth/sap/provision', { status: 200, body: '' })
    await expect(fetchMalankaProvision('secret-session')).resolves.toMatchObject({ ok: true })
    expect(sentHeaders()['WWW-Authenticate']).toBe('secret-session')
    expect(logged('request').headers['WWW-Authenticate']).toBe('<string[14]>')
  })

  it('hides the personal data of the orders and keeps the operations in logs', async () => {
    const order = {
      id: 'order',
      processType: 'LinkPaymentCard',
      accountFirstName: 'Ivan',
      accountLastName: 'Ivanov',
      paymentCardCodeMasked: '400000****0001',
      paymentCardTokenId: 'card-token',
      parameters: [{ key: 'AccountEmail', value: 'user@example.com' }, { key: 'AccountPhoneNumber', value: '+375290000000' }, { key: 'BankOrderCode', value: 'bank-order' }]
    }
    fetchMock.get('https://bc.beloil.by/belorusneftpay/payment/api/v5/Order?pageSize=50&pageIndex=0', { data: [order], count: 1 })
    await expect(fetchOrdersPage('secret-session', 0, 50)).resolves.toEqual({ data: [order], count: 1 })
    expect(logged('request').headers['WWW-Authenticate']).toBe('<string[14]>')
    expect(logged('response').body).toEqual({
      data: [{
        ...order,
        accountFirstName: '<string[4]>',
        accountLastName: '<string[6]>',
        paymentCardTokenId: '<string[10]>',
        parameters: [{ key: 'AccountEmail', value: '<hidden>' }, { key: 'AccountPhoneNumber', value: '<hidden>' }, { key: 'BankOrderCode', value: 'bank-order' }]
      }],
      count: 1
    })
  })

  it('requests charging sessions by page', async () => {
    fetchMock.get('*', [])
    await expect(fetchChargingSessionsPage('session', 1, 100, new Date('2026-10-01T00:00:00.000Z'), new Date('2026-12-23T11:23:00.841Z'))).resolves.toEqual([])
    expect(fetchMock.lastUrl()).toBe('https://apigateway.malankabn.by/central-system/api/v1/device-session-histories/all?timeFrom=2026-10-01T00%3A00%3A00.000Z&timeTo=2026-12-23T11%3A23%3A00.841Z&page=1&size=100')
  })

  it('reports HTTP 401 as a rejected session and other failures as ordinary errors', async () => {
    const url = 'https://bc.beloil.by/belorusneftpay/payment/api/v5/PaymentCard/wallet/balance'
    fetchMock.getOnce(url, { status: 401, body: '' })
    await expect(fetchCardBalance('session', 'wallet')).rejects.toBeInstanceOf(SessionRejectedError)
    fetchMock.getOnce(url, { status: 503, body: '' }, { overwriteRoutes: true })
    const error = await fetchCardBalance('session', 'wallet').catch((error: unknown) => error) as Error
    expect(error).not.toBeInstanceOf(SessionRejectedError)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect(error.message).toContain(`Belorusneft ${url} failed`)
  })

  // [model] The status decides before the body is parsed.
  it('recognizes a rejected session behind a body that is not JSON', async () => {
    fetchMock.get('*', { status: 401, body: 'not json' })
    await expect(fetchCardBalance('session', 'wallet')).rejects.toBeInstanceOf(SessionRejectedError)
  })
})
