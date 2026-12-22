import { fetchReceiptFragment } from '../fetchApi'
import fetchMock from 'fetch-mock'
import { fetchReceipt } from '../index'
import { manifest } from '../ZenmoneyManifest'
import gate from './fetchReceipt-01.html'
import fragment from './convertReceipt-05.html'
import legacy from './convertReceipt-01.html'

const args = (value: string): Parameters<typeof fetchReceipt>[0] => ({ code: { format: 'qr', value }, isInBackground: false })
afterEach(() => { fetchMock.restore(); jest.restoreAllMocks() })

const code = 'https://ofd1.kz/t?i=3193862841&f=600404766365&s=1081.0&t=20260911T172200'
const fragmentUrl = code + '&fragment=1&captcha_skip=1'

// mail_inbound 276718, ofd1-kz 13: original QR value. Stop at the transport
// boundary to verify the HTTPS request without inventing a receipt response.
test('[model] requests the printed OFD1 URL without a scheme over HTTPS', async () => {
  const value = 'ofd1.kz/t/?i=557806327487&f=010102225912&s=4370.0&t=20261217T192600'
  const url = 'https://' + value
  const error = new Error('Offline')
  fetchMock.getOnce(url, { throws: error })
  await expect(fetchReceipt(args(value))).rejects.toBe(error)
  expect(fetchMock.calls(url)).toHaveLength(1)
})

// The complete initial page and fragment were captured from the same public lookup on 2026-10-25.
// fetchReceipt-01.html supplies the site's requestTicket(null, true) fallback protocol.
test.each([false, true])('retrieves the current receipt after the verification page (background=%s)', async isInBackground => {
  fetchMock.getOnce(code, { body: gate })
  fetchMock.getOnce(fragmentUrl, { body: fragment })
  await expect(fetchReceipt({ ...args(code), isInBackground })).resolves.toEqual({
    status: 'found',
    receipt: {
      completeness: 'full',
      issuedAt: { date: '2026-09-11', time: '17:22:00' },
      currency: 'KZT',
      totalAmount: '1081',
      operation: 'unknown',
      merchant: {
        name: 'Товарищество с ограниченной ответственностью "ОЗОН Маркетплейс Казахстан"',
        identifiers: [{ value: '211040009534', countryCode: 'KZ', scheme: 'IIN/BIN' }]
      },
      items: [{
        name: 'Ароматизатор для автомобиля Новая машина, вонючка пахучка в машину, освежитель воздуха для автомобиля, автопарфюм',
        unit: 'шт',
        quantity: '1',
        unitPrice: '1081',
        totalAmount: '1081'
      }],
      payments: [{ method: 'card', amount: '1081' }]
    }
  })
  expect(fetchMock.calls(code)).toHaveLength(1)
  expect(fetchMock.calls(fragmentUrl)).toHaveLength(1)
  expect(fetchMock.lastOptions()?.headers).toMatchObject({ 'X-Requested-With': 'XMLHttpRequest' })
})

test('legacy receipt pages need only the original request', async () => {
  const legacyCode = 'https://ofd1.kz/t/?i=1009359893420&f=010101710160&s=6579.0&t=20230509T153806'
  fetchMock.getOnce(legacyCode, { body: legacy })
  await expect(fetchReceipt(args(legacyCode))).resolves.toMatchObject({ status: 'found', receipt: { totalAmount: '6579', items: expect.any(Array) } })
  expect(fetchMock.calls(legacyCode)).toHaveLength(1)
  expect(fetchMock.done()).toBe(true)
})

test('a recognized absence page means not found', async () => {
  const code = 'https://ofd1.kz/t/?i=1009359893420&f=010101710160&s=6579.0&t=20230509T153806'
  fetchMock.get(code, { body: '<h1>Чек не найден</h1>' })
  await expect(fetchReceipt(args(code))).resolves.toEqual({ status: 'notFound' })
})

