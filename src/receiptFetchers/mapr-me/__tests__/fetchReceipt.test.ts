import fetchMock from 'fetch-mock'
import { manifest } from '../ZenmoneyManifest'
import legacy from './convertReceipt-02.json'
import fixture from './convertReceipt-01.json'
import { fetchReceipt } from '../index'

const code = 'https://mapr.tax.gov.me/ic/#/verify?iic=fixture&crtd=2023-06-01T12:00:00&tin=70000001'
const endpoint = 'https://mapr.tax.gov.me/ic/api/verifyInvoice'
const args = (value: string): Parameters<typeof fetchReceipt>[0] => ({ code: { format: 'qr', value }, isInBackground: false })
afterEach(() => { fetchMock.restore() })

test('encodes verification parameters as form data', async () => {
  fetchMock.post(endpoint, { body: JSON.stringify(fixture) })
  await expect(fetchReceipt(args(code))).resolves.toMatchObject({ status: 'found', receipt: { currency: 'EUR', totalAmount: '123.09' } })
  const options = fetchMock.lastOptions(endpoint)
  assert(options != null && typeof options.body === 'string', 'Expected request body')
  expect(options.headers).toMatchObject({ 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' })
  expect(Object.fromEntries(new URLSearchParams(options.body))).toEqual({ iic: 'fixture', dateTimeCreated: '2023-06-01T12:00:00', tin: '70000001' })
})

test('an empty verification response means not found', async () => {
  fetchMock.post(endpoint, { status: 200, body: '' })
  await expect(fetchReceipt(args(code))).resolves.toEqual({ status: 'notFound' })
})

// receipts.csv.gz, efi.tax.gov.me, 2026-12-21. The old page returns 404.
// The current verifier accepted the original timestamp, including the literal plus.
test('verifies a legacy EFI receipt with local time and cash payment', async () => {
  const value = 'https://efi.tax.gov.me/ic/#/verify?iic=BFB5D0044184CE372CFB8253A9C9A3AD&tin=02778343&crtd=2023-06-07T12:14:08+02:00&ord=34892&bu=oe400ix010&cr=ov362ae137&sw=ow078pu337&prc=17,97'
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  fetchMock.postOnce(endpoint, { body: JSON.stringify(legacy) })
  await expect(fetchReceipt(args(value))).resolves.toEqual({
    status: 'found',
    receipt: {
      completeness: 'full',
      currency: 'EUR',
      operation: 'unknown',
      issuedAt: {
        date: '2023-06-07',
        time: '12:14:08',
        utcOffsetMinutes: 120
      },
      totalAmount: '17.97',
      merchant: {
        name: 'New Yorker - Podgorica',
        address: 'MNE, PODGORICA, Cetinjski put',
        identifiers: [
          {
            value: '02778343',
            countryCode: 'ME'
          }
        ]
      },
      items: [
        {
          totalAmount: '4.99',
          name: 'MAJICA ZA DEVOJKE SC/Lion Tank Red',
          unitPrice: '4.99',
          quantity: '1'
        },
        {
          totalAmount: '4.99',
          name: 'MAJICA ZA DEVOJKE SC/Lion Tank Marsh',
          unitPrice: '4.99',
          quantity: '1'
        },
        {
          totalAmount: '7.99',
          name: 'BLUZE ZENSKE CV,SL,Basic,pink',
          unitPrice: '7.99',
          quantity: '1'
        }
      ],
      payments: [
        {
          method: 'cash',
          amount: '17.97'
        }
      ]
    }
  })
  expect(matcher instanceof RegExp && matcher.test(value)).toBe(true)
  expect(Object.fromEntries(new URLSearchParams(String(fetchMock.lastOptions()?.body)))).toEqual({
    iic: 'BFB5D0044184CE372CFB8253A9C9A3AD', dateTimeCreated: '2023-06-07T12:14:08+02:00', tin: '02778343'
  })
})
