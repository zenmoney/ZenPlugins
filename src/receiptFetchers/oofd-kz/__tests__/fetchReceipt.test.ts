import { X509Certificate } from 'crypto'
import { manifest } from '../ZenmoneyManifest'
import fetchMock from 'fetch-mock'
import { fetchReceipt } from '../api'

const trustCertificates: jest.MockedFunction<typeof ZenMoney.trustCertificates> = jest.fn()
beforeEach(() => { Object.assign(globalThis, { ZenMoney: { trustCertificates } }) })
afterEach(() => { fetchMock.restore(); jest.clearAllMocks(); jest.restoreAllMocks() })

// The QR is from the existing public Webkassa fixture (parseWebkassaResponse-01.html).
// A live lookup redirected to /ru and returned JSON. Only the total is retained to test transport.
const query = 'i=2770949726&f=010101233847&s=1600.00&t=20220419T214746'
const origin = 'https://consumer.oofd.kz'
const code = `${origin}/?${query}`
const landingUrl = `${origin}/ru?${query}`
const lookupUrl = `${origin}/api/consumer-proxy/api/tickets/get-by-url?${query}`

test('looks up a receipt after OOFD redirects to the localized form', async () => {
  const data = { ticket: { totalSum: 1600 } }
  fetchMock.getOnce(code, () => {
    // Reports 257252 (build 10) and 269934 (build 11) failed on this handshake.
    // Fingerprint of the issuer verified against the live leaf on 2026-12-14.
    const certificates = trustCertificates.mock.calls.flatMap(([certs]) => certs)
    expect(certificates.map(pem => new X509Certificate(pem).fingerprint256)).toContain(
      'B5:28:67:96:DA:DF:16:52:1D:E4:17:72:AB:2F:DB:58:18:72:99:71:B5:27:47:21:14:6C:6E:81:72:BE:FE:07'
    )
    return { __redirectUrl: landingUrl }
  })
  fetchMock.getOnce(lookupUrl, { body: data })

  await expect(fetchReceipt(code)).resolves.toEqual({ status: 'found', data })
})

test('[model] propagates an OOFD lookup transport failure', async () => {
  // A failed network request stays reportable and cannot produce a successful result.
  const error = new Error('Network unavailable')
  fetchMock.getOnce(code, { __redirectUrl: landingUrl })
  fetchMock.getOnce(lookupUrl, { throws: error })

  await expect(fetchReceipt(code)).rejects.toBe(error)
})

// receipts.csv.gz, my.webkassa.kz, 2026-12-21. Only the routing line of the print response.
// A failed OOFD lookup must retain its original error.
test('[model] resolves the printed OOFD destination from Webkassa SPA tickets', async () => {
  const value = 'https://my.webkassa.kz/Ticket?chb=SWK00402336&sh=474&extnum=20e1d7d0-d835-4187-9012-9376205af334'
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  const failure = new Error('Offline')
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  const ticket = 'i=1415912361&f=010101732818&s=500.00&t=20230930T231715'
  fetchMock.postOnce('https://my.webkassa.kz/api-history/Ticket/PrintFormatByExternalNumber', {
    body: { Data: { Lines: [{ Value: 'http://consumer.oofd.kz?' + ticket }] } }
  })
  fetchMock.getOnce(origin + '/api/consumer-proxy/api/tickets/get-by-url?' + ticket, { throws: failure })
  await expect(fetchReceipt(value)).rejects.toBe(failure)
  expect(JSON.stringify(debug.mock.calls)).toContain('PrintFormatByExternalNumber')
  expect(JSON.parse(String(fetchMock.lastOptions('https://my.webkassa.kz/api-history/Ticket/PrintFormatByExternalNumber')?.body))).toEqual({
    cashboxUniqueNumber: 'SWK00402336', paperKind: 0, shiftNumber: '474', externalCheckNumber: '20e1d7d0-d835-4187-9012-9376205af334'
  })
  expect(matcher instanceof RegExp && matcher.test(value)).toBe(true)
})
