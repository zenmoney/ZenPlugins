import fetchMock from 'fetch-mock'
import { ZPAPIError } from '../../../errors'
import { Account, AccountType } from '../../../types/zenmoney'
import { AkbankApi } from '../api'
import { convertTransaction } from '../converters'
import { AuthSession, CreditCardFetchParams, DeviceIdentity } from '../types'

const SAFETY_NET = { status: 503, body: { MessageList: [{ Code: 'UNSTUBBED-REQUEST' }] } }
const ENTRY_POINT = 'https://akbankmobil.akbank.com.tr/EntryPointServiceNative/EntryPointService/EntryPointJson'
// The statement of a card and its pending provisions (GetExtract.kt, yq2/a.java; CardDetailRequest.kt, zu0/b.java;
// app 4.72.0).
const STATEMENT = 'Mobile/MobileCreditCards/CreditCardExtract2'
const PENDING = 'Mobile/MobileCreditCards/CreditCardExtract1'
const identity: DeviceIdentity = { clientUid: '0011223344556677', model: 'Pixel 8' }

// Local state of a registered device and a converted card; not bank data.
const session: AuthSession = {
  version: 1,
  ...identity,
  deviceClientId: 'registered-device-id',
  tripleDesKey: '00112233445566778899AABBCCDDEEFF0011223344556677',
  tokenSessionId: 'stored-session-token'
}
const card: Account = {
  id: 'akbank:card:written-card-id',
  type: AccountType.ccard,
  title: 'Akbank Kredi Kartı',
  instrument: 'TRY',
  syncIds: ['123456******1234'],
  balance: -150,
  creditLimit: 10000
}
const params: CreditCardFetchParams = { type: 'creditCard', cardId: 'written-card-id', isAdditionalCard: false }
const fromDate = new Date('2026-01-01T00:00:00.000Z')
const toDate = new Date('2026-03-31T00:00:00.000Z')

// Rows written for these tests from the app's models (CardTrxModel.kt, GetExtractResponse.kt, CardDetailResponse.kt,
// app 4.72.0). No card statement has ever been observed; the values are invented and hold no customer data. The
// dotted day-first date is the format the converter has always read; a date with a time, an epoch, the
// transactionTimeStamp values and the CutOffDateArr entries are written in shapes the shared date reader
// (readBankDate) accepts, and their wire formats are unknown.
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
  jest.useRealTimers()
})

