import fetchMock from 'fetch-mock'
import { fetchReceipt } from '../index'
import { manifest } from '../ZenmoneyManifest'
import source from './convertReceipt-01.json'

// Public hub.eparagony.pl QR in receipts.csv.gz and complete receipt response, 2026-12-21.
const value = 'https://hub.eparagony.pl/view/nts5XxyrX9Iax9UPa7qMEfMfmcFFWMUfbNhgvUbuRkwYCzg3MsxGyRQlMPvUlgaU'
const args = { code: { format: 'qr' as const, value }, isInBackground: true }
beforeEach(() => { Object.assign(globalThis, { ZenMoney: { locale: 'en' } }) })
afterEach(() => { fetchMock.restore(); jest.restoreAllMocks() })

const endpoint = 'https://api.eparagony.pl/documents/resource/nts5XxyrX9Iax9UPa7qMEfMfmcFFWMUfbNhgvUbuRkwYCzg3MsxGyRQlMPvUlgaU/info'
test('reads the issued fiscal document and converts grosze to PLN once', async () => {
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  expect(matcher instanceof RegExp && matcher.test(value)).toBe(true)
  fetchMock.getOnce(endpoint, { body: JSON.stringify(source) })
  await expect(fetchReceipt(args)).resolves.toEqual({
    status: 'found',
    receipt: {
      completeness: 'full',
      currency: 'PLN',
      operation: 'sale',
      issuedAt: { date: '2024-09-27', time: '19:34:33', utcOffsetMinutes: 120 },
      merchant: {
        name: 'POSPAK  SPÓŁKA Z OGRANICZONĄ ODPOWIEDZIALNOŚCIĄ',
        identifiers: [{ countryCode: 'PL', scheme: 'NIP', value: '5223263779' }],
        address: 'ul. Globusowa 25 / 9, 02-436 Warszawa'
      },
      totalAmount: '6',
      payments: [{ method: 'other', amount: '6' }],
      items: [{ name: 'Usługa transportu', quantity: '1', unitPrice: '6', totalAmount: '6' }]
    }
  })
  expect(JSON.stringify(debug.mock.calls)).toContain('grossSaleValue')
  expect(ZenMoney.locale).toBe('pl')
})

// A network failure must never be treated as an absent document.
test('[model] preserves the original resource error', async () => {
  const failure = new Error('Offline')
  fetchMock.getOnce(endpoint, { throws: failure })
  await expect(fetchReceipt(args)).rejects.toBe(failure)
})

// A foreign URL must never select a network destination.
test('[model] ignores nested receipt URLs without making a request', async () => {
  const code = { ...args.code, value: 'https://other.invalid/?next=' + value }
  await expect(fetchReceipt({ ...args, code })).resolves.toEqual({ status: 'notApplicable' })
  expect(fetchMock.called()).toBe(false)
})
