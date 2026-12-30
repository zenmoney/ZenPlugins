import fetchMock from 'fetch-mock'
import { ui } from '../../../common/ui'
import { InvalidOtpCodeError, UserInteractionError } from '../../../errors'
import { login } from '../api'
import { verifyCode, authorize, refresh, activity, bankAccounts, wallet } from '../fetchApi'

// Local session and transport invariants only. No actual user credentials or provider replies.
describe('[model] COCA authentication and request boundaries', () => {
  const session = { token: 'customer-secret', refresh: 'refresh-secret', identity: 'identity-secret' }

  afterEach(() => {
    fetchMock.restore()
    jest.restoreAllMocks()
  })

  it('never sends an email code during a background cold start', async () => {
    fetchMock.catch(503)
    await expect(login(null, 'user@example.invalid', true, jest.fn())).rejects.toBeInstanceOf(UserInteractionError)
    expect(fetchMock.called()).toBe(false)
  })

  it('requests one email code in the foreground and stops on a cancelled prompt', async () => {
    const endpoint = 'https://auth.privy.io/api/v1/passwordless/init'
    const read = jest.spyOn(ui, 'readLine').mockResolvedValue(null)
    fetchMock.post(endpoint, {})
    await expect(login(null, 'user@example.invalid', false, jest.fn())).rejects.toBeInstanceOf(InvalidOtpCodeError)
    expect(fetchMock.calls(endpoint)).toHaveLength(1)
    expect(read).toHaveBeenCalledWith('Enter the sign-in code sent to your COCA email.', { inputType: 'numberPassword' })
  })

  // The local proxy forwards only headers supplied explicitly by the plugin.
  it('keeps the configured localhost origin across runtime origins', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'location')
    const origin = 'http://localhost:3000'
    Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin } })
    try {
      fetchMock.post('https://auth.privy.io/api/v1/passwordless/init', {})
        .post('https://auth.privy.io/api/v1/passwordless/authenticate', {})
        .post('https://auth.privy.io/api/v1/sessions', {})
      jest.spyOn(ui, 'readLine').mockResolvedValue(null)
      await expect(login(null, 'user@example.invalid', false, jest.fn())).rejects.toBeInstanceOf(InvalidOtpCodeError)
      expect(fetchMock.lastOptions()?.headers).toMatchObject({ Origin: origin })
      await verifyCode('user@example.invalid', '012345')
      expect(fetchMock.lastOptions()?.headers).toMatchObject({ Origin: origin })
      await refresh(session)
      expect(fetchMock.lastOptions()?.headers).toMatchObject({ Origin: origin })
      Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin: 'http://localhost:18167' } })
      await refresh(session)
      expect(fetchMock.lastOptions()?.headers).toMatchObject({ Origin: origin })
    } finally {
      if (original == null) Reflect.deleteProperty(globalThis, 'location')
      else Object.defineProperty(globalThis, 'location', original)
    }
  })

  it('keeps saved credentials on a transport failure without starting another login', async () => {
    const persist = jest.fn()
    const failure = new Error('Connection interrupted')
    fetchMock.post('https://auth.privy.io/api/v1/sessions', { throws: failure })
    await expect(login(session, 'other@example.invalid', false, persist)).rejects.toBe(failure)
    expect(persist).not.toHaveBeenCalled()
    expect(fetchMock.calls('https://auth.privy.io/api/v1/sessions')).toHaveLength(1)
  })

  it('uses login-only authentication and confines banking reads to GET without logging secrets', async () => {
    const log = jest.spyOn(console, 'debug').mockImplementation(() => {})
    const privy = 'https://auth.privy.io/api/v1'
    const bank = 'https://api-baas.wirexapp.com/api'
    const email = 'user@example.invalid'
    fetchMock.post(privy + '/passwordless/authenticate', {})
      .post(privy + '/sessions', {})
      .post(bank + '/v1/user/authorize', {})
      .get(bank + '/v1/wallet', {})
      .get(bank + '/v1/bank/accounts', {})
      .get(bank + '/v2/activity/feed?page_number=0&page_size=50', {})
    await verifyCode(email, '012345')
    expect(JSON.parse(String(fetchMock.lastOptions()?.body))).toEqual({ email, code: '012345', mode: 'no-signup' })
    await refresh(session)
    await authorize(session)
    expect(fetchMock.lastOptions()?.headers).toMatchObject({
      Authorization: 'Bearer customer-secret', Identity: 'Bearer identity-secret', 'X-Chain-Id': '8453'
    })
    await wallet('bank-secret')
    await bankAccounts('bank-secret')
    await activity('bank-secret', 8453, 0, 50)
    expect(fetchMock.done()).toBe(true)
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/secret|012345|user@example/)
  })
})