describe('Akbank card statement states', () => {
  it('converts posted purchases and refunds as settled with their direction', () => {
    expect(convertTransaction({
      Id: 'written-posted-purchase',
      Date: '15.01.2026',
      Description: 'MIGROS',
      Amount: '-150,00',
      Currency: 'TL',
      brAlFlg: 'B',
      InstallmentNo: '1'
    }, card)).toEqual({
      hold: false,
      date: new Date(2026, 0, 15),
      movements: [{ id: 'written-posted-purchase', account: { id: card.id }, invoice: null, sum: -150, fee: 0 }],
      merchant: { fullTitle: 'MIGROS', mcc: null, location: null },
      comment: null
    })
    expect(convertTransaction({
      Id: 'written-posted-refund',
      Date: '16.01.2026',
      Description: 'MIGROS IADE',
      Amount: '+20,00',
      Currency: 'TL',
      brAlFlg: 'A'
    }, card)).toEqual({
      hold: false,
      date: new Date(2026, 0, 16),
      movements: [{ id: 'written-posted-refund', account: { id: card.id }, invoice: null, sum: 20, fee: 0 }],
      merchant: null,
      comment: 'MIGROS IADE'
    })
  })

  it('converts a pending purchase as a hold with the signed amount', () => {
    expect(convertTransaction({
      Id: 'written-pending-purchase',
      Date: '17.01.2026',
      Description: 'MIGROS',
      Amount: '-35,50',
      Currency: 'TL',
      brAlFlg: 'P'
    }, card)).toEqual({
      hold: true,
      date: new Date(2026, 0, 17),
      movements: [{ id: 'written-pending-purchase', account: { id: card.id }, invoice: null, sum: -35.5, fee: 0 }],
      merchant: { fullTitle: 'MIGROS', mcc: null, location: null },
      comment: null
    })
  })

  it('keeps a card row of another state with an unknown state and writes it to the log', () => {
    const info = jest.spyOn(console, 'info').mockImplementation(() => {})

    expect(convertTransaction({
      Id: 'written-previous-period',
      Date: '18.01.2026',
      Description: 'MIGROS',
      Amount: '-10,00',
      Currency: 'TL',
      brAlFlg: 'PR'
    }, card)).toEqual({
      hold: null,
      date: new Date(2026, 0, 18),
      movements: [{ id: 'written-previous-period', account: { id: card.id }, invoice: null, sum: -10, fee: 0 }],
      merchant: { fullTitle: 'MIGROS', mcc: null, location: null },
      comment: null
    })
    expect(info.mock.calls).toEqual([['Akbank card transaction has an unknown state', { direction: 'PR' }]])
  })

  it('rejects a pending purchase whose amount has no sign', () => {
    const attempt = (): unknown => {
      try {
        convertTransaction({ Id: 'written-pending-unsigned', Date: '17.01.2026', Description: 'MIGROS', Amount: '35,50', Currency: 'TL', brAlFlg: 'P' }, card)
        return undefined
      } catch (error) {
        return error
      }
    }

    const error = attempt()
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect((error as Error).message).toContain('Akbank transaction direction is unknown and amount has no explicit sign')
  })

  it('returns the rows of the pending request unmarked, so that their flag decides', async () => {
    const statement = {
      transactionsWithinPeriod: [{ Id: 'written-statement-purchase', Date: '15.01.2026', Description: 'MIGROS', Amount: '-150,00', Currency: 'TL', brAlFlg: 'B' }],
      CutOffDateArr: []
    }
    const pending = {
      transactionsWithinPeriod: [
        { Id: 'written-pending-purchase', Date: '17.01.2026', Description: 'MIGROS', Amount: '-35,50', Currency: 'TL', brAlFlg: 'P' },
        { Id: 'written-posted-after-provision', Date: '16.01.2026', Description: 'MIGROS', Amount: '-20,00', Currency: 'TL', brAlFlg: 'B' }
      ]
    }
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply(pending) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(params, fromDate, toDate)

    expect(sentPaths().sort()).toEqual([PENDING, STATEMENT])
    expect(operations).toEqual([
      { Id: 'written-statement-purchase', Date: '15.01.2026', Description: 'MIGROS', Amount: '-150,00', Currency: 'TL', brAlFlg: 'B' },
      { Id: 'written-pending-purchase', Date: '17.01.2026', Description: 'MIGROS', Amount: '-35,50', Currency: 'TL', brAlFlg: 'P' },
      { Id: 'written-posted-after-provision', Date: '16.01.2026', Description: 'MIGROS', Amount: '-20,00', Currency: 'TL', brAlFlg: 'B' }
    ])
    expect(operations.map(operation => convertTransaction(operation, card).hold)).toEqual([false, true, false])
  })

  it('returns a provision dated ahead of the current moment when toDate is nullish', async () => {
    jest.useFakeTimers({ doNotFake: ['performance'] }).setSystemTime(new Date('2026-02-13T12:00:00.000Z'))
    const statement = {
      transactionsWithinPeriod: [
        { Id: 'written-posted-purchase', Date: '15.01.2026', Description: 'MIGROS', Amount: '-150,00', Currency: 'TL', brAlFlg: 'B' },
        // Dated 36 hours ahead of the frozen moment, as a provision can be.
        { Id: 'written-future-provision', Date: '15.02.2026', Description: 'MIGROS', Amount: '-35,50', Currency: 'TL', brAlFlg: 'P' }
      ],
      CutOffDateArr: []
    }
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply({ transactionsWithinPeriod: [] }) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(params, fromDate, undefined)

    expect(sentPaths().sort()).toEqual([PENDING, STATEMENT])
    expect(operations).toEqual([
      { Id: 'written-posted-purchase', Date: '15.01.2026', Description: 'MIGROS', Amount: '-150,00', Currency: 'TL', brAlFlg: 'B' },
      { Id: 'written-future-provision', Date: '15.02.2026', Description: 'MIGROS', Amount: '-35,50', Currency: 'TL', brAlFlg: 'P' }
    ])
    expect(operations.map(operation => convertTransaction(operation, card).hold)).toEqual([false, true])
  })

  it('bounds the card statement by a supplied toDate and keeps its exact bounds', async () => {
    const statement = {
      transactionsWithinPeriod: [
        { Id: 'written-before-interval', Date: '15.12.2025', Description: 'MIGROS', Amount: '-10,00', Currency: 'TL', brAlFlg: 'B' },
        { Id: 'written-at-from-date', Date: '15.01.2026', Description: 'MIGROS', Amount: '-20,00', Currency: 'TL', brAlFlg: 'B' },
        { Id: 'written-at-to-date', Date: '31.03.2026', Description: 'MIGROS', Amount: '-30,00', Currency: 'TL', brAlFlg: 'B' },
        { Id: 'written-after-to-date', Date: '15.05.2026', Description: 'MIGROS', Amount: '-40,00', Currency: 'TL', brAlFlg: 'B' }
      ],
      CutOffDateArr: []
    }
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply({ transactionsWithinPeriod: [] }) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(params, new Date(2026, 0, 15), new Date(2026, 2, 31))

    expect(operations).toEqual([
      { Id: 'written-at-from-date', Date: '15.01.2026', Description: 'MIGROS', Amount: '-20,00', Currency: 'TL', brAlFlg: 'B' },
      { Id: 'written-at-to-date', Date: '31.03.2026', Description: 'MIGROS', Amount: '-30,00', Currency: 'TL', brAlFlg: 'B' }
    ])
  })

  it('returns a purchase that is in the statement and still in the pending reply once, as posted', async () => {
    const statement = {
      transactionsWithinPeriod: [{ Id: 'written-posted-twice', Date: '19.01.2026', Description: 'MIGROS', Amount: '-40,00', Currency: 'TL', brAlFlg: 'B' }],
      CutOffDateArr: []
    }
    const stillPending = {
      transactionsWithinPeriod: [{ Id: 'written-posted-twice', Date: '19.01.2026', Description: 'MIGROS', Amount: '-40,00', Currency: 'TL', brAlFlg: 'P' }]
    }
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply(stillPending) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(params, fromDate, toDate)

    expect(sentPaths()).toEqual([STATEMENT, PENDING])
    expect(operations).toEqual([
      { Id: 'written-posted-twice', Date: '19.01.2026', Description: 'MIGROS', Amount: '-40,00', Currency: 'TL', brAlFlg: 'B' }
    ])
    expect(convertTransaction(operations[0], card).hold).toBe(false)
  })

  it('returns a purchase identified by its record number once across the statement and the pending reply', async () => {
    const statement = {
      transactionsWithinPeriod: [{ recNbr: 'written-recnbr-7', Date: '24.01.2026', Description: 'MIGROS', Amount: '-40,00', Currency: 'TL', brAlFlg: 'B' }],
      CutOffDateArr: []
    }
    const stillPending = {
      transactionsWithinPeriod: [{ recNbr: 'written-recnbr-7', Date: '24.01.2026', Description: 'MIGROS', Amount: '-40,00', Currency: 'TL', brAlFlg: 'P' }]
    }
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply(stillPending) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(params, fromDate, toDate)

    expect(sentPaths()).toEqual([STATEMENT, PENDING])
    expect(operations).toEqual([
      { recNbr: 'written-recnbr-7', Date: '24.01.2026', Description: 'MIGROS', Amount: '-40,00', Currency: 'TL', brAlFlg: 'B' }
    ])
    expect(convertTransaction(operations[0], card).hold).toBe(false)
  })

  it('returns two identical rows without an identifier as two rows', async () => {
    const statement = {
      transactionsWithinPeriod: [
        { Date: '23.01.2026', Description: 'STARBUCKS', Amount: '-60,00', Currency: 'TL', brAlFlg: 'B' },
        { Date: '23.01.2026', Description: 'STARBUCKS', Amount: '-60,00', Currency: 'TL', brAlFlg: 'B' }
      ],
      CutOffDateArr: []
    }
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply({ transactionsWithinPeriod: [] }) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(params, fromDate, toDate)

    expect(sentPaths()).toEqual([STATEMENT, PENDING])
    expect(operations).toEqual([
      { Date: '23.01.2026', Description: 'STARBUCKS', Amount: '-60,00', Currency: 'TL', brAlFlg: 'B' },
      { Date: '23.01.2026', Description: 'STARBUCKS', Amount: '-60,00', Currency: 'TL', brAlFlg: 'B' }
    ])
  })

  it('returns the identifier-less twin of the statement and the pending reply as posted and hold', async () => {
    const statement = {
      transactionsWithinPeriod: [{ Date: '27.01.2026', Description: 'MIGROS', Amount: '-40,00', Currency: 'TL', brAlFlg: 'B' }],
      CutOffDateArr: []
    }
    const stillPending = {
      transactionsWithinPeriod: [{ Date: '27.01.2026', Description: 'MIGROS', Amount: '-40,00', Currency: 'TL', brAlFlg: 'P' }]
    }
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply(stillPending) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(params, fromDate, toDate)

    expect(sentPaths()).toEqual([STATEMENT, PENDING])
    expect(operations).toEqual([
      { Date: '27.01.2026', Description: 'MIGROS', Amount: '-40,00', Currency: 'TL', brAlFlg: 'B' },
      { Date: '27.01.2026', Description: 'MIGROS', Amount: '-40,00', Currency: 'TL', brAlFlg: 'P' }
    ])
    expect(operations.map(operation => convertTransaction(operation, card).hold)).toEqual([false, true])
  })

  it('converts a card row without an identifier to a movement with a null id', () => {
    expect(convertTransaction({
      Date: '25.01.2026',
      Description: 'STARBUCKS',
      Amount: '-60,00',
      Currency: 'TL',
      brAlFlg: 'B'
    }, card)).toEqual({
      hold: false,
      date: new Date(2026, 0, 25),
      movements: [{ id: null, account: { id: card.id }, invoice: null, sum: -60, fee: 0 }],
      merchant: { fullTitle: 'STARBUCKS', mcc: null, location: null },
      comment: null
    })
  })

  it('converts a purchase in another currency as the original amount in an invoice', () => {
    expect(convertTransaction({
      Id: 'written-dollar-purchase',
      Date: '20.01.2026',
      Description: 'AMAZON.COM',
      Amount: '-100,00',
      Currency: 'USD',
      brAlFlg: 'B'
    }, card)).toEqual({
      hold: false,
      date: new Date(2026, 0, 20),
      movements: [{ id: 'written-dollar-purchase', account: { id: card.id }, invoice: { sum: -100, instrument: 'USD' }, sum: null, fee: 0 }],
      merchant: { fullTitle: 'AMAZON.COM', mcc: null, location: null },
      comment: null
    })
  })

  it('uses the row date the app displays, not the pay-later timestamp', () => {
    expect(convertTransaction({
      Id: 'written-dated-purchase',
      Date: '15.01.2026',
      transactionTimeStamp: '16.01.2026 10:30:00',
      Description: 'MIGROS',
      Amount: '-150,00',
      Currency: 'TL',
      brAlFlg: 'B'
    }, card)).toEqual({
      hold: false,
      date: new Date(2026, 0, 15),
      movements: [{ id: 'written-dated-purchase', account: { id: card.id }, invoice: null, sum: -150, fee: 0 }],
      merchant: { fullTitle: 'MIGROS', mcc: null, location: null },
      comment: null
    })
  })

  it('filters the card statement by the row date the app displays', async () => {
    const statement = {
      transactionsWithinPeriod: [
        { Id: 'written-dated-inside', Date: '15.01.2026', transactionTimeStamp: '2026-05-16T10:30:00', Description: 'MIGROS', Amount: '-20,00', Currency: 'TL', brAlFlg: 'B' },
        { Id: 'written-dated-outside', Date: '15.05.2026', transactionTimeStamp: '2026-05-16T10:30:00', Description: 'MIGROS', Amount: '-25,00', Currency: 'TL', brAlFlg: 'B' }
      ],
      CutOffDateArr: []
    }
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply({ transactionsWithinPeriod: [] }) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(params, new Date(2026, 0, 15), new Date(2026, 2, 31))

    expect(operations).toEqual([
      { Id: 'written-dated-inside', Date: '15.01.2026', transactionTimeStamp: '2026-05-16T10:30:00', Description: 'MIGROS', Amount: '-20,00', Currency: 'TL', brAlFlg: 'B' }
    ])
  })
})

