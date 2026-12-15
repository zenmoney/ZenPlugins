import { Auth } from '../models'

jest.mock('../api', () => ({ login: jest.fn(), fetchProducts: jest.fn(), fetchTransactions: jest.fn() }))
jest.mock('../fetchApi', () => ({ trustBankCertificates: jest.fn() }))
jest.mock('../../../common/network', () => ({ restoreCookies: jest.fn(), saveCookies: jest.fn() }))
const api: typeof import('../api') = jest.requireMock('../api')
const network: typeof import('../../../common/network') = jest.requireMock('../../../common/network')
const { scrape }: typeof import('../index') = jest.requireActual('../index')

// Entrypoint orchestration over mocked `api`: persistence before a later failure, account skips and the requested interval.
// Products and history records are reduced to the converted fields of observed records of 2026-12-13 (see fixtures/provenance.md).
const auth: Auth = { sessionId: '1b4e28ba-2fa1-41d2-883f-0016d3cca427', userUuid: 'device-uuid', pinHash: 'a'.repeat(64), using2FA: true }
const accounts = [{ iban: 'BY22BELB3014100AB10010226000', accountName: 'Текущий счет BYN', accountCurrency: 'BYN', accountAmount: 0, cards: [] }]
const deposits = [{ iban: 'BY51BELB3404100AB10020226000', depositName: 'Зручны анл@йн', currency: 'USD', currentSum: 200 }]
const preferences = { login: 'client-login', password: 'fixture-password' }

let data: Record<string, unknown>
beforeEach(() => {
  data = {}
  Object.assign(global, {
    ZenMoney: {
      getData: (key: string) => data[key],
      setData: (key: string, value: unknown) => { data[key] = value },
      isAccountSkipped: (id: string) => id === 'BY51BELB3404100AB10020226000'
    }
  })
})
afterEach(() => { jest.resetAllMocks() })

describe('scrape', () => {
  it('persists each confirmed auth update before a later failure', async () => {
    const failure = new Error('products failed')
    jest.mocked(api.login).mockImplementation(async (_preferences, _stored, persistAuth) => {
      await persistAuth(auth)
      return { auth, accessToken: 'jwt', persistAuth, sessionRenewals: 0 }
    })
    jest.mocked(api.fetchProducts).mockRejectedValue(failure)

    await expect(scrape({ preferences, fromDate: new Date('2026-12-01T00:00:00+03:00'), isFirstRun: true, isInBackground: false })).rejects.toBe(failure)

    expect({ stored: data.auth, cookieSaves: jest.mocked(network.saveCookies).mock.calls.length }).toEqual({ stored: auth, cookieSaves: 2 })
  })

  it('keeps skipped accounts without loading their history and returns operations of the requested interval', async () => {
    jest.mocked(api.login).mockImplementation(async (_preferences, _stored, persistAuth) => ({ auth, accessToken: 'jwt', persistAuth, sessionRenewals: 0 }))
    jest.mocked(api.fetchProducts).mockResolvedValue({ accounts, deposits })
    jest.mocked(api.fetchTransactions).mockResolvedValue([
      { transDate: '2026-12-03T09:04:08.868+03:00', transAmount: -250, transCurr: 'BYN', descriptionOperation: 'Пополнение карты', serviceProvider: 'БНБ-Банк', fieldName1: 'Оплата услуги', detailsOperation1: 'Пополнение карты 375290000000', idCheck: 216386884, operType: 'A', ibankGroupId: '2300' },
      { transDate: '2026-06-13T23:59:59.000+03:00', transAmount: -50, transCurr: 'BYN', descriptionOperation: 'Списание средств', detailsOperation: 'Покупка товара / получение услуг IB SBS ERIP FIN SERVICES I-B ОПР N6732216740 50.00 BYB дата опер.13\\06\\2026, карта 9..4444', operType: 'A' }
    ])
    const fromDate = new Date('2026-12-01T00:00:00+03:00')

    const result = await scrape({ preferences, fromDate, isFirstRun: false, isInBackground: true })

    expect({
      accounts: result.accounts.map(account => account.id),
      fetched: jest.mocked(api.fetchTransactions).mock.calls.map(([, fetchParams, from, to]) => [fetchParams, from, to]),
      transactions: result.transactions
    }).toEqual({
      accounts: ['BY22BELB3014100AB10010226000', 'BY51BELB3404100AB10020226000'],
      fetched: [[{ iban: 'BY22BELB3014100AB10010226000' }, fromDate, undefined]],
      transactions: [{
        hold: null,
        date: new Date('2026-12-03T09:04:08.868+03:00'),
        movements: [{ id: '216386884', account: { id: 'BY22BELB3014100AB10010226000' }, invoice: null, sum: -250, fee: 0 }],
        merchant: { title: 'БНБ-Банк', city: null, country: null, mcc: null, location: null },
        comment: 'Пополнение карты 375290000000'
      }]
    })
  })
})
