import { TemporaryError, ZPAPIError } from '../../../errors'

jest.mock('../../../common/network', () => ({
  ...jest.requireActual('../../../common/network'),
  openWebViewAndInterceptRequest: jest.fn()
}))
jest.mock('../fetchApi', () => ({
  ...jest.requireActual('../fetchApi'),
  fetchToken: jest.fn(),
  fetchUserInfo: jest.fn()
}))
const network: typeof import('../../../common/network') = jest.requireMock('../../../common/network')
const fetchApi: typeof import('../fetchApi') = jest.requireMock('../fetchApi')
const { authorize, CLIENT_ID, createCodeChallenge, parseSavedAuth, refreshAuth }: typeof import('../oauth') = jest.requireActual('../oauth')

const now = 1774000000000

// The login page redirects to the web app root with `code` and `state`, as for the web client.
function completeLogin (callbackQuery: (state: string) => string): void {
  jest.mocked(network.openWebViewAndInterceptRequest).mockImplementation(async ({ url, intercept }) => {
    const state = new URL(url).searchParams.get('state') as string
    return await (intercept as (request: { url: string }) => unknown)({ url: `https://batteryfly.app/?${callbackQuery(state)}` }) as never
  })
}

describe('BatteryFly OAuth', () => {
  afterEach(() => jest.resetAllMocks())

  it('creates the RFC 7636 S256 challenge', () => {
    expect(createCodeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  })

  it('logs in through the login page and exchanges the code with PKCE', async () => {
    completeLogin(state => `state=${state}&session_state=sso&code=authorization-code`)
    jest.mocked(fetchApi.fetchToken).mockResolvedValue({ access_token: 'access', refresh_token: 'refresh', expires_in: 300, token_type: 'Bearer' })
    jest.mocked(fetchApi.fetchUserInfo).mockResolvedValue({ sub: 'user-1' })

    await expect(authorize(() => now)).resolves.toEqual({ accessToken: 'access', refreshToken: 'refresh', expiresAt: now + 300000, userId: 'user-1' })

    const url = new URL(jest.mocked(network.openWebViewAndInterceptRequest).mock.calls[0][0].url)
    expect(Object.fromEntries([...url.searchParams].filter(([key]) => !['state', 'code_challenge'].includes(key)))).toEqual({
      client_id: CLIENT_ID,
      redirect_uri: 'https://batteryfly.app/',
      response_type: 'code',
      response_mode: 'query',
      scope: 'openid profile email',
      code_challenge_method: 'S256',
      ui_locales: 'ru'
    })
    const [tokenRequest] = jest.mocked(fetchApi.fetchToken).mock.calls[0] as [Record<string, string>]
    expect(createCodeChallenge(tokenRequest.code_verifier)).toBe(url.searchParams.get('code_challenge'))
    expect({ ...tokenRequest, code_verifier: tokenRequest.code_verifier.length }).toEqual({
      grant_type: 'authorization_code',
      client_id: CLIENT_ID,
      code: 'authorization-code',
      redirect_uri: 'https://batteryfly.app/',
      code_verifier: 64
    })
    expect(jest.mocked(fetchApi.fetchUserInfo).mock.calls).toEqual([['access']])
  })

  it('asks to log in again when the login page is closed', async () => {
    jest.mocked(network.openWebViewAndInterceptRequest).mockResolvedValue(undefined)
    await expect(authorize(() => now)).rejects.toBeInstanceOf(TemporaryError)
    expect(fetchApi.fetchToken).not.toHaveBeenCalled()
  })

  it('rejects a callback with another state', async () => {
    completeLogin(() => 'state=forged&code=authorization-code')
    const error = await authorize(() => now).catch(error => error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect(error.message).toBe('BatteryFly authorization failed: state_mismatch')
    expect(fetchApi.fetchToken).not.toHaveBeenCalled()
  })

  it('keeps the user id when refreshing the token', async () => {
    jest.mocked(fetchApi.fetchToken).mockResolvedValue({ access_token: 'new-access', refresh_token: 'new-refresh', expires_in: 600 })
    await expect(refreshAuth({ accessToken: 'old-access', refreshToken: 'old-refresh', expiresAt: 0, userId: 'user-1' }, now)).resolves.toEqual({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
      expiresAt: now + 600000,
      userId: 'user-1'
    })
    expect(jest.mocked(fetchApi.fetchToken).mock.calls).toEqual([[{ grant_type: 'refresh_token', client_id: CLIENT_ID, refresh_token: 'old-refresh' }]])
  })

  it('fails on a token response without a refresh token and does not log the tokens', async () => {
    jest.mocked(fetchApi.fetchToken).mockResolvedValue({ access_token: 'new-access', expires_in: 600 })
    const error = await refreshAuth({ accessToken: 'old-access', refreshToken: 'old-refresh', expiresAt: 0, userId: 'user-1' }, now).catch(error => error)
    expect(error.message).toContain('Incomplete BatteryFly token response')
    expect(error.message).not.toContain('new-access')
  })

  it('reads complete saved state only', () => {
    expect(parseSavedAuth({ accessToken: 'a', refreshToken: 'r', expiresAt: 1, userId: 'u' })).toEqual({ accessToken: 'a', refreshToken: 'r', expiresAt: 1, userId: 'u' })
    expect(parseSavedAuth({ accessToken: 'a', refreshToken: 'r', userId: 'u' })).toBeUndefined()
  })
})
