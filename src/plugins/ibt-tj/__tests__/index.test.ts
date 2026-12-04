import * as fs from 'fs'
import * as path from 'path'
import { AccountType } from '../../../types/zenmoney'

// The PDF text layer is replaced by the extracted statement text; the source PDF is not public
jest.mock('../../../common/pdfUtils', () => ({ parsePdf: jest.fn() }))
const pdfUtils = jest.requireMock<jest.Mocked<typeof import('../../../common/pdfUtils')>>('../../../common/pdfUtils')
const { scrape } = jest.requireActual<typeof import('../index')>('../index')

// Complete anonymized IBT24 statement text; see parser/parseStatement.test.ts for its provenance
const STATEMENT_TEXT = fs.readFileSync(path.join(__dirname, 'fixtures/statement-usd-2026-11.txt'), 'utf8')
// Same account: 04.11.2026–05.12.2026 (overlaps the statement above) and 01.08.2026–01.09.2026
const OVERLAPPING_STATEMENT_TEXT = fs.readFileSync(path.join(__dirname, 'fixtures/statement-usd-2026-11-12.txt'), 'utf8')
const EARLIER_STATEMENT_TEXT = fs.readFileSync(path.join(__dirname, 'fixtures/statement-usd-2026-08.txt'), 'utf8')
// 01.07.2026–01.08.2026, with a top-up from a Russian bank app
const TOP_UP_STATEMENT_TEXT = fs.readFileSync(path.join(__dirname, 'fixtures/statement-usd-2026-07.txt'), 'utf8')
// 01.06.2026–01.07.2026, with a transfer from the own current account
const OWN_TRANSFER_STATEMENT_TEXT = fs.readFileSync(path.join(__dirname, 'fixtures/statement-usd-2026-06.txt'), 'utf8')
// 01.07.2025–01.04.2026, 38 pages: cash withdrawals, exchange records, bank app payments and transfers
const NINE_MONTH_STATEMENT_TEXT = fs.readFileSync(path.join(__dirname, 'fixtures/statement-usd-2025-07-2026-03.txt'), 'utf8')
const PDF_FILE = { type: 'application/pdf' } as unknown as Blob

const EXPECTED_ACCOUNT = {
  id: '20228840000000000001',
  type: AccountType.ccard,
  title: 'IBT USD',
  instrument: 'USD',
  syncIds: ['20228840000000000001', '4126***0000'],
  balance: 17570.44
}

let pickDocuments: jest.Mock
let isAccountSkipped: jest.Mock

beforeEach(() => {
  pickDocuments = jest.fn(async () => [PDF_FILE])
  isAccountSkipped = jest.fn(() => false)
  global.ZenMoney = { locale: 'en', pickDocuments, isAccountSkipped } as unknown as typeof ZenMoney
  pdfUtils.parsePdf.mockResolvedValue({ text: STATEMENT_TEXT })
})

describe('scrape', () => {
  it('imports the whole selected statement regardless of the requested interval and first run', async () => {
    const result = await scrape({
      preferences: { startDate: '2030-01-01T00:00:00.000Z' },
      fromDate: new Date(2030, 0, 1),
      toDate: new Date(2030, 0, 2),
      isFirstRun: true,
      isInBackground: false
    })

    expect(ZenMoney.locale).toBe('ru')
    expect(result.accounts).toEqual([EXPECTED_ACCOUNT])
    expect(result.transactions).toHaveLength(92)
  })

  it('does not duplicate operations when the same statement is selected twice', async () => {
    pickDocuments.mockResolvedValue([PDF_FILE, PDF_FILE])

    const result = await scrape({
      preferences: { startDate: '2024-01-01T00:00:00.000Z' },
      fromDate: new Date(2024, 0, 1),
      isFirstRun: false,
      isInBackground: false
    })

    expect(result.accounts).toEqual([EXPECTED_ACCOUNT])
    expect(result.transactions).toHaveLength(92)
    expect(new Set(result.transactions.map(transaction => transaction.movements[0].id)).size).toBe(92)
  })

  it('merges overlapping statements without duplicating the shared operations', async () => {
    pickDocuments.mockResolvedValue([PDF_FILE, PDF_FILE])
    pdfUtils.parsePdf
      .mockResolvedValueOnce({ text: OVERLAPPING_STATEMENT_TEXT })
      .mockResolvedValueOnce({ text: STATEMENT_TEXT })

    const result = await scrape({
      preferences: { startDate: '2024-01-01T00:00:00.000Z' },
      fromDate: new Date(2024, 0, 1),
      isFirstRun: false,
      isInBackground: false
    })

    // 90 operations are in both statements; the 2 operations processed on 03.11.2026 are only in the earlier one
    expect(result.accounts).toEqual([EXPECTED_ACCOUNT])
    expect(result.transactions).toHaveLength(92)
    expect(new Set(result.transactions.map(transaction => transaction.movements[0].id)).size).toBe(92)
  })

  it.each([
    ['latest statement first', [STATEMENT_TEXT, EARLIER_STATEMENT_TEXT]],
    ['latest statement last', [EARLIER_STATEMENT_TEXT, STATEMENT_TEXT]]
  ])('takes the balance from the statement with the latest period end, %s', async (_name, texts) => {
    pickDocuments.mockResolvedValue(texts.map(() => PDF_FILE))
    for (const text of texts) {
      pdfUtils.parsePdf.mockResolvedValueOnce({ text })
    }

    const result = await scrape({
      preferences: { startDate: '2024-01-01T00:00:00.000Z' },
      fromDate: new Date(2024, 0, 1),
      isFirstRun: false,
      isInBackground: false
    })

    // Closing balance of 04.12.2026, not 4161.75 of 01.09.2026
    expect(result.accounts).toEqual([EXPECTED_ACCOUNT])
    expect(result.transactions).toHaveLength(92 + 54)
    expect(result.transactions[0].date).toEqual(new Date(2026, 6, 31, 1, 36, 7))
    expect(result.transactions[result.transactions.length - 1].date).toEqual(new Date(2026, 11, 1, 20, 55, 14))
  })

  it('imports a nine-month statement together with the later ones, without its exchange records', async () => {
    const texts = [STATEMENT_TEXT, NINE_MONTH_STATEMENT_TEXT, OWN_TRANSFER_STATEMENT_TEXT, TOP_UP_STATEMENT_TEXT, EARLIER_STATEMENT_TEXT, OVERLAPPING_STATEMENT_TEXT]
    pickDocuments.mockResolvedValue(texts.map(() => PDF_FILE))
    for (const text of texts) {
      pdfUtils.parsePdf.mockResolvedValueOnce({ text })
    }

    const result = await scrape({
      preferences: { startDate: '2024-01-01T00:00:00.000Z' },
      fromDate: new Date(2024, 0, 1),
      isFirstRun: false,
      isInBackground: false
    })

    // 652 rows of the nine-month statement less 14 exchange records, then June, July, August and November
    expect(result.accounts).toEqual([EXPECTED_ACCOUNT])
    expect(result.transactions).toHaveLength(638 + 67 + 69 + 54 + 92)
    expect(result.transactions[0].date).toEqual(new Date(2025, 6, 1, 8, 0, 14))
  })

  it('keeps a skipped account and omits its operations', async () => {
    isAccountSkipped.mockImplementation((id: string) => id === '20228840000000000001')

    const result = await scrape({
      preferences: { startDate: '2024-01-01T00:00:00.000Z' },
      fromDate: new Date(2024, 0, 1),
      isFirstRun: false,
      isInBackground: false
    })

    expect(result).toEqual({ accounts: [EXPECTED_ACCOUNT], transactions: [] })
  })
})
