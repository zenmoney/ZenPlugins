import fetchMock from 'fetch-mock'
import { AccountType } from '../../../types/zenmoney'
import { AkbankApi } from '../api'
import { convertAccounts } from '../converters'
import { AuthSession, DeviceIdentity } from '../types'

const SAFETY_NET = { status: 503, body: { MessageList: [{ Code: 'UNSTUBBED-REQUEST' }] } }
const ENTRY_POINT = 'https://akbankmobil.akbank.com.tr/EntryPointServiceNative/EntryPointService/EntryPointJson'
// The accounts request of the plugin and of the app's account list (AllAccountsRequest.kt, ie0/a.java; app 4.72.0).
const ACCOUNTS = 'Mobile/MobileAllAccounts/MobileAllAccounts3'
const identity: DeviceIdentity = { clientUid: '0011223344556677', model: 'Pixel 8' }

// Local state of a registered device; not bank data.
const session: AuthSession = {
  version: 1,
  ...identity,
  deviceClientId: 'registered-device-id',
  tripleDesKey: '00112233445566778899AABBCCDDEEFF0011223344556677',
  tokenSessionId: 'stored-session-token'
}

// Rows written for these tests from the app's response models (PrepaidCardRecordModel.kt, CreditCardModel.kt,
// FlexibleAccountModel.kt; the account list of the app shows each product: ke0/h.java, ke0/i.java). No accounts
// reply has ever been observed; the values are invented and hold no customer data.
// The plugin reads the result from EntryPointJsonResult as a JSON string (parseResponse in fetchApi.ts).
function bankReply (result: Record<string, unknown>): Record<string, string> {
  return { EntryPointJsonResult: JSON.stringify(result) }
}

function requestTo (path: string): (url: string, options?: { body?: unknown }) => boolean {
  return (url, options) => {
    if (url !== ENTRY_POINT || options?.body === undefined) return false
    return (JSON.parse(String(options.body)) as { NextTransactionUrl: string }).NextTransactionUrl === path
  }
}

function sentPaths (): string[] {
  const { matched } = fetchMock.calls() as unknown as { matched: Array<[string, { body?: unknown } | undefined]> }
  return matched
    .filter(([url]) => url === ENTRY_POINT)
    .map(([, options]) => {
      if (options?.body === undefined) throw new Error('Expected a body in a request to the entry point')
      return (JSON.parse(String(options.body)) as { NextTransactionUrl: string }).NextTransactionUrl
    })
}

// Safety net: armed before every test, so a request without a stub is answered locally and never leaves the
// machine (fetch-mock 5.x replaces global.fetch until restore()).
beforeEach(() => {
  fetchMock.catch(SAFETY_NET)
  global.ZenMoney = { locale: 'tr', device: { manufacturer: 'Google', model: 'Pixel 8' } } as unknown as typeof ZenMoney
})

afterEach(() => {
  fetchMock.restore()
  jest.restoreAllMocks()
})

describe('Akbank account graph', () => {
  it('converts a prepaid card into a card account with its balance and no history', () => {
    expect(convertAccounts({
      prepaidCardList: [{
        Id: 'written-prepaid-id',
        kartNo: '5200********1111',
        kartTipiDesc: 'Prepaid Kart',
        bakiye: '250,00 TL'
      }]
    })).toEqual([{
      account: {
        id: 'akbank:prepaid:written-prepaid-id',
        type: AccountType.ccard,
        title: 'Prepaid Kart',
        instrument: 'TRY',
        syncIds: ['5200********1111'],
        balance: 250,
        creditLimit: 0
      },
      fetchParams: { type: 'prepaid', cardId: 'written-prepaid-id' }
    }])
  })

  it('logs the Istanbulkart cards it does not synchronize', () => {
    const info = jest.spyOn(console, 'info').mockImplementation(() => {})

    expect(convertAccounts({
      istanbulKartLists: [{ Id: 'written-istanbul-id', cardNo: '5400********2222', cardTurAciklama: 'İstanbulkart', currencyName: 'TL', availableLimit: '90,00 TL' }]
    })).toEqual([])
    expect(info.mock.calls).toEqual([
      ['Akbank returned Istanbulkart cards that are not synchronized', { count: 1 }]
    ])
  })

  it('logs the flexible saving accounts it does not synchronize', () => {
    const info = jest.spyOn(console, 'info').mockImplementation(() => {})

    expect(convertAccounts({
      flexibleAccountList: [{ Id: 'written-flexible-id', SavingType: 'Fund', Amount: '3.000,00 TL' }]
    })).toEqual([])
    expect(info.mock.calls).toEqual([
      ['Akbank returned flexible saving accounts that are not synchronized', { count: 1 }]
    ])
  })

  // A card of the accounts reply, written from the app's models (AllAccountsResponse.kt, CreditCardModel.java); no
  // accounts reply has ever been observed, and whether the YP debt fields are populated as here is unknown.
  it('writes the debt of a card in another currency to the log and keeps the account in its own currency', () => {
    const info = jest.spyOn(console, 'info').mockImplementation(() => {})

    expect(convertAccounts({
      creditCardList: [{
        Id: 'written-card-id',
        cardNo: '123456******1234',
        currencyName: 'TL',
        availableLimit: '9850,00',
        TotalLimit: '10000,00',
        ExtractDebt: '150,00',
        ExtractDebtYp: '100,00',
        ExtractDebtYpCurrency: 'USD'
      }]
    })).toEqual([{
      account: {
        id: 'akbank:card:written-card-id',
        type: AccountType.ccard,
        title: 'Akbank Kredi Kartı',
        instrument: 'TRY',
        syncIds: ['123456******1234'],
        balance: -150,
        available: 9850,
        creditLimit: 10000,
        totalAmountDue: 150,
        gracePeriodEndDate: null
      },
      fetchParams: { type: 'creditCard', cardId: 'written-card-id', isAdditionalCard: false }
    }])
    expect(info.mock.calls).toEqual([
      ['Akbank credit card has debt in another currency that its balance does not include', {
        debts: [{ amount: '100,00', currency: 'USD' }]
      }]
    ])
  })

  it('requests no history for a prepaid card', async () => {
    const api = new AkbankApi({ identity, session })

    const operations = await api.fetchTransactions(
      { type: 'prepaid', cardId: 'written-prepaid-id' },
      new Date('2026-01-01T00:00:00.000Z'),
      new Date('2026-03-31T00:00:00.000Z')
    )

    expect(operations).toEqual([])
    expect(sentPaths()).toEqual([])
  })

  it('masks the prepaid card number in the accounts reply and keeps the balance visible', async () => {
    fetchMock.once(requestTo(ACCOUNTS), {
      status: 200,
      body: bankReply({
        prepaidCardList: [{ Id: 'written-prepaid-id', kartNo: '5200********1111', kartTipiDesc: 'Prepaid Kart', bakiye: '250,00 TL' }]
      })
    }, { method: 'POST' })
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})

    await new AkbankApi({ identity, session }).fetchAccounts()

    const entries = debug.mock.calls
      .filter(([label, data]) => label === 'response' && (data as { url?: string } | undefined)?.url === ENTRY_POINT)
      .map(([, data]) => (data as { body: { prepaidCardList: Array<Record<string, unknown>> } }).body)
    expect(entries).toHaveLength(1)
    expect(entries[0].prepaidCardList).toEqual([{
      Id: 'written-prepaid-id',
      kartNo: '<string[16]>',
      kartTipiDesc: 'Prepaid Kart',
      bakiye: '250,00 TL'
    }])
  })
})
