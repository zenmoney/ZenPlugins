import { ZPAPIError } from '../../../errors'
import type { Receipt } from '../../../types/receiptFetcher'

jest.mock('../fetchApi', () => ({ fetchReceiptResponse: jest.fn() }))
jest.mock('../converters', () => ({ convertReceipt: jest.fn() }))

const { fetchReceipt } = jest.requireActual<typeof import('../index')>('../index')
const { fetchReceiptResponse } = jest.requireMock<typeof import('../fetchApi')>('../fetchApi')
const { convertReceipt } = jest.requireMock<typeof import('../converters')>('../converters')

// Report 258664, build 3: lowercase hex QR, no provider response logged.
// Only the success flags from convertReceipt-01.json reach the workflow.
// A converted model receipt isolates identity checking from provider parsing.
const args = {
  code: { format: 'qr' as const, value: '105892aee922cba0000074f8' },
  transactionDate: '2026-12-08',
  isInBackground: false
}
const receipt: Receipt = {
  id: '105892AEE922CBA0000074F8',
  completeness: 'full',
  issuedAt: { date: '2026-12-08' },
  currency: 'BYN',
  operation: 'unknown',
  totalAmount: '1',
  items: [{ name: 'Item', quantity: '1', totalAmount: '1' }]
}

beforeEach(() => {
  Object.assign(globalThis, { ZenMoney: { locale: 'ru' } })
  jest.mocked(fetchReceiptResponse).mockResolvedValue({ status: 'success', data: { status: 'success' } })
})

test('[model] accepts the same hexadecimal identifier in the service’s uppercase form', async () => {
  jest.mocked(convertReceipt).mockReturnValue(receipt)
  await expect(fetchReceipt(args)).resolves.toEqual({ status: 'found', receipt })
})

test('[model] rejects a different identifier even for a lowercase QR', async () => {
  jest.mocked(convertReceipt).mockReturnValue({ ...receipt, id: '1B1B958F18F1B1A5071866A4' })
  const result = fetchReceipt(args)
  await expect(result).rejects.toThrow('Retrieved receipt does not match the requested identifier')
  await expect(result).rejects.toBeInstanceOf(Error)
  await expect(result).rejects.not.toBeInstanceOf(ZPAPIError)
})
