import fetchMock from 'fetch-mock'
import { fetchReceipt } from '../index'
import { convertReceipt } from '../converters'
import { manifest } from '../ZenmoneyManifest'
import source1 from './convertReceipt-01.html'
import source2 from './convertReceipt-02.html'
import source4 from './convertReceipt-04.html'
import source5 from './convertReceipt-05.html'
import source3 from './convertReceipt-03.html'

const args = (value: string): Parameters<typeof fetchReceipt>[0] => ({ code: { format: 'qr', value }, isInBackground: true })
beforeEach(() => { Object.assign(globalThis, { ZenMoney: { locale: 'en' } }); fetchMock.catch(() => { throw new Error('Unexpected receipt request') }) })
afterEach(() => { fetchMock.restore(); jest.restoreAllMocks() })

// Complete observed response, captured 2026-11-05; receipts.csv row 135.
test('retrieves and converts observed route 1 in the background', async () => {
  const code = 'https://api.kassa.wipon.kz/links/check/019fb922-8981-7073-b102-13925e7ae14a'
  fetchMock.get('https://api.kassa.wipon.kz/links/check/019fb922-8981-7073-b102-13925e7ae14a', { body: source1 })
  await expect(fetchReceipt(args(code))).resolves.toEqual({ status: 'found', receipt: convertReceipt(source1) })
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  expect(matcher instanceof RegExp && matcher.test(code)).toBe(true)
  expect(ZenMoney.locale).toBe('ru')
})

// Complete observed response, captured 2026-11-05; receipts.csv row 140.
test('retrieves and converts observed route 2 in the background', async () => {
  const code = 'https://api.wipon.kz/v2/sale/325403906/check'
  fetchMock.get('https://api.wipon.kz/v2/sale/325403906/check', { body: source2 })
  await expect(fetchReceipt(args(code))).resolves.toEqual({ status: 'found', receipt: convertReceipt(source2) })
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  expect(matcher instanceof RegExp && matcher.test(code)).toBe(true)
  expect(ZenMoney.locale).toBe('ru')
})

// Complete observed response, captured 2026-11-05; receipts.csv row 1167.
test('retrieves and converts observed route 3 in the background', async () => {
  const code = 'https://nurkassa.kz/consumer/check?i=2005534015&f=010101994981&s=14560.00&t=20260717T202232'
  fetchMock.get('https://nurkassa.kz/consumer/check?i=2005534015&f=010101994981&s=14560.00&t=20260717T202232', { body: source3 })
  await expect(fetchReceipt(args(code))).resolves.toEqual({ status: 'found', receipt: convertReceipt(source3) })
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  expect(matcher instanceof RegExp && matcher.test(code)).toBe(true)
  expect(ZenMoney.locale).toBe('ru')
})

// Model input and transport invariants: never send unsupported input or conceal an original failure.
test('[model] unsupported host makes no request', async () => {
  await expect(fetchReceipt(args('https://other.invalid/?next=' + encodeURIComponent('https://api.kassa.wipon.kz/links/check/019fb922-8981-7073-b102-13925e7ae14a')))).resolves.toEqual({ status: 'notApplicable' })
  expect(fetchMock.called()).toBe(false)
})

test('[model] original transport failures propagate', async () => {
  const failure = new Error('Connection failed')
  fetchMock.get('https://api.kassa.wipon.kz/links/check/019fb922-8981-7073-b102-13925e7ae14a', { throws: failure })
  await expect(fetchReceipt(args('https://api.kassa.wipon.kz/links/check/019fb922-8981-7073-b102-13925e7ae14a'))).rejects.toBe(failure)
})

// Public app.kassa.wipon.kz receipt from receipts.csv.gz, captured 2026-12-21.
test('imports the complete app.kassa.wipon.kz receipt from its printed URL', async () => {
  const code = 'https://app.kassa.wipon.kz/links/check/ac733d58-29b3-488d-bca1-5a14df7a0924'
  fetchMock.getOnce(code, { body: source4 })
  await expect(fetchReceipt(args(code))).resolves.toEqual({
    status: 'found',
    receipt: {
      completeness: 'full',
      currency: 'KZT',
      operation: 'sale',
      issuedAt: {
        date: '2023-03-11',
        time: '16:14'
      },
      totalAmount: '6700',
      merchant: {
        name: 'ИП ЖАНДАР АҚЕРКЕ НҰРЛАНҚЫЗЫ',
        address: 'г. Алматы, р-н Алмалинский, ул. Толе би, д.181',
        identifiers: [
          {
            value: '010806601447',
            countryCode: 'KZ',
            scheme: 'BIN'
          }
        ]
      },
      items: [
        {
          name: 'Турецкий хаммам/Turkish Hammam 55ml (60шт в кор.) (шт)',
          quantity: '1',
          totalAmount: '2540',
          unitPrice: '2540',
          unit: 'шт'
        },
        {
          name: 'Жидкий диффузор Тыквенный латте /Balkabaklı latte 110ml',
          quantity: '1',
          totalAmount: '4160',
          unitPrice: '4160',
          unit: 'шт'
        }
      ],
      payments: [
        {
          method: 'card',
          amount: '6700'
        }
      ]
    }
  })
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  expect(matcher instanceof RegExp && matcher.test(code)).toBe(true)
})

// Public nurkassa.kz receipt from receipts.csv.gz, captured 2026-12-21. CSRF token redacted.
test('imports the complete nurkassa.kz receipt from its printed URL', async () => {
  const code = 'https://nurkassa.kz/s/iwJZcRUNKF'
  fetchMock.getOnce(code, { body: source5 })
  await expect(fetchReceipt(args(code))).resolves.toEqual({
    status: 'found',
    receipt: {
      completeness: 'full',
      currency: 'KZT',
      operation: 'sale',
      issuedAt: {
        date: '2023-02-15',
        time: '15:45'
      },
      totalAmount: '12000',
      merchant: {
        name: 'ИП Цой',
        address: 'кошкарбаева, д.2 пом.',
        identifiers: [
          {
            value: '960419351349',
            countryCode: 'KZ',
            scheme: 'BIN'
          }
        ]
      },
      items: [
        {
          name: 'Grandorf Dog lamb&Rice medium (ягненок с рисом для собак средних пород) 12кг',
          quantity: '3',
          totalAmount: '12000',
          unitPrice: '4000'
        }
      ],
      payments: [
        {
          method: 'card',
          amount: '12000'
        }
      ]
    }
  })
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  expect(matcher instanceof RegExp && matcher.test(code)).toBe(true)
})
