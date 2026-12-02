import fetchMock from 'fetch-mock'
import { ZPAPIError } from '../../../errors'
import { adjustTransactions } from '../../../common/transactionGroupHandler'
import { Account, AccountType } from '../../../types/zenmoney'
import { AkbankApi } from '../api'
import { convertTransaction } from '../converters'
import { AuthSession, DepositFetchParams, DeviceIdentity } from '../types'

const SAFETY_NET = { status: 503, body: { MessageList: [{ Code: 'UNSTUBBED-REQUEST' }] } }
const ENTRY_POINT = 'https://akbankmobil.akbank.com.tr/EntryPointServiceNative/EntryPointService/EntryPointJson'
// The first page and the continuation of a deposit statement (GetTransactionsRequest.kt, hh2/g.java; app 4.72.0).
const FIRST_PAGE = 'Mobile/MobileDeposit/DepositAccountStatement2'
const NEXT_PAGE = 'Mobile/MobileDeposit/DepositAccountStatement8'
// The fields of the first page (GetTransactionsRequest.kt with the defaults of jh2/e.java).
const FIRST_PAGE_FIELDS = ['accountId', 'date1', 'date2', 'minSrgTutar', 'maxSrgTutar', 'narHareketiGosterme', 'aciklama']
const identity: DeviceIdentity = { clientUid: '0011223344556677', model: 'Pixel 8' }

// Local state of a registered device; not bank data.
const session: AuthSession = {
  version: 1,
  ...identity,
  deviceClientId: 'registered-device-id',
  tripleDesKey: '00112233445566778899AABBCCDDEEFF0011223344556677',
  tokenSessionId: 'stored-session-token'
}
const deposit: DepositFetchParams = { type: 'deposit', accountId: 'written-account-id' }
const fromDate = new Date('2026-01-02T00:00:00.000Z')
const toDate = new Date('2026-03-04T00:00:00.000Z')

// A converted deposit account, as scrape would return it; not bank data.
const depositAccount: Account = {
  id: 'akbank:account:written-account-id',
  type: AccountType.checking,
  title: 'Akbank Hesabı',
  instrument: 'TRY',
  syncIds: ['TR330006100000000000000000'],
  balance: 1000
}

// Replies written for these tests from the app's models (GetTransactionsData.kt, LoadMoreTransactionsResponse.kt,
// AccountExtractModel.kt, app 4.72.0). No deposit statement has ever been observed; the values are invented and
// hold no customer data. The dotted day-first date is the format the converter has always read; the
// accountActivityTimestamp values are written in shapes the shared date reader (readBankDate) accepts, and their
// wire format is unknown.
// The plugin reads the result from EntryPointJsonResult as a JSON string (parseResponse in fetchApi.ts).
function bankReply (result: Record<string, unknown>): Record<string, string> {
  return { EntryPointJsonResult: JSON.stringify(result) }
}

function page (id: string, devamFlag: boolean): Record<string, string> {
  return bankReply({ accountExtractList: [{ Id: id }], devamFlag })
}

function sentBodies (): Array<Record<string, unknown>> {
  return fetchMock.calls(ENTRY_POINT).map(([, options]) => {
    if (options === undefined) throw new Error('Expected options in a request to the entry point')
    return JSON.parse(String(options.body)) as Record<string, unknown>
  })
}

