import { AccountType } from '../../../../types/zenmoney'

jest.mock('../../api', () => ({ parsePdfStatements: jest.fn() }))

const { parsePdfStatements } = jest.requireMock<jest.Mocked<typeof import('../../api')>>('../../api')
const { scrape } = jest.requireActual<typeof import('../../index')>('../../index')

it('imports the booked purchase and refund on both the first and repeated runs outside the requested interval', async () => {
  // Freedom Bank card statement, 29 Nov 2026, Super Card. Only the two observed rows are needed at the post-parsing boundary.
  const account = {
    balance: 0,
    id: 'KZ00000B000000002KZT',
    instrument: 'KZT',
    title: 'Super Card',
    type: AccountType.ccard as const,
    savings: false,
    syncIds: ['5678']
  }
  jest.mocked(parsePdfStatements).mockResolvedValue([{
    account,
    transactions: [
      {
        hold: false,
        date: '2026-11-17T00:00:00.000',
        originalAmount: '+2170.36 KZT',
        amount: '+2170.36',
        description: 'Возврат. Отмена покупки',
        statementUid: 'statement-uid',
        originString: '17.11.2026 +2,170.36 ₸ KZT Покупка Возврат. Отмена покупки'
      },
      {
        hold: false,
        date: '2026-11-17T00:00:00.000',
        originalAmount: '-2170.36 KZT',
        amount: '-2170.36',
        description: 'TTP ANYTIME.KZ ALMATY KZ',
        statementUid: 'statement-uid',
        originString: '17.11.2026 -2,170.36 ₸ KZT Покупка TTP ANYTIME.KZ ALMATY KZ'
      }
    ]
  }])
  const expected = {
    accounts: [account],
    transactions: [
      {
        hold: false,
        date: new Date('2026-11-17T00:00:00.000'),
        comment: null,
        merchant: { title: 'TTP ANYTIME', city: 'Almaty', country: 'Kazakhstan', mcc: null, location: null, category: null },
        movements: [{ id: 'a82ceba936d0', account: { id: 'KZ00000B000000002KZT' }, invoice: null, sum: -2170.36, fee: 0 }]
      },
      {
        hold: false,
        date: new Date('2026-11-17T00:00:00.000'),
        comment: null,
        merchant: { title: 'Возврат', city: null, country: null, mcc: null, location: null, category: null },
        movements: [{ id: '911eb044f18b', account: { id: 'KZ00000B000000002KZT' }, invoice: null, sum: 2170.36, fee: 0 }]
      }
    ]
  }

  const originalZenMoney = global.ZenMoney
  jest.useFakeTimers({ doNotFake: ['performance'], now: new Date('2026-11-29T12:00:00.000Z') })
  global.ZenMoney = {
    getData: (key: string) => key === 'cashbackSettings' ? { version: 1, month: '2026-11', enabled: false, level: '', basePercent: '0', applePayPercent: '0', qrPercent: '0' } : undefined,
    setData: jest.fn(),
    saveData: jest.fn()
  } as unknown as typeof ZenMoney

  try {
    const options = { preferences: { login: '', password: '' }, isInBackground: false }
    await expect(scrape({
      ...options, fromDate: new Date('2026-11-18T00:00:00.000'), toDate: new Date('2026-11-19T00:00:00.000'), isFirstRun: true
    })).resolves.toEqual(expected)
    await expect(scrape({
      ...options, fromDate: new Date('2026-11-15T00:00:00.000'), toDate: new Date('2026-11-16T00:00:00.000'), isFirstRun: false
    })).resolves.toEqual(expected)
  } finally {
    global.ZenMoney = originalZenMoney
    jest.useRealTimers()
  }
})
