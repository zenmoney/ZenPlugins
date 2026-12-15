import * as fs from 'fs'
import * as path from 'path'
import { TemporaryError, UserInteractionError } from '../../../errors'
import { AccountType } from '../../../types/zenmoney'

// Only PDF extraction is mocked. The source PDF is private.
jest.mock('../../../common/pdfUtils', () => ({ parsePdf: jest.fn() }))
const pdfUtils = jest.requireMock<jest.Mocked<typeof import('../../../common/pdfUtils')>>('../../../common/pdfUtils')
const { scrape } = jest.requireActual<typeof import('../index')>('../index')

// Complete anonymized IBT24 USD statement, 03.11.2026–04.12.2026, extracted with parsePdf.
const statementText = fs.readFileSync(path.join(__dirname, '../../../statementParsers/statement-ibt-tj/__tests__/fixtures/statement-usd-2026-11.txt'), 'utf8')
const pdf = new Blob([], { type: 'application/pdf' })
const args = {
  preferences: { startDate: '2030-01-01T00:00:00.000Z' },
  fromDate: new Date(2030, 0, 1),
  toDate: new Date(2030, 0, 2),
  isFirstRun: true,
  isInBackground: false
}
const expectedAccount = {
  id: '20228840000000000001',
  type: AccountType.ccard,
  title: 'IBT USD',
  instrument: 'USD',
  syncIds: ['20228840000000000001', '4126***0000'],
  balance: 17570.44
}

describe('IBT24 statement scrape', () => {
  const originalHost = global.ZenMoney
  const pickDocuments = jest.fn()
  const isAccountSkipped = jest.fn()

  beforeEach(() => {
    pickDocuments.mockReset().mockResolvedValue([pdf])
    isAccountSkipped.mockReset().mockReturnValue(false)
    global.ZenMoney = { locale: 'en', pickDocuments, isAccountSkipped } as unknown as typeof ZenMoney
    pdfUtils.parsePdf.mockReset().mockResolvedValue({ text: statementText })
  })

  afterEach(() => { global.ZenMoney = originalHost })

  it('imports the whole statement once on the first run even if a duplicate has no MIME type', async () => {
    pickDocuments.mockResolvedValue([pdf, new Blob([])])
    const result = await scrape(args)

    expect(ZenMoney.locale).toBe('ru')
    expect(pickDocuments).toHaveBeenCalledWith(['application/pdf'], true)
    expect(pdfUtils.parsePdf).toHaveBeenCalledTimes(2)
    expect(result.accounts).toEqual([expectedAccount])
    expect(result.transactions).toHaveLength(92)
    expect(new Set(result.transactions.map(transaction => transaction.movements[0].id)).size).toBe(92)
  })

  it('keeps a skipped account and omits its operations', async () => {
    isAccountSkipped.mockImplementation((id: string) => id === '20228840000000000001')
    await expect(scrape({ ...args, isFirstRun: false })).resolves.toEqual({ accounts: [expectedAccount], transactions: [] })
  })

  it('rejects a mixed selection without passing the non-PDF file to the PDF reader', async () => {
    pickDocuments.mockResolvedValue([pdf, new Blob([], { type: 'image/jpeg' })])
    await expect(scrape(args)).rejects.toBeInstanceOf(TemporaryError)
    expect(pdfUtils.parsePdf).toHaveBeenCalledTimes(1)
    expect(pdfUtils.parsePdf).toHaveBeenCalledWith(pdf)
  })

  // These checks exercise the picker and reader boundaries independently of the bank format.
  describe('[model] required PDF selection', () => {
    it('does not open the picker in the background', async () => {
      await expect(scrape({ ...args, isInBackground: true })).rejects.toBeInstanceOf(UserInteractionError)
      expect(pickDocuments).not.toHaveBeenCalled()
    })

    it('requests a file when the selection is empty', async () => {
      pickDocuments.mockResolvedValue([])
      await expect(scrape(args)).rejects.toMatchObject({ message: 'Выберите PDF-файл выписки IBT24, чтобы импортировать операции.' })
      expect(pdfUtils.parsePdf).not.toHaveBeenCalled()
    })

    it('reports an unrelated PDF as a selection error', async () => {
      pdfUtils.parsePdf.mockResolvedValue({ text: 'Unrelated document\nPage 1' })
      const error: unknown = await scrape(args).catch((error: unknown) => error)
      expect(error).toBeInstanceOf(TemporaryError)
      expect(error).toMatchObject({
        message: 'Выбранный файл не является выпиской IBT. Сформируйте выписку по счёту в приложении IBT24 и выберите её PDF-файл.'
      })
    })

    it('propagates a PDF reading failure unchanged', async () => {
      const failure = new Error('Invalid PDF structure')
      pdfUtils.parsePdf.mockRejectedValue(failure)
      await expect(scrape(args)).rejects.toBe(failure)
    })
  })
})
