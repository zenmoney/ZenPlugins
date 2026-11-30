import fetchMock from 'fetch-mock'
import { fetchAllAccounts, fetchAuthorization, fetchVerificationToken } from '../../fetchApi'

const baseUrl = 'https://onlinebanking.posted.co.rs/webapp/'
afterEach(() => { fetchMock.restore() })

// Report 239974, build 41. Both GETs after the confirmed push returned HTTP 200
// at the login URL. Only the observed URLs and status matter for this check.
it.each([
  [fetchAllAccounts, 'Home/Accounts', 'Identity/Login?ReturnUrl=%2fwebapp%2fHome%2fAccounts'],
  [fetchVerificationToken, 'AccountData/Transactions/List', 'Identity/Login?ReturnUrl=%2fwebapp%2fAccountData%2fTransactions%2fList']
] as const)('rejects a login redirect while reading protected pages (%s)', async (read, path, redirect) => {
  fetchMock.getOnce(baseUrl + path, { status: 200, __redirectUrl: baseUrl + redirect })

  await expect(read()).rejects.toThrow('The bank redirected the request to the login page')
})

// The same report, login responses 0–3, 8 and 9. Keep only the controls that
// select each step. The bank's checkCallbackStatus clicks the submit input on Success.
test('posts the confirmation button value and reports a renewed credentials prompt', async () => {
  const login = baseUrl + 'Identity/Login'
  const credentials = '<input id="Password_ID" type="password">'
  const hidden = '<input type="hidden" name="workitemid" value="fixture-work-item">'
  const waiting = hidden + '<input type="submit" name="1" value="Nastavi" data-utility="checkCallbackStatus" data-work-item-id="fixture-work-item">'
  const responses = [credentials, '<input id="Devices_Id" type="hidden">', waiting, credentials]
  fetchMock.getOnce(login, hidden)
  fetchMock.post(login, () => responses.shift() as string)
  fetchMock.getOnce('begin:' + login + '/CallbackStatus?workItemId=fixture-work-item&', '{"Success":true}')

  await expect(fetchAuthorization({ login: 'fixture-login', password: 'fixture-password' })).rejects.toThrow('The bank requested credentials again after push confirmation')
  expect(fetchMock.lastOptions(login)?.body).toContain('1=Nastavi')
})
