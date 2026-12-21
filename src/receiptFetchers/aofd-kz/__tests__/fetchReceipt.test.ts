import fetchMock from 'fetch-mock'
import { fetchReceipt } from '../index'
import { manifest } from '../ZenmoneyManifest'
import page from './fetchReceipt-01.html'
import source from './convertReceipt-01.html'

// Public cabinet.aofd.kz QR in receipts.csv.gz and complete receipt response, 2026-12-21.
const value = 'https://cabinet.aofd.kz/t/?i=588951512449&f=010103727194&s=1200.0&t=20240822T120452'
const args = { code: { format: 'qr' as const, value }, isInBackground: true }
beforeEach(() => { Object.assign(globalThis, { ZenMoney: { locale: 'en' } }) })
afterEach(() => { fetchMock.restore(); jest.restoreAllMocks() })

const fragment = 'https://cabinet.aofd.kz/t?t=20240822T120452&s=1200.0&i=588951512449&f=010103727194&fragment=1&captcha_skip=1'
// This page supplies the public fallback when the external script cannot load.
// The ticket fragment is byte-identical except for the PDF form CSRF token.
test('retrieves the fiscal fragment and keeps the zero tax and card total', async () => {
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  expect(matcher instanceof RegExp && matcher.test(value)).toBe(true)
  fetchMock.getOnce(value, { body: page })
  fetchMock.getOnce(fragment, { body: source })
  await expect(fetchReceipt(args)).resolves.toEqual({
    status: 'found',
    receipt: {
      completeness: 'full',
      currency: 'KZT',
      operation: 'sale',
      issuedAt: { date: '2024-08-22', time: '12:04:52' },
      merchant: {
        name: 'КОВАЛЕНКО НИКИТА СЕРГЕЕВИЧ',
        identifiers: [{ countryCode: 'KZ', scheme: 'IIN/BIN', value: '870925350164' }],
        address: 'Республика Казахстан, обл. Карагандинская, г. Темиртау, б.Независимости, д. 25, оф.'
      },
      totalAmount: '1200',
      payments: [{ method: 'card', amount: '1200' }],
      items: [{ name: 'Стандарт Ассорти шт', unit: 'шт', quantity: '1', unitPrice: '1200', totalAmount: '1200', adjustments: [{ kind: 'tax', amount: '0', percent: '0' }] }]
    }
  })
  expect(fetchMock.lastOptions()?.headers).toMatchObject({ 'X-Requested-With': 'XMLHttpRequest' })
  const logs = JSON.stringify(debug.mock.calls)
  expect(logs).toContain('Стандарт Ассорти')
  expect(logs).toContain('<redacted>')
  expect(logs).not.toContain('[csrf]')
  expect(ZenMoney.locale).toBe('ru')
})

// A failed second request cannot become a partial receipt or a successful absence.
test('[model] preserves the original fragment error', async () => {
  const failure = new Error('Offline')
  fetchMock.getOnce(value, { body: page })
  fetchMock.getOnce(fragment, { throws: failure })
  await expect(fetchReceipt(args)).rejects.toBe(failure)
})

// A foreign URL must never select a network destination.
test('[model] ignores nested receipt URLs without making a request', async () => {
  const code = { ...args.code, value: 'https://other.invalid/?next=' + value }
  await expect(fetchReceipt({ ...args, code })).resolves.toEqual({ status: 'notApplicable' })
  expect(fetchMock.called()).toBe(false)
})
