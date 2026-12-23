import { InvalidOtpCodeError, InvalidPreferencesError, TemporaryError, UserInteractionError, ZPAPIError } from '../../../errors'
import { convertHeadersToPlainObject } from '../../../common/network/logging'
import type { FetchResponse } from '../../../common/network'
import { ui } from '../../../common/ui'

jest.mock('../fetchApi', () => {
  const actual: typeof import('../fetchApi') = jest.requireActual('../fetchApi')
  return {
    SessionRejectedError: actual.SessionRejectedError,
    isCustomerParameter: actual.isCustomerParameter,
    fetchCodeRequest: jest.fn(),
    fetchCodeValidation: jest.fn(),
    fetchMalankaProvision: jest.fn(),
    fetchPaymentCards: jest.fn(),
    fetchCardBalance: jest.fn(),
    fetchOrdersPage: jest.fn(),
    fetchChargingSessionsPage: jest.fn()
  }
})
const fetchApi: typeof import('../fetchApi') = jest.requireMock('../fetchApi')
const { fetchWallet, fetchWalletHistory, login, parsePhone, withSession }: typeof import('../api') = jest.requireActual('../api')

function response (body: unknown, status = 200): FetchResponse {
  return { ok: status < 400, status, statusText: '', url: '', headers: convertHeadersToPlainObject({}), body }
}

const preferences = { phone: '+375290000000' }

afterEach(() => {
  jest.resetAllMocks()
  jest.restoreAllMocks()
})

describe('parsePhone', () => {
  it.each([
    ['+375 (29) 000-00-00', '+375290000000'],
    ['80290000000', '+375290000000'],
    ['290000000', '+375290000000'],
    ['375290000000', '+375290000000'],
    ['+48500000000', '+48500000000'],
    ['+298200000', '+298200000']
  ])('reads %s', (value, expected) => {
    expect(parsePhone(value)).toBe(expected)
  })

  it.each(['', '29000', '+37529000'])('rejects "%s" in the settings', value => {
    expect(() => parsePhone(value)).toThrow(InvalidPreferencesError)
  })
})

// The login protocol follows the web client; see fixtures/provenance.md. Values are model sentinels.
describe('login', () => {
  let readLine: jest.SpyInstance

  beforeEach(() => {
    readLine = jest.spyOn(ui, 'readLine').mockResolvedValue(' 0123 ')
    jest.mocked(fetchApi.fetchCodeRequest).mockResolvedValue(response({ isSuccess: true, token: 'challenge', isPhoneReg: true }))
    jest.mocked(fetchApi.fetchCodeValidation).mockResolvedValue(response({ isSuccess: true, token: 'session' }))
  })

  it('exchanges the SMS code for a session token', async () => {
    await expect(login(preferences, false)).resolves.toEqual({ token: 'session' })
    expect(jest.mocked(fetchApi.fetchCodeValidation).mock.calls).toEqual([['challenge', '+375290000000', 123]])
  })

  it('does not send an SMS in the background', async () => {
    await expect(login(preferences, true)).rejects.toBeInstanceOf(UserInteractionError)
    expect(fetchApi.fetchCodeRequest).not.toHaveBeenCalled()
    expect(readLine).not.toHaveBeenCalled()
  })

  it('does not continue into the registration of an unknown phone', async () => {
    jest.mocked(fetchApi.fetchCodeRequest).mockResolvedValue(response({ isSuccess: true, token: 'challenge', isPhoneReg: false, isEmailReg: false }))
    await expect(login(preferences, false)).rejects.toBeInstanceOf(InvalidPreferencesError)
    expect(readLine).not.toHaveBeenCalled()
    expect(fetchApi.fetchCodeValidation).not.toHaveBeenCalled()
  })

  it('keeps an undelivered SMS reportable', async () => {
    jest.mocked(fetchApi.fetchCodeRequest).mockResolvedValue(response({ isSuccess: false }))
    const error: unknown = await login(preferences, false).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
  })

  it('does not spend an attempt when no code is entered', async () => {
    readLine.mockResolvedValue(null)
    await expect(login(preferences, false)).rejects.toBeInstanceOf(InvalidOtpCodeError)
    expect(fetchApi.fetchCodeValidation).not.toHaveBeenCalled()
  })

  it.each([
    ['a wrong code', { isSuccess: false }, InvalidOtpCodeError],
    ['an expired code', { isSuccess: false, isExpired: true }, InvalidOtpCodeError],
    ['exhausted attempts', { isSuccess: false, isLimitExceeded: true }, TemporaryError]
  ])('explains %s', async (_name, body, errorClass) => {
    jest.mocked(fetchApi.fetchCodeValidation).mockResolvedValue(response(body))
    const error = await login(preferences, false).catch((error: unknown) => error) as Error
    expect(error.constructor).toBe(errorClass)
  })

  it('keeps a success without a token reportable', async () => {
    jest.mocked(fetchApi.fetchCodeValidation).mockResolvedValue(response({ isSuccess: true }))
    const error: unknown = await login(preferences, false).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
  })
})