// Either transport stage must preserve the original failure without another attempt.
test.each(['initial', 'fragment'])('[model] propagates the original %s request error', async stage => {
  const error = new Error('Network unavailable')
  if (stage === 'fragment') fetchMock.getOnce(code, { body: gate })
  fetchMock.getOnce(stage === 'initial' ? code : fragmentUrl, { throws: error })
  await expect(fetchReceipt(args(code))).rejects.toBe(error)
  expect(fetchMock.calls(code)).toHaveLength(1)
})

// A failed fallback is not an absent receipt and must not become partial success.
test('[model] rejects an unsuccessful fragment HTTP response', async () => {
  fetchMock.getOnce(code, { body: gate })
  fetchMock.getOnce(fragmentUrl, { status: 503, body: '' })
  await expect(fetchReceipt(args(code))).rejects.toThrow('Unexpected receipt HTTP status')
})

// The verification-page recovery is bounded to one fragment request, including a repeated gate.
test('[model] rejects a repeated verification page without looping', async () => {
  fetchMock.getOnce(code, { body: gate })
  fetchMock.getOnce(fragmentUrl, { body: gate })
  await expect(fetchReceipt(args(code))).rejects.toThrow('Receipt verification did not return a receipt')
  expect(fetchMock.calls(code)).toHaveLength(1)
  expect(fetchMock.calls(fragmentUrl)).toHaveLength(1)
})

// Empty data is always an error, independently of the provider's format.
test('[model] rejects an empty fragment response', async () => {
  fetchMock.getOnce(code, { body: gate })
  fetchMock.getOnce(fragmentUrl, { status: 200, body: '' })
  await expect(fetchReceipt(args(code))).rejects.toThrow('Empty receipt page')
})

// Rebuild query flags deterministically and exclude browser-only fragments from HTTP URLs.
test('[model] replaces fragment flags without carrying over a URL fragment', async () => {
  const input = code + '&fragment=0&captcha_skip=0#receipt'
  fetchMock.getOnce(input, { body: gate })
  fetchMock.getOnce(fragmentUrl, { body: fragment })
  await expect(fetchReceipt(args(input))).resolves.toMatchObject({ status: 'found', receipt: { totalAmount: '1081' } })
  expect(fetchMock.calls(fragmentUrl)).toHaveLength(1)
})

// Unsupported hosts and formats must stop before any request, including lookalike domains.
test.each(['https://other.example/?url=ofd1.kz', code.replace('ofd1.kz', 'ofd1.kz.other.example')])('[model] rejects unrelated targets: %s', async value => {
  await expect(fetchReceipt(args(value))).resolves.toEqual({ status: 'notApplicable' })
  expect(fetchMock.called()).toBe(false)
})

// Report 270903, build 12. Reduced fragment response with replacement cookie and form token.
test('redacts the session cookie and CSRF input while keeping receipt data in response logs', async () => {
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  const receiptCode = 'https://ofd1.kz/t?i=454370699783&f=010101909264&s=11713.0&t=20261214T212008'
  const body = 'Карта: 11 713.00<input name="_csrf_token" type="hidden" value="form-secret">'
  fetchMock.getOnce(receiptCode + '&fragment=1&captcha_skip=1', { body, headers: { 'Set-Cookie': '_pulsar_key=session-secret' } })
  await expect(fetchReceiptFragment(receiptCode)).resolves.toBe(body)
  expect(debug).toHaveBeenCalledWith('response', expect.objectContaining({ body: expect.stringContaining('Карта: 11 713.00') }))
  expect(JSON.stringify(debug.mock.calls)).not.toMatch(/session-secret|form-secret/)
})

// receipts.csv.gz, 4ek.kz, 2026-12-21. Its 302 Location is the canonical OFD1 ticket.
// Simulate an offline request to verify the exact destination without following redirects.
test('[model] routes the Transtelecom link directly to OFD1', async () => {
  const value = 'https://4ek.kz/?o=transtelecom&i=348712165731&f=010101130749&s=890.0&t=20220924T114451'
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  const failure = new Error('Offline')
  fetchMock.getOnce('https://ofd1.kz/t?i=348712165731&f=010101130749&s=890.0&t=20220924T114451', { throws: failure })
  await expect(fetchReceipt(args(value))).rejects.toBe(failure)
  expect(matcher instanceof RegExp && matcher.test(value)).toBe(true)
})
