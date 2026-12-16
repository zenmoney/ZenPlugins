import { AccountType, AccountOrCard, ScrapeFunc } from '../../../../types/zenmoney'
import { UserInteractionError, TemporaryError } from '../../../../errors'
import { assertCashbackPayload } from '../../../../common/cashback/validate'

jest.mock('../../../../documentParsers/pdf-text', () => ({
  parseDocument: jest.fn(async () => ({ documentParserId: 'pdf-text', text: '' }))
}))
jest.mock('../../../../statementParsers/parseBatch', () => ({ parseBatch: jest.fn() }))
jest.mock('../../../../common/ui', () => ({ ui: { readLine: jest.fn(), pickDocuments: jest.fn(), alert: jest.fn() } }))

const { scrape } = jest.requireActual<typeof import('../../index')>('../../index')
const { parseBatch } = jest.requireMock<jest.Mocked<typeof import('../../../../statementParsers/parseBatch')>>('../../../../statementParsers/parseBatch')
const { ui } = jest.requireMock<{ ui: jest.Mocked<typeof import('../../../../common/ui').ui> }>('../../../../common/ui')

// Domain objects model orchestration only; no PDF parsing or bank response is simulated.
const card: AccountOrCard = { id: 'card-1', type: AccountType.ccard, title: 'Card', instrument: 'KZT', syncIds: ['card-1'], balance: 10 }
const args: Parameters<ScrapeFunc<Record<string, never>>>[0] = { preferences: {}, fromDate: new Date('2026-01-01'), toDate: undefined, isFirstRun: false, isInBackground: false }
const originalZenMoney = global.ZenMoney
let state: Record<string, unknown>

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['performance'], now: new Date('2026-11-03T09:00:00Z') })
  jest.clearAllMocks()
  ui.readLine.mockReset()
  state = { showHowTo: false }
  global.ZenMoney = {
    getData: jest.fn((key: string) => state[key]),
    setData: jest.fn((key: string, value: unknown) => { state[key] = value }),
    isAccountSkipped: () => false,
    saveData: jest.fn()
  } as unknown as typeof ZenMoney
  ui.pickDocuments.mockResolvedValue([new Blob(['file'], { type: 'application/pdf' })])
  parseBatch.mockResolvedValue({
    fileDecisions: [{ fileId: '0', status: 'handled' }],
    statementData: { accounts: [card], transactions: [] }
  })
})

afterEach(() => {
  jest.useRealTimers()
  global.ZenMoney = originalZenMoney
})

