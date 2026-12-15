import fetchMock from 'fetch-mock'
import { callLogin, callSessionService } from '../fetchApi'

// Responses observed on 2026-12-13 (see fixtures/provenance.md), reduced to the fields that the logs must mask or keep;
// tokens are fixture values.
describe('Neobank transport', () => {
  let debug: jest.SpyInstance

  beforeEach(() => {
    debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  })

  afterEach(() => {
    fetchMock.restore()
    jest.restoreAllMocks()
  })

  function logged (kind: 'request' | 'response'): unknown {
    const call = debug.mock.calls.find(([label]) => label === kind)
    return call?.[1]
  }

  it('logs in with the web client fields and masks the credentials and tokens in the logs', async () => {
    fetchMock.post('https://app.neobank.by/services/v2/session/login', {
      status: 200,
      body: { errorInfo: { error: '0', errorText: 'Успешно' }, refreshToken: 'fixture-refresh-token', sessionToken: 'fixture-session-token' }
    })

    const response = await callLogin('ivanov2026', 'fixture-password', '0123abcd-4567-89ab-cdef-0123456789ab')

    expect(response).toEqual({ errorInfo: { error: '0', errorText: 'Успешно' }, refreshToken: 'fixture-refresh-token', sessionToken: 'fixture-session-token' })
    const options = fetchMock.lastOptions() as { method: string, headers: Record<string, string>, body: string }
    expect(options.method).toBe('POST')
    expect(options.headers).not.toHaveProperty('session_token')
    expect(JSON.parse(options.body)).toEqual({ applicID: '1', clientKind: '5', login: 'ivanov2026', password: 'fixture-password', deviceUDID: '0123abcd-4567-89ab-cdef-0123456789ab', platform: 'Macos' })
    expect(logged('request')).toMatchObject({
      url: 'https://app.neobank.by/services/v2/session/login',
      body: { applicID: '1', clientKind: '5', login: '<string[10]>', password: '<string[16]>', deviceUDID: '0123abcd-4567-89ab-cdef-0123456789ab', platform: 'Macos' }
    })
    expect(logged('response')).toMatchObject({
      status: 200,
      body: { errorInfo: { error: '0', errorText: 'Успешно' }, refreshToken: '<string[21]>', sessionToken: '<string[21]>' }
    })
  })

  // The bank answered an unregistered login with HTTP 400 and the login in the message.
  it('returns a rejected login and masks the login in its message', async () => {
    fetchMock.post('https://app.neobank.by/services/v2/session/login', {
      status: 400,
      body: { errorInfo: { error: '10004', errorText: 'Внимание! Пользователь ivanov2026 не зарегистрирован.' } }
    })

    const response = await callLogin('ivanov2026', 'fixture-password', '0123abcd-4567-89ab-cdef-0123456789ab')

    expect(response).toEqual({ errorInfo: { error: '10004', errorText: 'Внимание! Пользователь ivanov2026 не зарегистрирован.' } })
    expect(logged('response')).toMatchObject({
      status: 400,
      body: { errorInfo: { error: '10004', errorText: 'Внимание! Пользователь <login> не зарегистрирован.' } }
    })
  })

  // Statement operations name the customer and carry the full card number; this opening operation has both.
  it('sends the session token and masks it, the customer name and the card number in the logs', async () => {
    const operation = {
      operationName: 'On-line открытие текущего с БПК',
      transactionDate: 1698396423000,
      operationDate: 1698396423000,
      transactionAmount: 0,
      transactionCurrency: '840',
      operationAmount: 0,
      operationCurrency: '840',
      operationSign: '1',
      actionGroup: 1,
      clientName: 'ИВАНОВ ИВАН ИВАНОВИЧ',
      operationClosingBalance: 0,
      cardPAN: '4374890000005678',
      operationCode: 1
    }
    const statement = { errorInfo: { error: '0', errorText: 'Успешно' }, accountType: '400028 - Дебетовые БПК, USD  SV', operations: [operation], accountNumber: '3021111111111', accountCurrency: 'USD' }
    fetchMock.post('https://app.neobank.by/services/v2/products/getCardAccountStatement', { status: 200, body: statement })

    const body = { internalAccountId: '3021111111111', reportData: { from: 1698354000000, till: 1797195599999 } }
    const response = await callSessionService('fixture-session-token', 'products/getCardAccountStatement', body)

    expect(response).toEqual(statement)
    const options = fetchMock.lastOptions() as { headers: Record<string, string>, body: string }
    expect(options.headers.session_token).toBe('fixture-session-token')
    expect(JSON.parse(options.body)).toEqual(body)
    expect(logged('request')).toMatchObject({ headers: { session_token: '<string[21]>' }, body })
    expect(logged('response')).toMatchObject({
      body: {
        accountNumber: '3021111111111',
        operations: [{ ...operation, clientName: '<string[20]>', cardPAN: '<string[16]>' }]
      }
    })
  })

  it('masks the card owner in the product overview', async () => {
    fetchMock.post('https://app.neobank.by/services/v2/products/getUserAccountsOverview', {
      status: 200,
      body: {
        errorInfo: { error: '0', errorText: 'Успешно' },
        overviewResponse: {
          status: { totalStatus: 0 },
          cardAccount: [{ internalAccountId: '4002222222222', ibanNum: 'BY50AEBK3014R030022222222222', cards: [{ cardNumberMasked: '4*** **** **** 1234', owner: 'IVAN IVANOU' }] }]
        }
      }
    })

    await callSessionService('fixture-session-token', 'products/getUserAccountsOverview', {})

    expect(logged('response')).toMatchObject({
      body: {
        overviewResponse: {
          cardAccount: [{ internalAccountId: '4002222222222', ibanNum: 'BY50AEBK3014R030022222222222', cards: [{ cardNumberMasked: '4*** **** **** 1234', owner: '<string[11]>' }] }]
        }
      }
    })
  })
})
