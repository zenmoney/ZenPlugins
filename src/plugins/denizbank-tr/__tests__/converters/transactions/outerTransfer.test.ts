import { convertTransaction } from '../../../converters'
import type { Activity } from '../../../converters'

// Sources: a build 71 stored sync result of 17 Nov 2026 (the FAST fee), stored sync results of 5 Nov 2026 (the incoming
// transfers of 27 Oct and 5 Nov), of 29 Oct 2026 (the incoming bank transfer) and of 23 Oct 2026 (the free-text
// purpose), and of a stored sync result of 3 Nov 2026 (the two havale of 15 and 20 Oct). A stored report masks the raw
// activity values, so the cases carry the fields the conversion reads with the values of the returned transactions.
// Customer names, messages, payment references and transaction ids are replaced with public-safe values; the layout
// and the repeated spaces are kept. The account and session in the scrape case are orchestration stand-ins.
jest.mock('../../../api', () => ({ createDenizBankApi: jest.fn() }))
const mockedApi = jest.requireMock<typeof import('../../../api')>('../../../api')
const { scrape } = jest.requireActual<typeof import('../../../index')>('../../../index')

const tryAccount = { id: 'try_account' }

describe('external bank transfer', () => {
  it('combines a separately booked FAST fee with its outgoing transfer', async () => {
    const session = {
      clientId: 'client',
      token: 'token',
      encryptionKey: 'key',
      createdDate: new Date('2026-11-01T00:00:00+03:00'),
      timeoutSeconds: 1800
    }
    const zenMoney: Partial<typeof ZenMoney> = {
      getData: jest.fn(() => null),
      setData: jest.fn(),
      saveData: jest.fn(),
      isAccountSkipped: jest.fn(() => false)
    }
    global.ZenMoney = zenMoney as typeof ZenMoney
    const activities: Activity[] = [
      {
        id: 'fast_transfer_fee',
        date: new Date('2026-11-17T08:32:24+03:00'),
        amount: -16.76,
        currency: 'TRY',
        description: 'Fast Para Transferi Masrafı'
      },
      {
        id: 'fast_transfer',
        date: new Date('2026-11-17T08:32:24+03:00'),
        amount: -20000,
        currency: 'TRY',
        description: 'Alex Example Banka: 0157 SN: 100000000000000000'
      }
    ]
    jest.mocked(mockedApi.createDenizBankApi).mockReturnValue({
      login: async () => session,
      fetchCards: async () => [],
      fetchAccounts: async () => [{
        id: 'try_account',
        iban: 'TR000000000000000000000000',
        number: '00001-1000001-001',
        currency: 'TRY',
        name: 'TRY account',
        balance: 0,
        available: 0
      }],
      fetchTransactions: async () => activities
    } as unknown as ReturnType<typeof mockedApi.createDenizBankApi>)

    const result = await scrape({
      preferences: { login: 'user', password: 'password' },
      fromDate: new Date('2026-11-01T00:00:00+03:00'),
      toDate: new Date('2026-11-18T00:00:00+03:00'),
      isInBackground: false,
      isFirstRun: false
    })

    expect(result.transactions).toEqual([
      {
        hold: false,
        date: new Date('2026-11-17T08:32:24+03:00'),
        movements: [
          {
            id: 'fast_transfer',
            account: { id: 'try_account' },
            sum: -20000,
            fee: -16.76,
            invoice: null
          }
        ],
        merchant: null,
        comment: 'Alex Example'
      }
    ])
  })

  it('converts an incoming bank transfer with the text before Banka as its comment', () => {
    const activity: Activity = {
      id: 'incoming_transfer',
      date: new Date('2026-10-29T18:29:10+03:00'),
      amount: 250,
      currency: 'TRY',
      description: 'JORDAN TAYLOR  Banka: 0015 SN: 1000000000'
    }

    expect(convertTransaction(activity, tryAccount)).toEqual({
      hold: false,
      date: new Date('2026-10-29T18:29:10+03:00'),
      movements: [
        {
          id: 'incoming_transfer',
          account: { id: 'try_account' },
          sum: 250,
          fee: 0,
          invoice: null
        }
      ],
      merchant: null,
      comment: 'JORDAN TAYLOR',
      groupKeys: [null, 'denizbank-tr:transfer:2026-10-29T15:29:10.000Z:TRY:250.00']
    })
  })

  it('keeps a free-text purpose when Banka follows it without a space', () => {
    const activity: Activity = {
      id: 'property_transfer',
      date: new Date('2026-10-23T10:05:25+03:00'),
      amount: -2200,
      currency: 'TRY',
      description: 'Example Villalari Sitesi aidat for October 2026Banka: 0064 SN: 100000000000000001'
    }

    expect(convertTransaction(activity, tryAccount)).toEqual({
      hold: false,
      date: new Date('2026-10-23T10:05:25+03:00'),
      movements: [
        {
          id: 'property_transfer',
          account: { id: 'try_account' },
          sum: -2200,
          fee: 0,
          invoice: null
        }
      ],
      merchant: null,
      comment: 'Example Villalari Sitesi aidat for October 2026',
      groupKeys: [null, 'denizbank-tr:transfer:2026-10-23T07:05:25.000Z:TRY:2200.00']
    })
  })

  it('names the payment service that sent an incoming bank transfer', () => {
    const activity: Activity = {
      id: 'service_payment',
      date: new Date('2026-10-27T16:38:08+03:00'),
      amount: 60000,
      currency: 'TRY',
      description: 'SENDER EXAMPLE PAYMENT SERVICES INC KOR10000000001 EXAMPLE CUSTOMER Q-C-10001 Banka: 0206 SN: 100000000'
    }

    expect(convertTransaction(activity, tryAccount)).toEqual({
      hold: false,
      date: new Date('2026-10-27T16:38:08+03:00'),
      movements: [
        {
          id: 'service_payment',
          account: { id: 'try_account' },
          sum: 60000,
          fee: 0,
          invoice: null
        }
      ],
      merchant: { title: 'EXAMPLE PAYMENT SERVICES INC', city: null, country: null, mcc: null, location: null },
      comment: null,
      groupKeys: [null, 'denizbank-tr:transfer:2026-10-27T13:38:08.000Z:TRY:60000.00']
    })
  })

  it('names the actual sender of an incoming payment of a payment service', () => {
    const activity: Activity = {
      id: 'remittance',
      date: new Date('2026-11-05T15:04:51+03:00'),
      amount: 59885.99,
      currency: 'TRY',
      description: 'EXAMPLE PAYMENT SERVICES ANONIM SIRKETI 1000000000000, Asıl Gönderici:Jordan Taylor Gönderen: EXAM'
    }

    expect(convertTransaction(activity, tryAccount)).toEqual({
      hold: false,
      date: new Date('2026-11-05T15:04:51+03:00'),
      movements: [
        {
          id: 'remittance',
          account: { id: 'try_account' },
          sum: 59885.99,
          fee: 0,
          invoice: null
        }
      ],
      merchant: { title: 'Jordan Taylor', city: null, country: null, mcc: null, location: null },
      comment: null,
      groupKeys: [null, 'denizbank-tr:transfer:2026-11-05T12:04:51.000Z:TRY:59885.99']
    })
  })

  it('converts an outgoing havale with the text after its operation word', () => {
    const activity: Activity = {
      id: 'outgoing_havale',
      date: new Date('2026-10-20T12:41:49+03:00'),
      amount: -20000,
      currency: 'TRY',
      description: 'Havale JORDAN TAYLOR thank you for the book'
    }

    expect(convertTransaction(activity, tryAccount)).toEqual({
      hold: false,
      date: new Date('2026-10-20T12:41:49+03:00'),
      movements: [
        {
          id: 'outgoing_havale',
          account: { id: 'try_account' },
          sum: -20000,
          fee: 0,
          invoice: null
        }
      ],
      merchant: null,
      comment: 'JORDAN TAYLOR thank you for the book',
      groupKeys: [null, 'denizbank-tr:transfer:2026-10-20T09:41:49.000Z:TRY:20000.00']
    })
  })

  it('converts an incoming havale with the text before its operation words', () => {
    const activity: Activity = {
      id: 'incoming_havale',
      date: new Date('2026-10-15T15:00:50+03:00'),
      amount: 200,
      currency: 'TRY',
      description: 'JORDAN TAYLOR for the coffee havale bedeli'
    }

    expect(convertTransaction(activity, tryAccount)).toEqual({
      hold: false,
      date: new Date('2026-10-15T15:00:50+03:00'),
      movements: [
        {
          id: 'incoming_havale',
          account: { id: 'try_account' },
          sum: 200,
          fee: 0,
          invoice: null
        }
      ],
      merchant: null,
      comment: 'JORDAN TAYLOR for the coffee',
      groupKeys: [null, 'denizbank-tr:transfer:2026-10-15T12:00:50.000Z:TRY:200.00']
    })
  })
})
