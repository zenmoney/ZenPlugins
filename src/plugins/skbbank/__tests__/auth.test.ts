import { X509Certificate } from 'crypto'
import fetchMock from 'fetch-mock'
import { UserInteractionError } from '../../../errors'
// @ts-expect-error Legacy JavaScript API.
import * as api from '../api'
// @ts-expect-error Legacy JavaScript entry point.
import * as plugin from '../index'

const { login } = api as { login: (username: string, password: string) => Promise<void> }
const { scrape } = plugin as { scrape: (options: { isInBackground: boolean }) => Promise<unknown> }
const original = global.ZenMoney

afterEach(() => {
  global.ZenMoney = original
  fetchMock.restore()
  jest.restoreAllMocks()
})

test('registers the verified ib.sinara.ru certificate before login', async () => {
  const trustCertificates = jest.fn((certificates: string[]) => certificates)
  global.ZenMoney = { trustCertificates } as unknown as typeof ZenMoney
  await expect(scrape({ isInBackground: true })).rejects.toBeInstanceOf(UserInteractionError)
  const leaf = new X509Certificate(trustCertificates.mock.calls[0][0][0])
  expect(leaf.checkHost('ib.sinara.ru')).toBe('ib.sinara.ru')
  expect(leaf.fingerprint256).toBe('D0:0E:E5:EF:97:20:62:05:77:5C:F6:83:65:3A:C7:5B:0D:BF:0F:C6:4C:62:40:E2:81:83:EF:4B:BB:01:C9:DE')
})

// [model] Reduced authentication responses from mail_inbound 283085 with sentinel values.
test('sends the OTP without logging it, session credentials or the customer profile', async () => {
  global.ZenMoney = {
    getData: () => ({ session: 'secret-cookie' }),
    readLine: async () => 'secret-code'
  } as unknown as typeof ZenMoney
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  const url = 'https://ib.sinara.ru/json/'
  fetchMock.get(url + 'get_session_ttl', { status: 401 })
  fetchMock.get(url + 'ping', { status: 401 })
  fetchMock.post(url + 'login', { body: { OTPNumber: 'secret-number', phone: 'secret-phone', session_hash: 'secret-hash' } })
  fetchMock.post(url + 'auth', { body: { result: 'ok', session_hash: 'secret-auth', otpPhone: 'secret-mobile', customers: [{ name: 'secret-name' }] } })
  await login('secret-login', 'secret-password')
  expect(fetchMock.lastOptions(url + 'auth')?.body).toContain('secret-code')
  const logs = JSON.stringify(debug.mock.calls)
  expect(logs).toContain('auth_code')
  expect(logs).toContain('result')
  expect(logs).not.toContain('secret-')
})
