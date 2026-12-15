import fetchMock from 'fetch-mock'
import { fetchBalances, fetchLogin, fetchOverview, fetchStatement } from '../fetchApi'

// Requests and responses observed on 2026-12-13 (see fixtures/provenance.md), reduced to the fields that the requests
// and logs must carry, mask or keep; tokens are fixture values.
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

  function sent (): { method: string, headers: Record<string, string>, body: unknown } {
    const options = fetchMock.lastOptions() as { method: string, headers: Record<string, string>, body: string }
    return { method: options.method, headers: options.headers, body: JSON.parse(options.body) }
  }

  it('logs in with the web client fields and masks the credentials and tokens in the logs', async () => {
    fetchMock.post('https://app.neobank.by/services/v2/session/login', {
      status: 200,
      body: { errorInfo: { error: '0', errorText: 'Успешно' }, refreshToken: 'fixture-refresh-token', sessionToken: 'fixture-session-token' }
    })

    const response = await fetchLogin('ivanov2026', 'fixture-password', '0123abcd-4567-89ab-cdef-0123456789ab')

    expect(response).toEqual({ errorInfo: { error: '0', errorText: 'Успешно' }, refreshToken: 'fixture-refresh-token', sessionToken: 'fixture-session-token' })
    const request = sent()
    expect(request.method).toBe('POST')
    expect(request.headers).not.toHaveProperty('session_token')
    expect(request.body).toEqual({ applicID: '1', clientKind: '5', login: 'ivanov2026', password: 'fixture-password', deviceUDID: '0123abcd-4567-89ab-cdef-0123456789ab', platform: 'Macos' })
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

    const response = await fetchLogin('ivanov2026', 'fixture-password', '0123abcd-4567-89ab-cdef-0123456789ab')

    expect(response).toEqual({ errorInfo: { error: '10004', errorText: 'Внимание! Пользователь ivanov2026 не зарегистрирован.' } })
    expect(logged('response')).toMatchObject({
      status: 400,
      body: { errorInfo: { error: '10004', errorText: 'Внимание! Пользователь <login> не зарегистрирован.' } }
    })
  })

  it('requests the overview with every product group and masks the session token and the card owner', async () => {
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

    await fetchOverview('fixture-session-token')

    expect(sent()).toMatchObject({
      method: 'POST',
      headers: { session_token: 'fixture-session-token' },
      body: { cardAccount: {}, currentAccount: {}, creditAccount: {}, depositAccount: {}, additionCardAccount: {}, corpoCardAccount: {}, returnStatus: 1, stateFilter2: {} }
    })
    expect(logged('request')).toMatchObject({ headers: { session_token: '<string[21]>' } })
    expect(logged('response')).toMatchObject({
      body: {
        overviewResponse: {
          cardAccount: [{ internalAccountId: '4002222222222', ibanNum: 'BY50AEBK3014R030022222222222', cards: [{ cardNumberMasked: '4*** **** **** 1234', owner: '<string[11]>' }] }]
        }
      }
    })
  })

  it('requests balances with the web client\'s product types of card and current accounts', async () => {
    const balances = {
      errorInfo: { error: '0', errorText: 'Успешно' },
      balances: [
        { amount: 0, available: 0, internalAccountId: '4002222222222' },
        { amount: 0, available: 0, internalAccountId: '200033333333' }
      ]
    }
    fetchMock.post('https://app.neobank.by/services/v2/products/getAccountsBalances', { status: 200, body: balances })

    expect(await fetchBalances('fixture-session-token', [{ internalAccountId: '4002222222222', kind: 'card' }, { internalAccountId: '200033333333', kind: 'current' }])).toEqual(balances)
    expect(sent()).toMatchObject({
      headers: { session_token: 'fixture-session-token' },
      body: { accounts: [{ internalAccountId: '4002222222222', productType: 3 }, { internalAccountId: '200033333333', productType: 1 }] }
    })
  })

  // Statement operations name the customer and carry the full card number; this opening operation has both.
  it('requests a card account statement by the account and masks the customer name and the card number', async () => {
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

    const response = await fetchStatement('fixture-session-token', { kind: 'card', internalAccountId: '3021111111111', currencyCode: '840', accountType: '1' }, new Date(1698354000000), new Date(1797195599999))

    expect(response).toEqual(statement)
    expect(sent()).toMatchObject({
      headers: { session_token: 'fixture-session-token' },
      body: { internalAccountId: '3021111111111', reportData: { from: 1698354000000, till: 1797195599999 } }
    })
    expect(logged('response')).toMatchObject({
      body: {
        accountNumber: '3021111111111',
        operations: [{ ...operation, clientName: '<string[20]>', cardPAN: '<string[16]>' }]
      }
    })
  })

  it('requests a current account statement with the account currency and type', async () => {
    fetchMock.post('https://app.neobank.by/services/v2/products/getCurrentAccountStatement', {
      status: 200,
      body: { errorInfo: { error: '0', errorText: 'Успешно' }, accountType: '5', concreteType: '5', accountNumber: '200033333333' }
    })

    await fetchStatement('fixture-session-token', { kind: 'current', internalAccountId: '200033333333', currencyCode: '933', accountType: '5' }, new Date(1781557200000), new Date(1797195599999))

    expect(sent()).toMatchObject({
      headers: { session_token: 'fixture-session-token' },
      body: { currencyCode: '933', internalAccountId: '200033333333', accountType: '5', reportData: { from: 1781557200000, till: 1797195599999 } }
    })
  })
})
