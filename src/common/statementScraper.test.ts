import type { ParseDocument, ParsedDocument } from '../documentParsers'
import { TemporaryError, UserInteractionError } from '../errors'
import type { ParseStatements, StatementData } from '../statementParsers'
import { AccountType, type Movement, type ScrapeFunc, type Transaction } from '../types/zenmoney'
import { createStatementScraper, type StatementGuide } from './statementScraper'

const manifest = {
  id: 'statement-example',
  institutionId: '1',
  countryCodes: [],
  capabilities: { parseStatements: { mimeTypes: { 'application/pdf': ['pdf-text'] } } }
} as const

const args = { fromDate: new Date('2026-06-01'), preferences: {}, isFirstRun: true, isInBackground: false }
const file = new Blob(['one'], { type: 'application/pdf' })
const data: StatementData = {
  accounts: [{ id: 'one', type: AccountType.checking, title: 'One', instrument: 'USD', syncIds: ['one'] }],
  transactions: []
}

// Model the legacy host and parser boundaries without interpreting any bank data.
function setup (options: { howTo?: string | StatementGuide, callbackUrl?: string, guideError?: Error } = {}): {
  scrape: ScrapeFunc<unknown>
  pickDocuments: jest.Mock<Promise<Blob[]>, []>
  guides: string[]
  parseDocument: jest.MockedFunction<ParseDocument<ParsedDocument<'pdf-text'>>>
  parseStatements: jest.MockedFunction<ParseStatements<typeof manifest>>
  skipped: Set<string>
  state: Map<string, unknown>
} {
  const { howTo = 'example', callbackUrl = 'https://api.zenmoney.app/plugins/example/callback/', guideError } = options
  const state = new Map<string, unknown>()
  const pickDocuments = jest.fn(async () => [file])
  const guides: string[] = []
  const openWebView = (
    url: string, headers: unknown,
    intercept: (request: { url: string }, done: (error: unknown, result: boolean) => void) => boolean | undefined,
    done: (error: unknown, result: boolean) => void
  ): void => {
    guides.push(url)
    if (guideError != null) {
      done(guideError, false)
      return
    }
    // If the navigation was allowed, the user closes the guide without completing it.
    if (intercept({ url: callbackUrl }, done) !== true) done(null, false)
  }
  const skipped = new Set<string>()
  global.ZenMoney = {
    getData: (key: string) => state.get(key),
    setData: (key: string, value: unknown) => state.set(key, value),
    saveData: jest.fn(),
    openWebView,
    pickDocuments,
    isAccountSkipped: (id: string) => skipped.has(id)
  } as unknown as typeof ZenMoney
  const parseDocument: jest.MockedFunction<ParseDocument<ParsedDocument<'pdf-text'>>> = jest.fn(
    async ({ blob }) => ({ documentParserId: 'pdf-text' as const, text: await blob.text() })
  )
  const parseStatements: jest.MockedFunction<ParseStatements<typeof manifest>> = jest.fn(async ({ documents }) => ({
    fileDecisions: documents.map(({ fileId }) => ({ fileId, status: 'handled' as const })),
    statementData: data
  }))
  const scrape = createStatementScraper({
    manifest,
    parseDocument,
    parseStatements,
    howTo,
    locale: 'en',
    emptySelection: 'Select a file',
    unrecognizedFile: 'Unsupported statement'
  })
  return { scrape, pickDocuments, guides, parseDocument, parseStatements, skipped, state }
}

