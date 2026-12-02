import fetchMock from 'fetch-mock'
import { AccountType } from '../../../types/zenmoney'
import { scrape } from '../index'
import { AuthSession, DeviceIdentity, Preferences } from '../types'

const SAFETY_NET = { status: 503, body: { MessageList: [{ Code: 'UNSTUBBED-REQUEST' }] } }
const ENTRY_POINT = 'https://akbankmobil.akbank.com.tr/EntryPointServiceNative/EntryPointService/EntryPointJson'
const HOT_LOGIN = 'Mobile/MobileDirektLogin/DirektLogin1'
const ACCOUNTS = 'Mobile/MobileAllAccounts/MobileAllAccounts3'
const STATEMENT = 'Mobile/MobileCreditCards/CreditCardExtract2'
const PENDING = 'Mobile/MobileCreditCards/CreditCardExtract1'
const identity: DeviceIdentity = { clientUid: '0011223344556677', model: 'Pixel 8' }
const preferences: Preferences = { login: '10000000146', password: '123456' }

// Local state of a registered device; not bank data.
const session: AuthSession = {
  version: 1,
  ...identity,
  deviceClientId: 'registered-device-id',
  tripleDesKey: '00112233445566778899AABBCCDDEEFF0011223344556677',
  tokenSessionId: 'stored-session-token'
}

// A reply written for an accepted DirektLogin1 from the app's model (LoginMBBResponse.kt: deviceClientID, code and
// the session token). No accepted reply has ever been observed; the bank rotates the key here, as the request's
// changeKey asks it to.
const acceptedLogin = {
  deviceClientID: 'rotated-device-id',
  code: '8899AABBCCDDEEFF00112233445566778899AABBCCDDEEFF',
  tokenSessionID: 'rotated-session-token'
}

// Replies written for these tests from the app's models (AllAccountsResponse.kt, GetExtractResponse.kt,
// app 4.72.0). No accounts reply and no statement has ever been observed; the values are invented and hold no
// customer data.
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

// Safety net: armed before every test, so a request without a stub is answered locally and never leaves the
// machine (fetch-mock 5.x replaces global.fetch until restore()).
beforeEach(() => {
  fetchMock.catch(SAFETY_NET)
  global.ZenMoney = {
    locale: 'tr',
    getData: jest.fn((key: string) => key === 'authSession' ? session : undefined),
    setData: jest.fn(),
    saveData: jest.fn(),
    readLine: jest.fn(),
    isAccountSkipped: jest.fn(() => false),
    device: { manufacturer: 'Google', model: 'Pixel 8' }
  } as unknown as typeof ZenMoney
})

afterEach(() => {
  fetchMock.restore()
  jest.restoreAllMocks()
  jest.useRealTimers()
})

describe('Akbank scrape interval', () => {
  it('passes a nullish toDate to the statements as no upper bound', async () => {
    jest.useFakeTimers({ doNotFake: ['performance'] }).setSystemTime(new Date('2026-02-13T12:00:00.000Z'))
    const provision = {
      Id: 'written-future-provision',
      Date: '15.02.2026',
      Description: 'MIGROS',
      Amount: '-35,50',
      Currency: 'TL',
      brAlFlg: 'P'
    }
    const accounts = {
      creditCardList: [{
        Id: 'written-card-id',
        cardNo: '123456******1234',
        currencyName: 'TL',
        availableLimit: '9850,00',
        TotalLimit: '10000,00',
        ExtractDebt: '150,00'
      }]
    }
    const statement = { transactionsWithinPeriod: [provision], CutOffDateArr: [] }
    const pending = { transactionsWithinPeriod: [] }
    fetchMock.once(requestTo(HOT_LOGIN), { status: 200, body: bankReply(acceptedLogin) }, { method: 'POST' })
    fetchMock.once(requestTo(ACCOUNTS), { status: 200, body: bankReply(accounts) }, { method: 'POST' })
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply(pending) }, { method: 'POST' })

    const result = await scrape({
      preferences,
      fromDate: new Date('2026-01-01T00:00:00.000Z'),
      // The application's adapter passes null (docs/plugins/compatibility.md).
      toDate: null as unknown as undefined,
      isFirstRun: false,
      isInBackground: false
    })

    expect(result.accounts).toEqual([{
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
    }])
    expect(result.transactions).toEqual([{
      hold: true,
      date: new Date(2026, 1, 15),
      movements: [{ id: 'written-future-provision', account: { id: 'akbank:card:written-card-id' }, invoice: null, sum: -35.5, fee: 0 }],
      merchant: { fullTitle: 'MIGROS', mcc: null, location: null },
      comment: null
    }])
  })
})