// The rows and the interval bounds of this block are written, not observed: no card statement has ever been seen.
// The fields are those of the app's row model (CardTrxModel), the dotted day-first date is the format the converter
// has always read, and the time and epoch shapes are those its date parser already accepted.
describe('Akbank card statement date filter', () => {
  const dayOfFebruary = (day: number): Date => new Date(Date.UTC(2026, 1, day))

  function sentStatementDates (): Array<string | null> {
    const { matched } = fetchMock.calls() as unknown as { matched: Array<[string, { body?: unknown } | undefined]> }
    return matched
      .map(([, options]) => JSON.parse(String(options?.body)) as { NextTransactionUrl: string, input: string })
      .filter(body => body.NextTransactionUrl === STATEMENT)
      .map(body => (JSON.parse(body.input) as { dtTarih: string | null }).dtTarih)
  }

  it('filters the first days of a month by their day, as the converter reads them', async () => {
    const statement = {
      transactionsWithinPeriod: [
        { Id: 'written-low-day-inside', Date: '05.02.2026', Description: 'MIGROS', Amount: '-20,00', Currency: 'TL', brAlFlg: 'B' },
        { Id: 'written-low-day-after', Date: '02.03.2026', Description: 'MIGROS', Amount: '-25,00', Currency: 'TL', brAlFlg: 'B' },
        { Id: 'written-unambiguous-day-inside', Date: '15.02.2026', Description: 'MIGROS', Amount: '-30,00', Currency: 'TL', brAlFlg: 'B' }
      ],
      CutOffDateArr: []
    }
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply({ transactionsWithinPeriod: [] }) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(params, dayOfFebruary(1), dayOfFebruary(28))

    expect(operations).toEqual([
      { Id: 'written-low-day-inside', Date: '05.02.2026', Description: 'MIGROS', Amount: '-20,00', Currency: 'TL', brAlFlg: 'B' },
      { Id: 'written-unambiguous-day-inside', Date: '15.02.2026', Description: 'MIGROS', Amount: '-30,00', Currency: 'TL', brAlFlg: 'B' }
    ])
    expect(operations.map(operation => convertTransaction(operation, card).date)).toEqual([new Date(2026, 1, 5), new Date(2026, 1, 15)])
  })

  // Invariant: the requested bounds are inclusive days in every runtime zone. `startDate` reaches the plugin as UTC
  // midnight of the chosen day (preferences.xml), and a zone-less bank date is its written day. A zone cannot be
  // switched inside a Jest run, so the zones are exercised by running Jest under several TZ values.
  it('keeps the rows of both boundary days when the bounds are UTC midnight', async () => {
    const statement = {
      transactionsWithinPeriod: [
        { Id: 'written-day-before-from-date', Date: '14.01.2026', Description: 'MIGROS', Amount: '-10,00', Currency: 'TL', brAlFlg: 'B' },
        { Id: 'written-at-from-date', Date: '15.01.2026', Description: 'MIGROS', Amount: '-20,00', Currency: 'TL', brAlFlg: 'B' },
        { Id: 'written-timestamp-at-from-date', Date: '', transactionTimeStamp: '1768435200000', Description: 'MIGROS', Amount: '-25,00', Currency: 'TL', brAlFlg: 'B' },
        { Id: 'written-at-to-date', Date: '31.03.2026', Description: 'MIGROS', Amount: '-30,00', Currency: 'TL', brAlFlg: 'B' },
        { Id: 'written-timed-at-to-date', Date: '31.03.2026 10:30:00', Description: 'MIGROS', Amount: '-40,00', Currency: 'TL', brAlFlg: 'B' },
        { Id: 'written-day-after-to-date', Date: '01.04.2026', Description: 'MIGROS', Amount: '-50,00', Currency: 'TL', brAlFlg: 'B' }
      ],
      CutOffDateArr: []
    }
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply({ transactionsWithinPeriod: [] }) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(params, new Date('2026-01-15T00:00:00.000Z'), new Date('2026-03-31T00:00:00.000Z'))

    expect(operations).toEqual([
      { Id: 'written-at-from-date', Date: '15.01.2026', Description: 'MIGROS', Amount: '-20,00', Currency: 'TL', brAlFlg: 'B' },
      { Id: 'written-timestamp-at-from-date', Date: '', transactionTimeStamp: '1768435200000', Description: 'MIGROS', Amount: '-25,00', Currency: 'TL', brAlFlg: 'B' },
      { Id: 'written-at-to-date', Date: '31.03.2026', Description: 'MIGROS', Amount: '-30,00', Currency: 'TL', brAlFlg: 'B' },
      { Id: 'written-timed-at-to-date', Date: '31.03.2026 10:30:00', Description: 'MIGROS', Amount: '-40,00', Currency: 'TL', brAlFlg: 'B' }
    ])
  })

  it('filters a row whose date carries a time by that date', async () => {
    const statement = {
      transactionsWithinPeriod: [
        { Id: 'written-timed-before', Date: '15.12.2025 10:30:00', Description: 'MIGROS', Amount: '-20,00', Currency: 'TL', brAlFlg: 'B' },
        { Id: 'written-timed-inside', Date: '15.01.2026 10:30:00', Description: 'MIGROS', Amount: '-25,00', Currency: 'TL', brAlFlg: 'B' }
      ],
      CutOffDateArr: []
    }
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply({ transactionsWithinPeriod: [] }) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(params, fromDate, toDate)

    expect(operations).toEqual([
      { Id: 'written-timed-inside', Date: '15.01.2026 10:30:00', Description: 'MIGROS', Amount: '-25,00', Currency: 'TL', brAlFlg: 'B' }
    ])
  })

  it('filters a row whose date is an epoch by that instant', async () => {
    const statement = {
      transactionsWithinPeriod: [
        { Id: 'written-epoch-before', Date: '1735689600000', Description: 'MIGROS', Amount: '-20,00', Currency: 'TL', brAlFlg: 'B' },
        { Id: 'written-epoch-inside', Date: '1768435200000', Description: 'MIGROS', Amount: '-25,00', Currency: 'TL', brAlFlg: 'B' }
      ],
      CutOffDateArr: []
    }
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply({ transactionsWithinPeriod: [] }) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(params, fromDate, toDate)

    expect(operations).toEqual([
      { Id: 'written-epoch-inside', Date: '1768435200000', Description: 'MIGROS', Amount: '-25,00', Currency: 'TL', brAlFlg: 'B' }
    ])
  })

  it('reads the timestamp of a row whose displayed date is blank, as the converter does', async () => {
    const statement = {
      transactionsWithinPeriod: [
        { Id: 'written-blank-date-before', Date: '', transactionTimeStamp: '1735689600000', Description: 'MIGROS', Amount: '-20,00', Currency: 'TL', brAlFlg: 'B' },
        { Id: 'written-blank-date-inside', Date: '', transactionTimeStamp: '1768435200000', Description: 'MIGROS', Amount: '-25,00', Currency: 'TL', brAlFlg: 'B' }
      ],
      CutOffDateArr: []
    }
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply({ transactionsWithinPeriod: [] }) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(params, fromDate, toDate)

    expect(operations).toEqual([
      { Id: 'written-blank-date-inside', Date: '', transactionTimeStamp: '1768435200000', Description: 'MIGROS', Amount: '-25,00', Currency: 'TL', brAlFlg: 'B' }
    ])
  })

  it('keeps a row of an unknown date shape for the converter to report, instead of dropping it', async () => {
    const row = { Id: 'written-unknown-date-shape', Date: 'written-date-of-an-unknown-shape', Description: 'MIGROS', Amount: '-20,00', Currency: 'TL', brAlFlg: 'B' }
    const statement = { transactionsWithinPeriod: [row], CutOffDateArr: [] }
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply({ transactionsWithinPeriod: [] }) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(params, fromDate, toDate)

    expect(operations).toEqual([row])
    expect(() => convertTransaction(operations[0], card)).toThrow('Akbank transaction date has an unsupported format')
  })

  it('skips a statement period older than the interval by the date it carries, with or without a time', async () => {
    const statement = {
      transactionsWithinPeriod: [],
      CutOffDateArr: [
        { Key: 'written-period-inside-window', Value: '15.02.2026' },
        { Key: 'written-period-with-time-outside-window', Value: '15.01.2026 10:30:00' },
        { Key: 'written-period-outside-window', Value: '15.12.2025' }
      ]
    }
    fetchMock.once(requestTo(STATEMENT), { status: 200, body: bankReply(statement) }, { method: 'POST' })
    fetchMock.mock(requestTo(STATEMENT), { status: 200, body: bankReply({ transactionsWithinPeriod: [] }) }, { method: 'POST' })
    fetchMock.once(requestTo(PENDING), { status: 200, body: bankReply({ transactionsWithinPeriod: [] }) }, { method: 'POST' })

    await new AkbankApi({ identity, session }).fetchTransactions(params, new Date('2026-03-01T00:00:00.000Z'), new Date('2026-03-31T00:00:00.000Z'))

    expect(sentStatementDates()).toEqual([null, '15.02.2026'])
  })
})
