import fetchMock from 'fetch-mock'
import { ZPAPIError } from '../../../errors'
jest.mock('../../../polyfills/webAssembly', () => ({}))
const { fetchCardBalances } = jest.requireActual<typeof import('../fetchApi')>('../fetchApi')
const url = 'https://rol.raiffeisenbank.rs/Retail/Protected/Services/DataService.svc/GetPrimaryCardBalance'

afterEach(() => { fetchMock.restore(); jest.restoreAllMocks() })

it('logs each debit card currency without exposing the cardholder or cookies', async () => {
  // Report 256513, build 54. Four balance rows, reduced to the currency and masked-field checks.
  const rows = ['RSD', 'GBP', 'USD', 'EUR'].map(CurrencyCode => ({
    CurrencyCode, ClientName: 'Example Cardholder', CardID: 'test-card-number'
  }))
  fetchMock.postOnce(url, {
    status: 200, headers: { 'Set-Cookie': 'DREBPWEB_imp=test-response-cookie' }, body: rows
  })
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  await expect(fetchCardBalances('test-card-number', 'VSS', { cookie: 'test-request-cookie' })).resolves.toEqual(rows)
  const diagnostics = JSON.stringify(debug.mock.calls)
  for (const secret of ['test-request-cookie', 'test-response-cookie', 'test-card-number', 'Example Cardholder']) {
    expect(diagnostics).not.toContain(secret)
  }
  expect(debug.mock.calls.find(call => call[0] === 'request')?.[1]).toMatchObject({
    url, body: { productCodeCore: 'VSS' }
  })
  expect(debug.mock.calls.find(call => call[0] === 'response')?.[1]).toMatchObject({
    status: 200, body: rows.map(({ CurrencyCode }) => ({ CurrencyCode }))
  })
})

it('keeps cookies out of the card balance error and preserves the bank error in the response log', async () => {
  // Report 272651, build 55. GetPrimaryCardBalance error with only the cookie header retained.
  const body = { ErrorCode: 'Err_96460/1', Message: 'Usluga nije dostupna za izabrani proizvod. (Err_96460/1)' }
  fetchMock.postOnce(url, {
    status: 400, headers: { 'Set-Cookie': 'DREBPWEB_imp=test-response-cookie' }, body
  })
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  const error = await fetchCardBalances('test-card-number', 'VSBR', { cookie: 'test-request-cookie' }).catch((failure: unknown) => failure)
  expect(error).toBeInstanceOf(Error)
  expect(error).not.toBeInstanceOf(ZPAPIError)
  expect(String(error)).toContain('cant get card balance')
  expect(String(error)).toContain('status: 400')
  const diagnostics = JSON.stringify(debug.mock.calls) + String(error)
  for (const secret of ['test-request-cookie', 'test-response-cookie', 'test-card-number']) {
    expect(diagnostics).not.toContain(secret)
  }
  expect(debug.mock.calls.find(call => call[0] === 'response')?.[1]).toMatchObject({ status: 400, body })
})
