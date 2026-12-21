import fetchMock from 'fetch-mock'
// @ts-expect-error Legacy JavaScript transport.
import * as transport from '../fetch'

const { fetchRateLimitedWithRetry } = transport as {
  fetchRateLimitedWithRetry: (url: string, options: RequestInit) => Promise<{ body: string }>
}

afterEach(() => {
  fetchMock.restore()
  jest.restoreAllMocks()
})

// [model] Reduced multipart XML and statement headers from mail_inbound 278569, with sentinel values.
test('redacts sessions and personal headers only in network logs', async () => {
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  const url = 'https://stb24.by/api/sou/admin/xml'
  const body = '<Session SID="secret-request"/><GetProducts/>'
  const response = '<Login><SID>secret-response</SID></Login><p>Клиент: secret-name</p>' +
    '<p>Паспорт гражданина РБ № secret-passport</p><p>Адрес регистрации: secret-address</p>' +
    '<p>Карточка 123456******0001</p>\n<p></p>\n<p>secret-holder</p>\n<p>Паспорт гражданина РБ № secret-id</p><table>11,50</table>'
  fetchMock.post(url, { body: response, headers: { 'Set-Cookie': 'secret-cookie' } })
  expect((await fetchRateLimitedWithRetry(url, { method: 'POST', body })).body).toBe(response)
  expect(fetchMock.lastOptions(url)?.body).toBe(body)
  const logs = JSON.stringify(debug.mock.calls)
  expect(logs).toContain('GetProducts')
  expect(logs).toContain('11,50')
  expect(logs).not.toContain('secret-')
})