describe('[model] monthly cashback workflow', () => {
  it('saves the level after one prompt and reuses it on a repeated PDF import', async () => {
    jest.mocked(ui.readLine).mockResolvedValueOnce('3')
    const first = await scrape({ ...args, preferences: { login: '', password: '' } })
    assertCashbackPayload(first.cashbacks)
    expect(first.cashbacks.cashbacks[0].reward).toEqual({ type: 'percent', value: '3', unit: 'PERCENT' })
    expect(ui.readLine).toHaveBeenCalledTimes(1)
    expect(state.cashbackSettings).toEqual({ version: 1, month: '2026-11', enabled: true, level: 'Gold', basePercent: '3', applePayPercent: '1.5', qrPercent: '2' })
    expect(ZenMoney.locale).toBe('ru')
    jest.mocked(ui.readLine).mockClear()
    const repeated = await scrape({ ...args, preferences: { login: '', password: '' } })
    expect(repeated).toEqual(first)
    expect(ui.readLine).not.toHaveBeenCalled()
  })

  it('does not save settings or return a partial import after cancellation', async () => {
    jest.mocked(ui.readLine).mockResolvedValueOnce(null)
    await expect(scrape({ ...args, preferences: { login: '', password: '' } })).rejects.toBeInstanceOf(TemporaryError)
    expect(state.cashbackSettings).toBeUndefined()
  })

  it('does not open a wizard for a non-card domain account', async () => {
    parseBatch.mockResolvedValue({
      fileDecisions: [{ fileId: '0', status: 'handled' }],
      statementData: { accounts: [{ ...card, type: AccountType.checking }], transactions: [] }
    })
    const result = await scrape({ ...args, preferences: { login: '', password: '' } })
    expect(result).toEqual({ accounts: [{ ...card, type: AccountType.checking }], transactions: [] })
    expect(ui.readLine).not.toHaveBeenCalled()
  })

  it('imports a card without configuring cashbacks when cashback loading is disabled', async () => {
    // The saved switch takes precedence over a request to reconfigure cashbacks.
    const result = await scrape({
      ...args,
      preferences: { login: '', password: '', shouldScrapeCashbacks: false, reconfigureCashbacks: true }
    })
    expect(result).toEqual({ accounts: [card], transactions: [] })
    expect(ui.readLine).not.toHaveBeenCalled()
    expect(state.cashbackSettings).toBeUndefined()
  })

  it('guards background UI even when the previous level has expired', async () => {
    state.cashbackSettings = { version: 1, month: '2026-10', enabled: true, level: 'Gold', basePercent: '3', applePayPercent: '0', qrPercent: '2' }
    await expect(scrape({ ...args, isInBackground: true, preferences: { login: '', password: '' } })).rejects.toBeInstanceOf(UserInteractionError)
    expect(ui.pickDocuments).not.toHaveBeenCalled()
    expect(ui.readLine).not.toHaveBeenCalled()
  })

  it('skips the level prompt when a mixed selection will fail the single-bank import', async () => {
    ui.pickDocuments.mockResolvedValueOnce([new Blob(['first']), new Blob(['second'])])
    parseBatch.mockResolvedValueOnce({
      fileDecisions: [{ fileId: '0', status: 'handled' }, { fileId: '1', status: 'notApplicable' }],
      statementData: { accounts: [card], transactions: [] }
    })
    await expect(scrape({ ...args, preferences: { login: '', password: '' } })).rejects.toBeInstanceOf(TemporaryError)
    expect(ui.readLine).not.toHaveBeenCalled()
    expect(state.cashbackSettings).toBeUndefined()
  })

  it('accepts a card statement larger than one megabyte when the PDF reader succeeds', async () => {
    ui.pickDocuments.mockResolvedValueOnce([new Blob([new Uint8Array(1024 * 1024)], { type: 'application/pdf' })])
    ui.readLine.mockResolvedValueOnce('3')
    const result = await scrape({ ...args, preferences: { login: '', password: '' } })
    expect(result.accounts).toEqual([card])
    assertCashbackPayload(result.cashbacks)
  })

  it('does not turn a statement parsing failure into a successful cashback-only import', async () => {
    const error = new Error('Statement parsing failed')
    parseBatch.mockRejectedValueOnce(error)
    await expect(scrape({ ...args, preferences: { login: '', password: '' } })).rejects.toBe(error)
    expect(ui.readLine).not.toHaveBeenCalled()
    expect(state.cashbackSettings).toBeUndefined()
  })

  it('allows explicit reconfiguration in the same month', async () => {
    state.cashbackSettings = { version: 1, month: '2026-11', enabled: false, level: '', basePercent: '0', applePayPercent: '0', qrPercent: '0' }
    jest.mocked(ui.readLine).mockResolvedValueOnce('3')
    const result = await scrape({ ...args, preferences: { login: '', password: '', reconfigureCashbacks: true } })
    assertCashbackPayload(result.cashbacks)
    expect(state.cashbackSettings).toEqual({ version: 1, month: '2026-11', enabled: true, level: 'Gold', basePercent: '3', applePayPercent: '1.5', qrPercent: '2' })
  })

  it('keeps the previous level if the user cancels reconfiguration', async () => {
    const preferences = { login: '', password: '' }
    ui.readLine.mockResolvedValueOnce('3').mockResolvedValueOnce(null)
    const first = await scrape({ ...args, preferences })
    assertCashbackPayload(first.cashbacks)
    await expect(scrape({ ...args, preferences: { ...preferences, reconfigureCashbacks: true } })).rejects.toBeInstanceOf(TemporaryError)
    await expect(scrape({ ...args, preferences })).resolves.toEqual(first)
    expect(ui.readLine).toHaveBeenCalledTimes(2)
  })
})
