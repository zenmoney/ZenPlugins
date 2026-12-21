import fetchMock from 'fetch-mock'
import { manifest } from '../ZenmoneyManifest'
import webcheck from './convertReceipt-05.json'
import fixture from './convertReceipt-01.json'
import { fetchReceipt } from '../index'
import { fetchReceipt as fetchReceiptApi } from '../api'

const code = 'https://cabinet.kofd.kz/consumer/?i=727064057371&f=010101779476&s=1484.00&t=20220920T101117'
const endpoint = 'https://cabinet.kofd.kz/api/tickets?registrationNumber=010101779476&ticketNumber=727064057371&ticketDate=2022-09-20'
const args = (value: string): Parameters<typeof fetchReceipt>[0] => ({ code: { format: 'qr', value }, isInBackground: false })
afterEach(() => { fetchMock.restore(); jest.restoreAllMocks() })

test('returns provider data from the lookup without converting the receipt', async () => {
  fetchMock.get(endpoint, { body: { data: { found: 1, ticket: fixture } } })
  await expect(fetchReceiptApi(code)).resolves.toEqual({ status: 'found', data: fixture, ticketUrl: code })
})

test.each([code, code.replace('cabinet.kofd.kz', 'consumer.kofd.kz')])('loads the canonical receipt from either supported host: %s', async value => {
  fetchMock.get(endpoint, { body: { data: { found: 1, ticket: fixture } } })
  const result = await fetchReceipt(args(value))
  expect(result).toMatchObject({ status: 'found', receipt: { currency: 'KZT', totalAmount: '1484' } })
})

test('confirmed absence differs from a malformed response', async () => {
  fetchMock.getOnce(endpoint, { body: { data: { found: 0 } } })
  await expect(fetchReceipt(args(code))).resolves.toEqual({ status: 'notFound' })
  fetchMock.restore()
  fetchMock.getOnce(endpoint, { body: {} })
  await expect(fetchReceipt(args(code))).rejects.toThrow('Unexpected KOFD response')
})

// The original transport error must pass through the operation unchanged.
test('[model] transport failures remain errors', async () => {
  const failure = new Error('transport unavailable')
  fetchMock.get(endpoint, { throws: failure })
  await expect(fetchReceipt(args(code))).rejects.toBe(failure)
})

test('unrelated codes and unsupported formats do not request a receipt', async () => {
  fetchMock.get(endpoint, { throws: new Error('Unexpected request') })
  await expect(fetchReceipt(args('unsupported-code'))).resolves.toEqual({ status: 'notApplicable' })
  await expect(fetchReceipt({ ...args(code), code: { format: 'ean' as 'qr', value: code } })).resolves.toEqual({ status: 'notApplicable' })
  expect(fetchMock.called()).toBe(false)
})

// receipts.csv.gz, webcheck.kz, 2026-12-21. Keep the resolved public URL and complete KOFD response.
test('resolves a printed Webcheck URL over HTTPS before using the ticket API', async () => {
  const value = 'http://webcheck.kz/ui/find?id=YTMWhaczDee3aKP/JPSWRA==.52cb1cff-d800-41a0-b20c-1fc5798dfb26&num=38&dt=20240419T192311'
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  const resolved = 'http://consumer.kofd.kz?i=776963346043&f=010103170405&s=3760.00&t=20240419T214051'
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  fetchMock.getOnce('https://webcheck.kz/api/find/?id=YTMWhaczDee3aKP%2FJPSWRA%3D%3D.52cb1cff-d800-41a0-b20c-1fc5798dfb26&number=38&dt=20240419T192311', { body: { data: resolved } })
  fetchMock.getOnce('https://cabinet.kofd.kz/api/tickets?registrationNumber=010103170405&ticketNumber=776963346043&ticketDate=2024-04-19', { body: JSON.stringify(webcheck) })
  await expect(fetchReceipt(args(value))).resolves.toEqual({
    status: 'found',
    receipt: {
      completeness: 'full',
      currency: 'KZT',
      operation: 'sale',
      issuedAt: {
        date: '2024-04-19',
        time: '21:40:51'
      },
      totalAmount: '3760',
      items: [
        {
          totalAmount: '3380',
          name: 'Батон ассорти',
          unitPrice: '1690',
          quantity: '2'
        },
        {
          totalAmount: '380',
          name: 'Сыр',
          unitPrice: '190',
          quantity: '2'
        }
      ],
      payments: [
        {
          method: 'card',
          amount: '3760'
        }
      ],
      merchant: {
        name: 'ТОО "BEISAR"',
        identifiers: [
          {
            value: '180840009790',
            countryCode: 'KZ',
            scheme: 'BIN'
          }
        ]
      }
    }
  })
  expect(JSON.stringify(debug.mock.calls)).toContain('webcheck.kz/api/find')
  expect(matcher instanceof RegExp && matcher.test(value)).toBe(true)
})