describe('[model] legacy statement scrape', () => {
  const originalHost = global.ZenMoney
  afterEach(() => { global.ZenMoney = originalHost })

  it('requires foreground interaction before opening either the guide or the picker', async () => {
    const { scrape, guides, pickDocuments } = setup()
    await expect(scrape({ ...args, isInBackground: true })).rejects.toBeInstanceOf(UserInteractionError)
    expect(guides).toEqual([])
    expect(pickDocuments).not.toHaveBeenCalled()
  })

  it('remembers the completed guide even if the user cancels the picker', async () => {
    const { scrape, guides, pickDocuments, parseDocument, state } = setup()
    pickDocuments.mockResolvedValueOnce([])
    await expect(scrape(args)).rejects.toMatchObject({ message: 'Select a file' })
    expect(global.ZenMoney.locale).toBe('en')
    expect(state.get('showHowTo')).toBe(false)
    expect(parseDocument).not.toHaveBeenCalled()
    await scrape(args)
    expect(guides).toEqual(['https://api.zenmoney.app/plugins/example/how-to/'])
  })

  it.each([
    ['app://statement/ready', false],
    ['https://api.zenmoney.app/plugins/example/callback/', undefined]
  ] as const)('uses the custom guide and checks its own callback for %s', async (callbackUrl, expectedShowHowTo) => {
    const { scrape, guides, state } = setup({
      howTo: { url: 'https://help.example.org/import', isCallback: url => url === 'app://statement/ready' },
      callbackUrl
    })
    await expect(scrape(args)).resolves.toBe(data)
    expect(guides).toEqual(['https://help.example.org/import'])
    expect(state.get('showHowTo')).toBe(expectedShowHowTo)
  })

  it('opens the picker after the guide is dismissed without marking it as completed', async () => {
    // Eubank build 160, report 270453. The native host rejects the optional guide on close.
    const { scrape, pickDocuments, state } = setup({ guideError: new Error('[WVE] WebView is closed') })
    await expect(scrape(args)).resolves.toBe(data)
    expect(pickDocuments).toHaveBeenCalledTimes(1)
    expect(state.has('showHowTo')).toBe(false)
  })

  it('propagates an unexpected guide error before file selection', async () => {
    const failure = new Error('[WVE] Failed to load guide')
    const { scrape, pickDocuments } = setup({ guideError: failure })
    await expect(scrape(args)).rejects.toBe(failure)
    expect(pickDocuments).not.toHaveBeenCalled()
  })

  it('reads files sequentially and sends one ordered batch, including files without a MIME type', async () => {
    const { scrape, pickDocuments, parseDocument, parseStatements } = setup()
    pickDocuments.mockResolvedValue([file, new Blob(['two'])])
    let firstComplete = false
    parseDocument.mockImplementationOnce(async () => {
      await Promise.resolve()
      firstComplete = true
      return { documentParserId: 'pdf-text', text: 'first' }
    }).mockImplementationOnce(async ({ blob }) => {
      expect(firstComplete).toBe(true)
      expect(blob.type).toBe('application/pdf')
      return { documentParserId: 'pdf-text', text: await blob.text() }
    })
    await expect(scrape(args)).resolves.toBe(data)
    expect(pickDocuments).toHaveBeenCalledWith(['application/pdf'], true)
    expect(parseStatements).toHaveBeenCalledTimes(1)
    const [{ documents }] = parseStatements.mock.calls[0]
    expect(documents[0].blob).toBe(file)
    expect(documents.map(d => d.parsedContent.text)).toEqual(['first', 'two'])
    expect(new Set(documents.map(d => d.fileId)).size).toBe(2)
  })

  it('rejects an unsupported document before running the bank parser', async () => {
    const { scrape, parseDocument, parseStatements } = setup()
    parseDocument.mockResolvedValue(null)
    await expect(scrape(args)).rejects.toBeInstanceOf(TemporaryError)
    expect(parseStatements).not.toHaveBeenCalled()
  })

  it('never returns the handled subset when another file was declined', async () => {
    const { scrape, pickDocuments, parseStatements } = setup()
    pickDocuments.mockResolvedValue([file, file])
    parseStatements.mockImplementation(async ({ documents }) => ({
      fileDecisions: [
        { fileId: documents[0].fileId, status: 'handled' },
        { fileId: documents[1].fileId, status: 'notApplicable' }
      ],
      statementData: data
    }))
    await expect(scrape(args)).rejects.toMatchObject({ message: 'Unsupported statement' })
  })

  it('keeps an incomplete response and an unexpected parser failure reportable', async () => {
    const { scrape, parseStatements } = setup()
    const failure = new Error('Parser failed')
    parseStatements.mockResolvedValueOnce({ fileDecisions: [], statementData: data }).mockRejectedValueOnce(failure)
    await expect(scrape(args)).rejects.toThrow('Incomplete statement parser result')
    await expect(scrape(args)).rejects.toBe(failure)
  })

  it('retains skipped accounts and transfers involving an included account even before the start date', async () => {
    const { scrape, parseStatements, skipped } = setup()
    skipped.add('two')
    const movement: Movement = { id: null, account: { id: 'two' }, sum: -10, fee: 0, invoice: null }
    const expense: Transaction = { date: new Date('2026-01-01'), movements: [movement], hold: null, merchant: null, comment: null }
    const transfer: Transaction = { ...expense, movements: [movement, { ...movement, account: { id: 'one' }, sum: 10 }] }
    const accounts = [...data.accounts, { ...data.accounts[0], id: 'two', syncIds: ['two'] }]
    parseStatements.mockImplementation(async ({ documents }) => ({
      fileDecisions: [{ fileId: documents[0].fileId, status: 'handled' }],
      statementData: { accounts, transactions: [expense, transfer] }
    }))
    await expect(scrape(args)).resolves.toEqual({ accounts, transactions: [transfer] })
  })
})
