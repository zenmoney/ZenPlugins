import * as fs from 'fs'
import * as path from 'path'
import { TemporaryError, UserInteractionError } from '../../../../errors'

jest.mock('../../../../common/pdfUtils', () => ({ parsePdf: jest.fn() }))
jest.mock('../../../../common/ui', () => ({ ui: { pickDocuments: jest.fn() } }))

const { scrape }: typeof import('../../index') = jest.requireActual('../../index')
const { parsePdf }: typeof import('../../../../common/pdfUtils') = jest.requireMock('../../../../common/pdfUtils')
const { ui }: typeof import('../../../../common/ui') = jest.requireMock('../../../../common/ui')

// Source: sanitized Yettel Bank PDF statement for 01.11.2026 - 30.11.2026, see parser.test.ts.
const text = fs.readFileSync(path.join(__dirname, 'yettel-statement.txt'), 'utf-8')
const blob = { arrayBuffer: async () => new ArrayBuffer(0) }
const pickDocuments = ui.pickDocuments as jest.Mock
const parse = parsePdf as jest.Mock
const skipped = new Set<string>()

const args = {
  preferences: { source: 'pdf' as const },
  // A first-run style interval that would cut the statement if it were applied
  fromDate: new Date('2026-11-25T00:00:00'),
  toDate: new Date('2026-11-30T00:00:00'),
  isFirstRun: true,
  isInBackground: false
}

beforeEach(() => {
  skipped.clear()
  pickDocuments.mockReset()
  parse.mockReset()
  Object.assign(global, { ZenMoney: { locale: '', isAccountSkipped: (id: string) => skipped.has(id) } })
})

describe('scrape with PDF statements', () => {
  it('imports the whole selected statement regardless of the scrape dates', async () => {
    pickDocuments.mockResolvedValue([blob])
    parse.mockResolvedValue({ text })
    const result = await scrape(args)
    expect(pickDocuments).toHaveBeenCalledWith({ mimeTypes: ['application/pdf'], allowMultipleSelection: true })
    expect(result.accounts.map(account => account.id)).toEqual([
      '115000000000000001-RSD',
      '115000000000000001-EUR',
      '9110000000001-RSD',
      '9211000000002-RSD',
      '9130000000003-EUR'
    ])
    expect(result.transactions).toHaveLength(56)
    expect(result.transactions.some(transaction => transaction.date < args.fromDate)).toBe(true)
  })

  it('keeps transfers touching an included account and drops operations of skipped accounts only', async () => {
    pickDocuments.mockResolvedValue([blob])
    parse.mockResolvedValue({ text })
    skipped.add('9110000000001-RSD')
    const result = await scrape(args)
    // The only operation affecting the skipped savings account alone is its interest row
    expect(result.transactions).toHaveLength(55)
    expect(result.transactions.map(transaction => transaction.movements.map(movement => movement.id))).toContainEqual(['87121343310001', '87121343310008'])
    expect(result.transactions.map(transaction => transaction.movements[0].id)).not.toContain('35988454661001')
  })

  it('fails without a selected file', async () => {
    pickDocuments.mockResolvedValue([])
    const failure = await scrape(args).then(() => null, (e: unknown) => e)
    expect(failure).toBeInstanceOf(TemporaryError)
    expect(failure).toMatchObject({ message: 'Select one or more Yettel Bank statement files in PDF format' })
  })

  it('fails the whole import when another selected file is not a Yettel statement', async () => {
    pickDocuments.mockResolvedValue([blob, blob])
    parse.mockResolvedValueOnce({ text }).mockResolvedValueOnce({ text: 'Statement of another bank' })
    const failure = await scrape(args).then(() => null, (e: unknown) => e)
    expect(failure).toBeInstanceOf(TemporaryError)
    expect(failure).toMatchObject({ message: 'This does not look like a Yettel Bank statement' })
  })

  // [model] A run without user interaction must propagate the host rejection instead of returning data
  it('propagates the host rejection of file selection in the background', async () => {
    pickDocuments.mockRejectedValue(new UserInteractionError())
    await expect(scrape({ ...args, isInBackground: true })).rejects.toBeInstanceOf(UserInteractionError)
    expect(parse).not.toHaveBeenCalled()
  })
})
