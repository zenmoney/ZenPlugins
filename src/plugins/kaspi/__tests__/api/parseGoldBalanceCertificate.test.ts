import loanStatement from './goldBalanceCertificateLoan.json'
import statement from './goldBalanceCertificateWrapped.json'

const parsePdf = jest.fn()
jest.mock('../../../../common/pdfUtils', () => ({ parsePdf }))
const { parsePdfStatements, parseSinglePdfString } = jest.requireActual<typeof import('../../api')>('../../api')

// Complete PDF text from the 2026-11-30 Kaspi Gold import failure, with identifiers and names anonymized.
it('reads the account and all rows from the Kaspi Gold appendix, keeping details separate from wrapped operation labels', () => {
  assert(typeof statement === 'string', 'Expected statement text')
  const { account, transactions } = parseSinglePdfString(statement, 'certificate')

  expect(account).toEqual({
    balance: 0,
    id: 'KZ00000A000000000000',
    instrument: 'KZT',
    title: 'Kaspi Gold *1234',
    date: '2026-11-30T00:00:00.000',
    type: 'gold',
    startDate: null,
    startBalance: null,
    capitalization: null,
    endDate: null
  })
  expect(transactions.map(({ date, amount, description }) => [date.slice(0, 10), amount, description])).toEqual([
    ['2026-11-30', '- 34 000,00', 'На Kaspi Депозит'],
    ['2026-11-29', '+ 34 000,00', 'АНДРЕЙ Д., Halyk Bank'],
    ['2026-11-25', '- 6 689,56', 'На Kaspi Депозит'],
    ['2026-11-25', '- 10 507,00', 'Оплата Kaspi Red'],
    ['2026-11-25', '- 65 804,00', 'Оплата Kaspi Кредита'],
    ['2026-11-25', '+ 83 000,00', 'С Kaspi Депозита'],
    ['2026-11-23', '- 3 125,44', 'Комиссия за перевод на карту др. банка'],
    ['2026-11-23', '- 328 994,00', 'Артем П., Freedom Bank'],
    ['2026-11-23', '+ 331 785,00', 'С Kaspi Депозита'],
    ['2026-11-20', '- 2 350,00', 'Алихан Ö.'],
    ['2026-11-20', '+ 2 250,00', 'Амина С.'],
    ['2026-11-20', '- 120,00', 'Билет Avtobys. Оплата проезда'],
    ['2026-11-19', '- 120,00', 'Билет Onay. Оплата проезда'],
    ['2026-11-18', '- 10 000,00', 'Дамир А.'],
    ['2026-11-18', '+ 10 000,00', 'С Kaspi Депозита'],
    ['2026-11-18', '- 4 325,00', 'Услуги ЦОН'],
    ['2026-11-18', '+ 5 000,00', 'С Kaspi Депозита'],
    ['2026-11-18', '- 10 000,00', 'Данияр Б.'],
    ['2026-11-18', '+ 110,00', 'С Kaspi Депозита'],
    ['2026-11-18', '- 100,00', 'На Kaspi Депозит'],
    ['2026-11-18', '+ 9 742,00', 'С Kaspi Депозита'],
    ['2026-11-17', '- 495,00', 'TOO "KASPI MAGAZIN"'],
    ['2026-11-17', '- 29 632,00', 'В Магазине на Kaspi.kz'],
    ['2026-11-17', '+ 2 000,00', 'С Kaspi Депозита'],
    ['2026-11-16', '- 21 625,00', 'Штрафы по ИИН'],
    ['2026-11-16', '- 50 000,00', 'Банкомат Biznes tsentr'],
    ['2026-11-16', '+ 100 000,00', 'С Kaspi Депозита'],
    ['2026-11-12', '- 4 911,00', 'Kolesa.kz'],
    ['2026-11-12', '+ 4 911,00', 'С Kaspi Депозита'],
    ['2026-11-05', '- 30 000,00', 'На Kaspi Депозит'],
    ['2026-11-05', '+ 30 000,00', 'Ирина К.'],
    ['2026-11-05', '- 52 000,00', 'На Kaspi Депозит'],
    ['2026-11-04', '+ 52 000,00', 'Марат В., Bank CenterCredit'],
    ['2026-11-02', '- 30 000,00', 'На Kaspi Депозит'],
    ['2026-11-02', '+ 30 000,00', 'Сергей М.'],
    ['2026-10-30', '- 60 000,00', 'На Kaspi Депозит']
  ])
  expect(transactions[0].originString).toBe('30.11.26 - 34 000,00 ₸ Перевод на свой счет На Kaspi Депозит')
  expect(transactions[5].originString).toBe('25.11.26 + 83 000,00 ₸ Поступление со своего счета С Kaspi Депозита')
})

it('logs import metadata without exposing the account holder and identity number from the certificate', async () => {
  parsePdf.mockResolvedValue({ text: statement })
  const previousZenMoney = global.ZenMoney
  global.ZenMoney = {
    getData: jest.fn().mockReturnValue(false),
    pickDocuments: jest.fn().mockResolvedValue([new Blob(['pdf'], { type: 'application/pdf' })])
  } as unknown as typeof ZenMoney
  const log = jest.spyOn(console, 'log').mockImplementation(() => {})
  try {
    await parsePdfStatements()
    expect(log.mock.calls).toEqual([
      ['Parsed Kaspi statement', { type: 'gold', transactions: 36 }]
    ])
  } finally {
    log.mockRestore()
    global.ZenMoney = previousZenMoney
  }
})

it('separates a wrapped loan credit label from the transaction details', () => {
  // Complete PDF text from report 244421, build 291, with personal identifiers replaced.
  assert(typeof loanStatement === 'string', 'Expected statement text')
  const { transactions } = parseSinglePdfString(loanStatement, 'certificate')
  expect(transactions).toHaveLength(62)
  expect(transactions[2]).toEqual({
    hold: false,
    date: '2026-12-01T00:00:00.000',
    amount: '+ 30 000,00',
    originalAmount: null,
    description: 'Кредит Наличными',
    originString: '01.12.26 + 30 000,00 ₸ Зачисление кредита Кредит Наличными',
    statementUid: 'certificate'
  })
})