// [model] The session policy does not depend on the response contents.
describe('withSession', () => {
  const steps: string[] = []
  const persistAuth = jest.fn()

  beforeEach(() => {
    steps.length = 0
    jest.spyOn(console, 'log').mockImplementation(() => {})
    jest.spyOn(ui, 'readLine').mockResolvedValue('1234')
    persistAuth.mockImplementation(({ token }: { token: string }) => { steps.push(`save ${token}`) })
    jest.mocked(fetchApi.fetchCodeRequest).mockResolvedValue(response({ isSuccess: true, token: 'challenge', isPhoneReg: true }))
    jest.mocked(fetchApi.fetchCodeValidation).mockResolvedValue(response({ isSuccess: true, token: 'new' }))
    jest.mocked(fetchApi.fetchMalankaProvision).mockImplementation(async token => {
      steps.push(`link ${token}`)
      return response(undefined, 500)
    })
  })

  it('keeps a working token even after the phone setting has changed', async () => {
    await expect(withSession({ preferences: { phone: 'changed' }, savedAuth: { token: 'saved' }, isInBackground: true, persistAuth }, async auth => auth.token)).resolves.toBe('saved')
    expect(fetchApi.fetchCodeRequest).not.toHaveBeenCalled()
    expect(persistAuth).not.toHaveBeenCalled()
  })

  it('logs in again after a rejected token and saves the new one before using it', async () => {
    const work = async ({ token }: { token: string }): Promise<string> => {
      steps.push(`work ${token}`)
      if (token === 'saved') {
        throw new fetchApi.SessionRejectedError()
      }
      return token
    }
    await expect(withSession({ preferences, savedAuth: { token: 'saved' }, isInBackground: false, persistAuth }, work)).resolves.toBe('new')
    expect(steps).toEqual(['work saved', 'save new', 'link new', 'work new'])
  })

  it('does not log in after any other failure', async () => {
    const failure = new Error('network')
    await expect(withSession({ preferences, savedAuth: { token: 'saved' }, isInBackground: false, persistAuth }, async () => { throw failure })).rejects.toBe(failure)
    expect(fetchApi.fetchCodeRequest).not.toHaveBeenCalled()
  })
})