function sentPaths (): string[] {
  return sentBodies().map(body => body.NextTransactionUrl as string)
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

describe('Akbank deposit statement', () => {
  it('requests the following pages with the continuation request and returns every page in order', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: page('written-1', true) }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: page('written-2', true) }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: page('written-3', false) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(deposit, fromDate, toDate)

    expect(operations).toEqual([{ Id: 'written-1' }, { Id: 'written-2' }, { Id: 'written-3' }])
    expect(sentPaths()).toEqual([FIRST_PAGE, NEXT_PAGE, NEXT_PAGE])
    expect(sentBodies()[0]).toMatchObject({
      accountId: 'written-account-id',
      date1: '02/01/2026',
      date2: '04/03/2026',
      minSrgTutar: '',
      maxSrgTutar: '',
      narHareketiGosterme: false,
      aciklama: ''
    })
    const envelopeKeys = Object.keys(JSON.parse(String(sentBodies()[0].input)) as Record<string, unknown>)
      .filter(key => !FIRST_PAGE_FIELDS.includes(key)).sort()
    expect(Object.keys(JSON.parse(String(sentBodies()[1].input)) as Record<string, unknown>).sort()).toEqual(envelopeKeys)
  })

  it('requests the statement up to the bank\'s current date when toDate is nullish', async () => {
    jest.useFakeTimers({ doNotFake: ['performance'] }).setSystemTime(new Date('2026-02-05T22:30:00.000Z'))
    fetchMock.once(ENTRY_POINT, { status: 200, body: page('written-1', false) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(deposit, new Date('2026-01-02T22:30:00.000Z'), undefined)

    expect(operations).toEqual([{ Id: 'written-1' }])
    expect(sentBodies()[0]).toMatchObject({
      accountId: 'written-account-id',
      date1: '03/01/2026',
      date2: '06/02/2026',
      minSrgTutar: '',
      maxSrgTutar: '',
      narHareketiGosterme: false,
      aciklama: ''
    })
  })

  it('makes one request for a statement of one page', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: page('written-1', false) }, { method: 'POST' })

    const operations = await new AkbankApi({ identity, session }).fetchTransactions(deposit, fromDate, toDate)

    expect(operations).toEqual([{ Id: 'written-1' }])
    expect(sentPaths()).toEqual([FIRST_PAGE])
  })

  it('rejects the statement when a later page fails', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: page('written-1', true) }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 503, body: {} }, { method: 'POST' })

    const error: unknown = await new AkbankApi({ identity, session }).fetchTransactions(deposit, fromDate, toDate).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect((error as Error).message).toContain('Unexpected Akbank HTTP response')
    expect(sentPaths()).toEqual([FIRST_PAGE, NEXT_PAGE])
  })

  // The code and its text were recorded on 2026-11-27 in the reply to DirektLogin1 and are placed here on a statement
  // page they were never observed on; no statement reply, accepted or refused, has been observed.
  it('rejects the statement when a later page carries an error code, instead of returning the pages before it', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: page('written-1', true) }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: bankReply({ ErrorCode: 'ccClientKeyWS', ErrorMessage: 'Aktivasyonunuz iptal edilmiştir. Lütfen yeniden aktivasyon yapınız.' }) }, { method: 'POST' })

    const error: unknown = await new AkbankApi({ identity, session }).fetchTransactions(deposit, fromDate, toDate).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect((error as Error).message).toContain('Akbank returned an unexpected API error')
    expect((error as Error).message).toContain("errorCode: 'ccClientKeyWS'")
    expect(sentPaths()).toEqual([FIRST_PAGE, NEXT_PAGE])
  })

  // [model] Invariant: a statement whose continuation flag never clears ends with an ordinary reportable error
  // after a bounded number of requests, and never with a result.
  it('[model] stops with an ordinary error when the statement never ends', async () => {
    fetchMock.mock(ENTRY_POINT, { status: 200, body: page('written-1', true) }, { method: 'POST' })

    const error: unknown = await new AkbankApi({ identity, session }).fetchTransactions(deposit, fromDate, toDate).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect((error as Error).message).toContain('Akbank deposit transaction pagination limit exceeded')
    expect(sentPaths()).toHaveLength(100)
    expect(sentPaths()[0]).toBe(FIRST_PAGE)
  })

  it('converts a deposit row in another currency as the original amount in an invoice', () => {
    expect(convertTransaction({
      Id: 'written-dollar-credit',
      islmTrh: '15.01.2026',
      aciklama: 'YURT DIŞINDAN GELEN HAVALE',
      amount: '+100,00',
      dovizAdi: 'USD',
      brAlFlg: 'A'
    }, depositAccount)).toEqual({
      hold: false,
      date: new Date(2026, 0, 15),
      movements: [{ id: 'written-dollar-credit', account: { id: depositAccount.id }, invoice: { sum: 100, instrument: 'USD' }, sum: null, fee: 0 }],
      merchant: null,
      comment: 'YURT DIŞINDAN GELEN HAVALE'
    })
  })

  it('uses the row date the app displays, not the installment timestamp', () => {
    expect(convertTransaction({
      Id: 'written-dated-credit',
      islmTrh: '15.01.2026',
      accountActivityTimestamp: '16.01.2026 10:30:00',
      aciklama: 'MAAS',
      amount: '+1.000,00',
      dovizAdi: 'TL',
      brAlFlg: 'A'
    }, depositAccount)).toEqual({
      hold: false,
      date: new Date(2026, 0, 15),
      movements: [{ id: 'written-dated-credit', account: { id: depositAccount.id }, invoice: null, sum: 1000, fee: 0 }],
      merchant: null,
      comment: 'MAAS'
    })
  })

  // The processing zone of the bank's zone-less dates is unknown: the app displays its date strings raw
  // (fp/na.java:128) and no statement of this bank has ever been observed, so the converter keeps the supplied
  // calendar components in the runtime's zone, the DATE-001 fallback for an unconfirmed processing zone, instead
  // of attaching a guessed +03:00. The first observed statement decides the zone; this case pins the invariant in
  // several runtime zones.
  it('keeps the calendar components of a zone-less date in the runtime zone', () => {
    const originalTz = process.env.TZ
    try {
      for (const zone of ['Europe/Istanbul', 'UTC', 'America/New_York', 'Asia/Tokyo']) {
        process.env.TZ = zone
        expect(convertTransaction({
          Id: 'written-dated-row',
          islmTrh: '15.01.2026 10:30:00',
          aciklama: 'MAAS',
          amount: '+1.000,00',
          dovizAdi: 'TL',
          brAlFlg: 'A'
        }, depositAccount)).toEqual({
          hold: false,
          date: new Date(2026, 0, 15, 10, 30),
          movements: [{ id: 'written-dated-row', account: { id: depositAccount.id }, invoice: null, sum: 1000, fee: 0 }],
          merchant: null,
          comment: 'MAAS'
        })
      }
    } finally {
      process.env.TZ = originalTz
    }
  })

  it('converts a transfer row into one movement with group keys and its description as the comment', () => {
    expect(convertTransaction({
      Id: 'written-dollar-virman',
      islmTrh: '16.01.2026',
      aciklama: 'VIRMAN TR33 0006 1000 0000 0000 0000 00',
      amount: '+100,00',
      dovizAdi: 'USD',
      brAlFlg: 'A'
    }, depositAccount)).toEqual({
      hold: false,
      date: new Date(2026, 0, 16),
      movements: [{ id: 'written-dollar-virman', account: { id: depositAccount.id }, invoice: { sum: 100, instrument: 'USD' }, sum: null, fee: 0 }],
      merchant: null,
      comment: 'VIRMAN TR33 0006 1000 0000 0000 0000 00',
      groupKeys: [
        'akbank:reference:written-dollar-virman',
        'akbank:iban:TR330006100000000000000000:100.00000000',
        'akbank:inner:2026-01-16:USD:100.00000000'
      ]
    })
  })

  it('converts a transfer row without an identifier with a null reference key', () => {
    expect(convertTransaction({
      islmTrh: '26.01.2026',
      aciklama: 'VIRMAN TR33 0006 1000 0000 0000 0000 00',
      amount: '+100,00',
      dovizAdi: 'TL',
      brAlFlg: 'A'
    }, depositAccount)).toEqual({
      hold: false,
      date: new Date(2026, 0, 26),
      movements: [{ id: null, account: { id: depositAccount.id }, invoice: null, sum: 100, fee: 0 }],
      merchant: null,
      comment: 'VIRMAN TR33 0006 1000 0000 0000 0000 00',
      groupKeys: [
        null,
        'akbank:iban:TR330006100000000000000000:100.00000000',
        'akbank:inner:2026-01-26:TRY:100.00000000'
      ]
    })
  })

  it('groups both sides of a described transfer into one transfer', () => {
    const otherAccount: Account = { ...depositAccount, id: 'akbank:account:written-other-id' }
    const outcome = convertTransaction({
      Id: 'written-virman-outcome',
      islmTrh: '16.01.2026',
      aciklama: 'KENDI HESABIMA VIRMAN',
      amount: '-100,00',
      dovizAdi: 'TL',
      brAlFlg: 'B'
    }, depositAccount)
    const income = convertTransaction({
      Id: 'written-virman-income',
      islmTrh: '16.01.2026',
      aciklama: 'KENDI HESABIMA VIRMAN',
      amount: '+100,00',
      dovizAdi: 'TL',
      brAlFlg: 'A'
    }, otherAccount)

    const adjusted = adjustTransactions({ transactions: [outcome, income] })

    expect(adjusted).toEqual([{
      hold: false,
      date: new Date(2026, 0, 16),
      movements: [
        { id: 'written-virman-outcome', account: { id: depositAccount.id }, invoice: null, sum: -100, fee: 0 },
        { id: 'written-virman-income', account: { id: otherAccount.id }, invoice: null, sum: 100, fee: 0 }
      ],
      merchant: null,
      comment: 'KENDI HESABIMA VIRMAN'
    }])
  })
})
