import { AccountType, type AccountOrCard } from '../../../../types/zenmoney'
import { assertCashbackPayload } from '../../../../common/cashback/validate'
import { TemporaryError, UserInteractionError } from '../../../../errors'
import { readCashbackSettings } from '../../cashback-api'

jest.mock('../../../parseBatch', () => ({ parseBatch: jest.fn() }))
const { parseBatch } = jest.requireMock<jest.Mocked<typeof import('../../../parseBatch')>>('../../../parseBatch')
const { createParser } = jest.requireActual<typeof import('../../parser')>('../../parser')
const parseWithSetup = createParser({ allowCashbackSetup: true })
const { parseStatements } = jest.requireActual<typeof import('../..')>('../..')

// Model the merged financial result and the connection-scoped host, without interpreting a bank document.
const card: AccountOrCard = { id: 'card-1', type: AccountType.ccard, title: 'Card', instrument: 'KZT', syncIds: ['card-1'] }
const originalHost = global.ZenMoney
const readLine = jest.fn<Promise<string | null>, [string]>()
const alert = jest.fn(async () => {})
const state = new Map<string, unknown>()
const blob = new Blob([], { type: 'application/pdf' })
const parsedContent = { documentParserId: 'pdf-text', text: '' } as const
const documents = [{ fileId: 'one', blob, parsedContent }, { fileId: 'other', blob, parsedContent }] as const
const fileDecisions = [{ fileId: 'one', status: 'handled' }, { fileId: 'other', status: 'notApplicable' }] as const

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['performance'], now: new Date('2026-10-31T19:00:00Z') })
  jest.clearAllMocks()
  state.clear()
  global.ZenMoney = {
    readLine,
    alert,
    getData: (key: string) => state.get(key),
    setData: (key: string, value: unknown) => state.set(key, value),
    saveData: jest.fn()
  } as unknown as typeof ZenMoney
  parseBatch.mockResolvedValue({ fileDecisions, statementData: { accounts: [card], transactions: [] } })
})

afterEach(() => {
  jest.useRealTimers()
  global.ZenMoney = originalHost
})

describe('[model] statement cashback setup', () => {
  it('imports without UI or storage changes when the current month has no saved level', async () => {
    // Standalone imports must not require a loyalty choice or record an implicit opt-out.
    const expected = { fileDecisions, statementData: { accounts: [card], transactions: [] } }
    await expect(parseStatements({ documents })).resolves.toEqual(expected)
    expect(state.has('cashbackSettings')).toBe(false)

    const expired = { version: 1, month: '2026-10', enabled: true, level: 'Gold', basePercent: '3', applePayPercent: '1.5', qrPercent: '2' }
    state.set('cashbackSettings', expired)
    await expect(parseStatements({ documents })).resolves.toEqual(expected)
    expect(state.get('cashbackSettings')).toEqual(expired)
    expect(readLine).not.toHaveBeenCalled()
    expect(ZenMoney.saveData).not.toHaveBeenCalled()
  })

  it.each([
    ['1', 'Standard', '1', '0.5'],
    ['2', 'Silver', '2', '1'],
    ['3', 'Gold', '3', '1.5'],
    ['4', 'Platinum', '4', '2']
  ])('uses the selected %s level for the handled cards and reuses it this month', async (choice, level, basePercent, applePayPercent) => {
    // The published rates are selected by number even when another document is declined.
    readLine.mockResolvedValueOnce(choice)
    const first = await parseWithSetup({ documents })
    expect(first.fileDecisions).toEqual(fileDecisions)
    const payload = first.statementData?.cashbacks
    assertCashbackPayload(payload)
    expect(payload.cashbacks[0].reward).toEqual({ type: 'percent', value: basePercent, unit: 'PERCENT' })
    expect(global.ZenMoney.locale).toBe('ru')
    expect(readLine.mock.calls[0][0]).toContain('Выберите уровень лояльности Freedom на 2026-11')
    expect(state.get('cashbackSettings')).toEqual({
      version: 1, month: '2026-11', enabled: true, level, basePercent, applePayPercent, qrPercent: '2'
    })
    expect(ZenMoney.saveData).toHaveBeenCalledTimes(1)
    await expect(parseStatements({ documents })).resolves.toEqual(first)
    expect(readLine).toHaveBeenCalledTimes(1)
  })

  it('remembers a monthly opt-out without clearing rewards and asks again next month', async () => {
    readLine.mockResolvedValueOnce('0').mockResolvedValueOnce('2')
    const first = await parseWithSetup({ documents })
    expect(first.statementData).toEqual({ accounts: [card], transactions: [] })
    await expect(parseWithSetup({ documents })).resolves.toEqual(first)
    expect(readLine).toHaveBeenCalledTimes(1)
    jest.setSystemTime(new Date('2026-11-30T19:00:00Z'))
    const next = await parseWithSetup({ documents })
    assertCashbackPayload(next.statementData?.cashbacks)
    expect(readLine).toHaveBeenCalledTimes(2)
    expect(readLine.mock.calls[1][0]).toContain('2026-12')
    expect(state.get('cashbackSettings')).toMatchObject({ month: '2026-12', level: 'Silver' })
  })

  it('retries invalid input and stops on cancellation without storing a selection', async () => {
    readLine.mockResolvedValueOnce('5').mockResolvedValueOnce(null)
    await expect(parseWithSetup({ documents })).rejects.toBeInstanceOf(TemporaryError)
    expect(alert).toHaveBeenCalledWith('Введите номер одного из предложенных вариантов.')
    expect(readLine).toHaveBeenCalledTimes(2)
    expect(state.has('cashbackSettings')).toBe(false)
  })

  it('propagates unavailable UI without guessing a level or skipping the prompt for the month', async () => {
    const error = new UserInteractionError()
    readLine.mockRejectedValueOnce(error)
    await expect(parseWithSetup({ documents })).rejects.toBe(error)
    expect(state.has('cashbackSettings')).toBe(false)
  })

  it('migrates saved settings by dropping fuel overrides and adding the QR condition', () => {
    // Old locally saved settings must not keep publishing the removed fuel rule.
    expect(readCashbackSettings({ version: 1, month: '2026-11', enabled: true, level: 'Gold', basePercent: '3', applePayPercent: '1.5', fuelPercent: '5' })).toEqual({
      version: 1, month: '2026-11', enabled: true, level: 'Gold', basePercent: '3', applePayPercent: '1.5', qrPercent: '2'
    })
  })
})
