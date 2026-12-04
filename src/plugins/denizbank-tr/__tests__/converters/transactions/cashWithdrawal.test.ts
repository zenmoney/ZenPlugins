import { AccountType } from '../../../../../types/zenmoney'
import { convertTransaction } from '../../../converters'
import type { Activity } from '../../../converters'

// Sources: build 71 stored sync results containing activities of 2 and 3 Nov 2026 (the fee, the withdrawal whose
// description names the ATM and the uppercase layout with a card number) and a stored sync result of 5 Nov 2026 (the
// uppercase layout without a card number). The stored reports mask raw activity values, so the cases carry the fields
// the conversion reads with the values of the returned transactions. Transaction, terminal, account and card
// identifiers are replaced with public-safe values; significant layout and repeated identifiers are kept. The account
// and session in the scrape case are orchestration stand-ins.
jest.mock('../../../api', () => ({ createDenizBankApi: jest.fn() }))
const mockedApi = jest.requireMock<typeof import('../../../api')>('../../../api')
const { scrape } = jest.requireActual<typeof import('../../../index')>('../../../index')

describe('cash withdrawal', () => {
  it('combines a separately booked shared-ATM fee with the withdrawal', async () => {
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
        id: 'atm_fee',
        date: new Date('2026-11-02T13:53:43+03:00'),
        amount: -58.54,
        currency: 'TRY',
        description: 'ATM ORTAK NOKTA'
      },
      {
        id: 'cash_withdrawal',
        date: new Date('2026-11-02T13:53:43+03:00'),
        amount: -5000,
        currency: 'TRY',
        description: 'ATM Para Çekme - MEZITLI LIPARIS CARREFOURMERSIN TR 000000000000001'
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
      toDate: new Date('2026-11-04T00:00:00+03:00'),
      isInBackground: false,
      isFirstRun: false
    })

    expect(result.transactions).toEqual([
      {
        hold: false,
        date: new Date('2026-11-02T13:53:43+03:00'),
        movements: [
          {
            id: 'cash_withdrawal',
            account: { id: 'try_account' },
            sum: -5000,
            fee: -58.54,
            invoice: null
          },
          {
            id: null,
            account: { type: AccountType.cash, instrument: 'TRY', company: null, syncIds: null },
            sum: 5000,
            fee: 0,
            invoice: null
          }
        ],
        merchant: { fullTitle: 'MEZITLI LIPARIS CARREFOURMERSIN TR', mcc: null, location: null },
        comment: null
      }
    ])
  })

  it('keeps neither merchant nor comment for the uppercase layout with a card number', () => {
    const activity: Activity = {
      id: 'uppercase_cash_withdrawal',
      date: new Date('2026-11-03T18:03:41+03:00'),
      amount: -6000,
      currency: 'TRY',
      description: 'ATM PARA ÇEKME - 990000000000000 - 10000000-529545******1234 - 1000 - 10000000 - 351'
    }

    expect(convertTransaction(activity, { id: 'try_account' })).toEqual({
      hold: false,
      date: new Date('2026-11-03T18:03:41+03:00'),
      movements: [
        {
          id: 'uppercase_cash_withdrawal',
          account: { id: 'try_account' },
          sum: -6000,
          fee: 0,
          invoice: null
        },
        {
          id: null,
          account: { type: AccountType.cash, instrument: 'TRY', company: null, syncIds: null },
          sum: 6000,
          fee: 0,
          invoice: null
        }
      ],
      merchant: null,
      comment: null
    })
  })

  it('keeps neither merchant nor comment for the uppercase layout without a card number', () => {
    const activity: Activity = {
      id: 'uppercase_cash_withdrawal_without_card',
      date: new Date('2026-10-25T09:05:34+03:00'),
      amount: -8000,
      currency: 'TRY',
      description: 'ATM PARA ÇEKME - 990000000000000 -  - 1000 - 10000000 - 351'
    }

    expect(convertTransaction(activity, { id: 'try_account' })).toEqual({
      hold: false,
      date: new Date('2026-10-25T09:05:34+03:00'),
      movements: [
        {
          id: 'uppercase_cash_withdrawal_without_card',
          account: { id: 'try_account' },
          sum: -8000,
          fee: 0,
          invoice: null
        },
        {
          id: null,
          account: { type: AccountType.cash, instrument: 'TRY', company: null, syncIds: null },
          sum: 8000,
          fee: 0,
          invoice: null
        }
      ],
      merchant: null,
      comment: null
    })
  })
})
