import journal from './convertReceipt-05.html'
import specifications from './convertReceipt-05.json'
import fetchMock from 'fetch-mock'
import get from '../../../types/get'
import { fetchReceipt } from '../index'
import { convertReceipt } from '../converters'
import { manifest } from '../ZenmoneyManifest'
import redirect from './fetchReceipt-01.json'
import html from './convertReceipt-02.html'

const code = 'https://128.pl/FoZ81'
const args = { code: { format: 'qr' as const, value: code }, isInBackground: true }
beforeEach(() => { Object.assign(globalThis, { ZenMoney: { locale: 'sr' } }); fetchMock.catch(() => { throw new Error('Unexpected request') }) })
afterEach(() => { fetchMock.restore(); jest.restoreAllMocks() })

// Minimal observed GET redirect from 2026-11-05; only status and Location affect routing.
test('follows the observed short link once to the validated Serbian receipt', async () => {
  const target = get(redirect, 'location')
  assert(typeof target === 'string', 'Missing captured redirect')
  fetchMock.get(code, { status: 307, headers: { Location: target }, body: '' })
  fetchMock.get(target, { body: html })
  await expect(fetchReceipt(args)).resolves.toEqual({ status: 'found', receipt: convertReceipt(html) })
  expect(get(fetchMock.lastOptions(code), 'redirect')).toBe('manual')
  expect(get(fetchMock.calls(), 'matched')).toHaveLength(2)
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  assert(matcher != null && typeof matcher === 'object' && 'any' in matcher, 'Expected matcher alternatives')
  expect(matcher.any.some(child => child instanceof RegExp && child.test(code))).toBe(true)
})

// Model routing invariant: neither foreign hosts, lookalikes nor another shortener hop can be requested.
test.each(['https://other.invalid/receipt', 'https://suf.purs.gov.rs.other.invalid/v/?vl=value', 'https://128.pl/Again'])('[model] refuses redirect destination %s', async location => {
  fetchMock.get(code, { status: 307, headers: { Location: location }, body: '' })
  await expect(fetchReceipt(args)).resolves.toEqual({ status: 'notApplicable' })
  expect(get(fetchMock.calls(), 'matched')).toHaveLength(1)
})

test('[model] preserves shortener network failures', async () => {
  const failure = new Error('Connection failed')
  fetchMock.get(code, { throws: failure })
  await expect(fetchReceipt(args)).rejects.toBe(failure)
})

// mail_inbound 240103, build 10. Complete journal and the public specifications response
// for the same invoice, retrieved on 2026-11-30. The page lookup token is replaced.
test('loads itemized specifications when the printed journal has no product rows', async () => {
  const url = 'https://suf.purs.gov.rs/v/'
  const endpoint = 'https://suf.purs.gov.rs/specifications'
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  fetchMock.get(url, { body: journal })
  fetchMock.post(endpoint, { body: specifications })

  await expect(fetchReceipt({ ...args, code: { ...args.code, value: url } })).resolves.toEqual({
    status: 'found',
    receipt: {
      completeness: 'full',
      id: 'EN9UF4VR-EN9UF4VR-118753',
      currency: 'RSD',
      operation: 'sale',
      issuedAt: { date: '2026-11-28', time: '16:25:52' },
      merchant: {
        name: 'DELHAIZE SERBIA DOO BEOGRAD',
        address: 'ШУМАДИЈСКЕ ДИВИЗИЈЕ 24 Београд-Вождовац',
        identifiers: [{ value: '103482850', countryCode: 'RS', scheme: 'PIB' }]
      },
      items: [{
        name: 'Kok.jaja omega 3 6 1 NP/KOM',
        quantity: '1',
        unitPrice: '205.99',
        totalAmount: '205.99',
        adjustments: [{ kind: 'tax', percent: '10', baseAmount: '187.26', amount: '18.73' }]
      }],
      totalAmount: '205.99'
    }
  })
  expect(fetchMock.lastOptions(endpoint)?.body).toBe('invoiceNumber=EN9UF4VR-EN9UF4VR-118753&token=fixture-lookup-token')
  const logs = JSON.stringify(debug.mock.calls)
  expect(logs).not.toContain('fixture-lookup-token')
  expect(logs).toContain('EN9UF4VR-EN9UF4VR-118753')
  expect(logs).toContain('Kok.jaja omega 3')
})
