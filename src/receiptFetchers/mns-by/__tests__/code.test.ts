import { manifest } from '../ZenmoneyManifest'

jest.mock('../fetchApi', () => ({ fetchReceiptResponse: jest.fn() }))
const { fetchReceiptResponse } = jest.requireMock<typeof import('../fetchApi')>('../fetchApi')
const { fetchReceipt } = jest.requireActual<typeof import('../index')>('../index')
beforeEach(() => { Object.assign(globalThis, { ZenMoney: { locale: 'ru' } }) })
afterEach(() => { jest.resetAllMocks() })

// receipts.csv.gz, 2026-12-21. ECRS QR wrappers only, no corresponding SKKO responses.
// A simulated form error verifies that only the extracted UID reaches the buyer form.
test.each([
  ['https://ch.ecrs.by/7378426FD69758D90718250C', '7378426FD69758D90718250C'],
  ['https://mch.ecrs.by/8368C0448E890DD3071891C9', '8368C0448E890DD3071891C9']
])('[model] passes the UID from %s to the buyer form', async (value, expected) => {
  const failure = new Error('Offline')
  const lookup = jest.mocked(fetchReceiptResponse).mockRejectedValue(failure)
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  await expect(fetchReceipt({ code: { format: 'qr', value }, isInBackground: false })).rejects.toBe(failure)
  expect(lookup).toHaveBeenCalledWith(expected, null)
  expect(matcher instanceof RegExp && matcher.test(value)).toBe(true)
})
