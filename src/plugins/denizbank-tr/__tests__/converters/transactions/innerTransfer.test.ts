import { convertTransactions, groupTransfers } from '../../../converters'
import type { Activity } from '../../../converters'

// Source: a stored sync result of 5 Nov 2026. The customer opened two time deposits from an account; the result
// carries the record of 31 Oct 2026 on the account and the same record on the deposit. A stored report masks the raw
// activity values, so the records carry the fields the conversion reads with the values of the returned
// transactions. The number of the deposit, the transaction ids and the accounts are replaced with public-safe values;
// the text, the time and the amounts are as observed. The account and session in the scrape case are orchestration
// stand-ins.
jest.mock('../../../api', () => ({ createDenizBankApi: jest.fn() }))
const mockedApi = jest.requireMock<typeof import('../../../api')>('../../../api')
const { scrape } = jest.requireActual<typeof import('../../../index')>('../../../index')

const fromAccount: Activity = {
  id: 'deposit_opening_from_account',
  date: new Date('2026-10-31T11:03:46+03:00'),
  amount: -150000,
  currency: 'TRY',
  description: '1000-10000000-100 Vadeli Hesap Açılışı'
}
const onDeposit: Activity = {
  id: 'deposit_opening_on_deposit',
  date: new Date('2026-10-31T11:03:46+03:00'),
  amount: 150000,
  currency: 'TRY',
  description: '1000-10000000-100 Vadeli Hesap Açılışı'
}
const account = { id: 'account' }
const deposit = { id: 'deposit' }

describe('transfer between accounts of the result', () => {
  it('joins the two records of a time deposit opening into one transfer between the accounts', () => {
    const fromAccountSide = convertTransactions([fromAccount], account)[0]
    const onDepositSide = convertTransactions([onDeposit], deposit)[0]

    expect(fromAccountSide).toEqual({
      hold: false,
      date: new Date('2026-10-31T11:03:46+03:00'),
      movements: [
        {
          id: 'deposit_opening_from_account',
          account: { id: 'account' },
          sum: -150000,
          fee: 0,
          invoice: null
        }
      ],
      merchant: null,
      comment: '1000-10000000-100 Vadeli Hesap Açılışı',
      groupKeys: [
        'denizbank-tr:deposit:1000-10000000-100:150000.00',
        'denizbank-tr:transfer:2026-10-31T08:03:46.000Z:TRY:150000.00'
      ]
    })
    expect(onDepositSide).toEqual({
      hold: false,
      date: new Date('2026-10-31T11:03:46+03:00'),
      movements: [
        {
          id: 'deposit_opening_on_deposit',
          account: { id: 'deposit' },
          sum: 150000,
          fee: 0,
          invoice: null
        }
      ],
      merchant: null,
      comment: '1000-10000000-100 Vadeli Hesap Açılışı',
      groupKeys: [
        'denizbank-tr:deposit:1000-10000000-100:150000.00',
        'denizbank-tr:transfer:2026-10-31T08:03:46.000Z:TRY:150000.00'
      ]
    })

    expect(groupTransfers([fromAccountSide, onDepositSide])).toEqual([
      {
        hold: false,
        date: new Date('2026-10-31T11:03:46+03:00'),
        movements: [
          {
            id: 'deposit_opening_from_account',
            account: { id: 'account' },
            sum: -150000,
            fee: 0,
            invoice: null
          },
          {
            id: 'deposit_opening_on_deposit',
            account: { id: 'deposit' },
            sum: 150000,
            fee: 0,
            invoice: null
          }
        ],
        merchant: null,
        comment: null
      }
    ])
  })

  it('returns one transfer between the two accounts from the scrape', async () => {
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
    const activities = new Map<string, Activity[]>([[account.id, [fromAccount]], [deposit.id, [onDeposit]]])
    jest.mocked(mockedApi.createDenizBankApi).mockReturnValue({
      login: async () => session,
      fetchCards: async () => [],
      fetchAccounts: async () => [account.id, deposit.id].map(id => ({
        id,
        iban: `TR00000000000000000000000${id === 'account' ? '1' : '2'}`,
        number: `00001-1000001-00${id === 'account' ? '1' : '2'}`,
        name: id === 'account' ? 'Account' : 'Deposit',
        currency: 'TRY',
        balance: 0,
        available: 0
      })),
      fetchTransactions: async (_session: unknown, accountId: string) => activities.get(accountId) ?? []
    } as unknown as ReturnType<typeof mockedApi.createDenizBankApi>)

    const result = await scrape({
      preferences: { login: 'user', password: 'password' },
      fromDate: new Date('2026-10-01T00:00:00+03:00'),
      toDate: new Date('2026-11-06T00:00:00+03:00'),
      isInBackground: false,
      isFirstRun: false
    })

    expect(result.transactions).toEqual([
      {
        hold: false,
        date: new Date('2026-10-31T11:03:46+03:00'),
        movements: [
          {
            id: 'deposit_opening_from_account',
            account: { id: 'account' },
            sum: -150000,
            fee: 0,
            invoice: null
          },
          {
            id: 'deposit_opening_on_deposit',
            account: { id: 'deposit' },
            sum: 150000,
            fee: 0,
            invoice: null
          }
        ],
        merchant: null,
        comment: null
      }
    ])
  })
})
