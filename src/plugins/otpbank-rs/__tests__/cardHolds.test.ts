import fetchMock from 'fetch-mock'
import { AccountType } from '../../../types/zenmoney'
import { convertTransaction } from '../converters'
import { fetchProductTransactions } from '../fetchApi'
import { parseCardTurnover } from '../parsers'

// Sanitized GetCardTurnover reservation (RetailCardTurnoverPreviewMasterDetail-L) from the plugin's existing tests:
// a purchase from the EUR virtual card that the bank holds in RSD. The posted counterpart was not captured.
const heldInRsd = [
  '', '', '06.03.2026 00:00:00', 'EMIRATES',
  '01.01.1900 00:00:00', '1111*****1111', '530862918', '100', '', '', 'RSD',
  '', '', '', '', '', '', '', '', '', '', '', '', '0', '', '', '', '0', '', '1'
]
const turnover = [[[['', '', '', '978', '1111']], [heldInRsd]]]
const account = (instrument: string): Parameters<typeof convertTransaction>[1] => ({
  id: `virtual_1_${instrument}`,
  type: AccountType.ccard,
  title: 'Visa Virtual debit',
  instrument,
  balance: 0,
  syncIds: ['1']
})

describe('virtual card holds', () => {
  it.each([
    ['EUR', { sum: null, invoice: { sum: -100, instrument: 'RSD' } }],
    ['RSD', { sum: -100, invoice: null }]
  ])('returns an RSD hold on the %s account without mixing currencies', (instrument, amounts) => {
    expect(parseCardTurnover(turnover).map(transaction => convertTransaction(transaction, account(instrument)))).toEqual([{
      hold: true,
      date: new Date(2026, 2, 6),
      movements: [{
        id: `virtual_1_${instrument}_530862918`,
        account: { id: `virtual_1_${instrument}` },
        fee: 0,
        ...amounts
      }],
      merchant: { title: 'EMIRATES', country: null, city: null, mcc: null, location: null },
      comment: null
    }])
  })
})

describe('virtual card history period', () => {
  const url = 'https://ebank.otpbanka.rs/RetailV4/Protected/Services/DataService.svc/GetCardTurnover'
  beforeEach(() => {
    global.ZenMoney = { getData: jest.fn().mockReturnValue(''), setData: jest.fn(), saveData: jest.fn() } as unknown as typeof ZenMoney
  })
  afterEach(() => { fetchMock.restore() })

  it('splits a long period without gaps, because the bank rejects it with Err_95400', async () => {
    fetchMock.post(url, { status: 200, body: [] })
    await fetchProductTransactions(
      { login: 'fixture-user', auth: { cookieHeader: '' } },
      { id: '1', source: 'cardTurnover', primaryCardId: '1111', productCodeCore: '9', currencyCodeNumeric: '978' },
      'EUR',
      new Date(2026, 4, 1),
      new Date(2027, 0, 1, 15)
    )
    const periods = fetchMock.calls(url).map(([, options]) => {
      const { filterParam } = JSON.parse(options?.body as unknown as string) as { filterParam: { FromDate: string, ToDate: string } }
      return [filterParam.FromDate, filterParam.ToDate]
    })
    expect(periods).toEqual([
      ['01.05.2026', '01.08.2026'],
      ['01.08.2026', '01.11.2026'],
      ['01.11.2026', '01.01.2027']
    ])
  })
})