// Observed layouts reduced to the fields the workflow reads.
describe('wallet data', () => {
  const auth = { token: 'session' }
  const fromDate = new Date('2026-11-01T00:00:00.000Z')
  const toDate = new Date('2026-11-30T00:00:00.000Z')

  it('loads the balance of the wallet among the linked bank cards', async () => {
    const wallet = { id: 'wallet', type: 'Balance' }
    jest.mocked(fetchApi.fetchPaymentCards).mockResolvedValue([{ id: 'bank', type: 'BankBePaid' }, wallet])
    jest.mocked(fetchApi.fetchCardBalance).mockResolvedValue({ sum: 21.01 })
    await expect(fetchWallet(auth)).resolves.toEqual({ card: wallet, balance: { sum: 21.01 } })
    expect(jest.mocked(fetchApi.fetchCardBalance).mock.calls).toEqual([['session', 'wallet']])
  })

  it('loads order pages until the interval starts and drops records outside it', async () => {
    const page = (first: number, dateTime: string): unknown => ({
      data: Array.from({ length: 50 }, (_, index) => ({ id: `order-${first + index}`, processType: 'TopUp', dateTime, parameters: [] }))
    })
    jest.mocked(fetchApi.fetchOrdersPage)
      .mockResolvedValueOnce(page(0, '2026-12-05T10:00:00.0000000+00:00'))
      .mockResolvedValueOnce(page(49, '2026-11-15T10:00:00.0000000+00:00'))
      .mockResolvedValueOnce(page(99, '2026-10-15T10:00:00.0000000+00:00'))
    const { orders, chargingSessions } = await fetchWalletHistory(auth, fromDate, toDate)
    // `order-49` came twice because the pages had shifted.
    expect(orders.map(order => (order as { id: string }).id)).toEqual(Array.from({ length: 49 }, (_, index) => `order-${50 + index}`))
    expect(jest.mocked(fetchApi.fetchOrdersPage).mock.calls).toEqual([['session', 0, 50], ['session', 1, 50], ['session', 2, 50]])
    expect(chargingSessions).toEqual([])
    expect(fetchApi.fetchChargingSessionsPage).not.toHaveBeenCalled()
  })

  it('loads every page of the sessions, counted from 1, when there is a charging order', async () => {
    jest.mocked(fetchApi.fetchOrdersPage).mockResolvedValue({ data: [{ id: 'order', processType: 'GoodsEvc', dateTime: '2026-11-21T08:00:17.0000000+00:00', parameters: [] }] })
    jest.mocked(fetchApi.fetchChargingSessionsPage)
      .mockResolvedValueOnce(Array.from({ length: 100 }, () => ({})))
      .mockResolvedValueOnce([{ last: true }])
    const { chargingSessions } = await fetchWalletHistory(auth, fromDate, toDate)
    expect(chargingSessions).toHaveLength(101)
    expect(jest.mocked(fetchApi.fetchChargingSessionsPage).mock.calls).toEqual([
      // A session starts a few seconds after its order, possibly outside the interval.
      ['session', 1, 100, fromDate, new Date('2026-11-30T00:05:00.000Z')],
      ['session', 2, 100, fromDate, new Date('2026-11-30T00:05:00.000Z')]
    ])
  })

  it('does not cut orders by the device clock when the interval has no end', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(new Date('2026-11-21T08:00:00.000Z').getTime())
    const order = { id: 'order', processType: 'GoodsEvc', dateTime: '2026-11-21T08:00:17.0000000+00:00', parameters: [] }
    jest.mocked(fetchApi.fetchOrdersPage).mockResolvedValue({ data: [order] })
    jest.mocked(fetchApi.fetchChargingSessionsPage).mockResolvedValue([])
    const { orders } = await fetchWalletHistory(auth, fromDate)
    expect(orders).toEqual([order])
    expect(jest.mocked(fetchApi.fetchChargingSessionsPage).mock.calls).toEqual([['session', 1, 100, fromDate, new Date('2026-11-21T08:00:00.000Z')]])
  })

  it('removes the personal data that conversion assertions could log', async () => {
    jest.mocked(fetchApi.fetchOrdersPage).mockResolvedValue({
      data: [{
        id: 'order',
        processType: 'LinkPaymentCard',
        dateTime: '2026-11-13T08:44:13.0091343+00:00',
        accountFirstName: 'Ivan',
        accountLastName: 'Ivanov',
        paymentCardTokenId: 'card-token',
        car: null,
        parameters: [{ key: 'AccountEmail', value: 'user@example.com' }, { key: 'AccountPhoneNumber', value: '+375290000000' }, { key: 'PaymentCardBankVersion', value: 1 }]
      }]
    })
    const { orders } = await fetchWalletHistory(auth, fromDate, toDate)
    expect(orders).toEqual([{ id: 'order', processType: 'LinkPaymentCard', dateTime: '2026-11-13T08:44:13.0091343+00:00', parameters: [{ key: 'PaymentCardBankVersion', value: 1 }] }])
  })
})
