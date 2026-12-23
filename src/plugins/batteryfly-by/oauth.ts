import crypto from 'crypto-js'
import { stringify } from 'querystring'
import { openWebViewAndInterceptRequest } from '../../common/network'
import { TemporaryError } from '../../errors'
import { getOptNumber, getOptString } from '../../types/get'
import { AUTHORIZATION_ENDPOINT, fetchToken, REDIRECT_URI } from './fetchApi'
import { Auth } from './models'

// Client of the BatteryFly web app (`clientId` in its Keycloak settings).
export const CLIENT_ID = 'api-dev'
const EXPIRY_SAFETY_MARGIN_MS = 60 * 1000

type AuthorizationResult = { code: string } | { error: string }

export function parseSavedAuth (value: unknown): Auth | undefined {
  const accessToken = getOptString(value, 'accessToken')
  const refreshToken = getOptString(value, 'refreshToken')
  const expiresAt = getOptNumber(value, 'expiresAt')
  return accessToken !== undefined && refreshToken !== undefined && expiresAt !== undefined
    ? { accessToken, refreshToken, expiresAt }
    : undefined
}

export function isAccessTokenFresh (auth: Auth, now: number): boolean {
  return auth.expiresAt > now + EXPIRY_SAFETY_MARGIN_MS
}

function toAuth (tokenResponse: unknown, now: number): Auth {
  const accessToken = getOptString(tokenResponse, 'access_token')
  const refreshToken = getOptString(tokenResponse, 'refresh_token')
  const expiresIn = getOptNumber(tokenResponse, 'expires_in')
  console.assert(accessToken !== undefined && refreshToken !== undefined && expiresIn !== undefined && expiresIn > 0, 'Incomplete BatteryFly token response', {
    hasAccessToken: accessToken !== undefined,
    hasRefreshToken: refreshToken !== undefined,
    expiresIn
  })
  return { accessToken: accessToken as string, refreshToken: refreshToken as string, expiresAt: now + (expiresIn as number) * 1000 }
}

/** Exchange the refresh token; throws `GrantRejectedError` when Keycloak no longer accepts it. */
export async function refreshAuth (auth: Auth, now: number): Promise<Auth> {
  const response = await fetchToken({ grant_type: 'refresh_token', client_id: CLIENT_ID, refresh_token: auth.refreshToken })
  return toAuth(response, now)
}

function toBase64Url (bytes: crypto.lib.WordArray): string {
  return bytes.toString(crypto.enc.Base64).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function createCodeChallenge (verifier: string): string {
  return toBase64Url(crypto.SHA256(verifier))
}

/** 32 random bytes, the length RFC 7636 recommends for the code verifier. */
function generateSecret (): string {
  return toBase64Url(crypto.lib.WordArray.random(32))
}

function parseAuthorizationResult (requestUrl: string, state: string): AuthorizationResult | null {
  let callback: URL
  try {
    callback = new URL(requestUrl)
  } catch (_) {
    return null
  }
  if (`${callback.origin}${callback.pathname}` !== REDIRECT_URI) {
    return null
  }
  const code = callback.searchParams.get('code')
  const error = callback.searchParams.get('error')
  if (code === null && error === null) {
    return null
  }
  if (callback.searchParams.get('state') !== state) {
    return { error: 'state_mismatch' }
  }
  return code !== null ? { code } : { error: error as string }
}

/** Interactive login in the BatteryFly login page, authorization code flow with PKCE. */
export async function authorize (now: () => number): Promise<Auth> {
  const state = generateSecret()
  const verifier = generateSecret()
  const result = await openWebViewAndInterceptRequest<AuthorizationResult>({
    url: `${AUTHORIZATION_ENDPOINT}?${stringify({
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      response_type: 'code',
      response_mode: 'query',
      scope: 'openid profile email',
      code_challenge: createCodeChallenge(verifier),
      code_challenge_method: 'S256',
      state,
      ui_locales: 'ru'
    })}`,
    // The host may log every navigation of the login page: its cookies and the submitted login form.
    sanitizeRequestLog: {
      url: { query: { code_challenge: true, state: true, code: true, session_state: true, session_code: true } },
      headers: { Cookie: true, Authorization: true },
      body: true
    },
    intercept: request => parseAuthorizationResult(request.url, state)
  })
  if (result == null) {
    // The user closed the login page.
    throw new TemporaryError('Вход в BatteryFly не завершён. Запустите синхронизацию ещё раз и войдите в аккаунт.')
  }
  if ('error' in result) {
    throw new Error(`BatteryFly authorization failed: ${result.error}`)
  }
  const tokenResponse = await fetchToken({
    grant_type: 'authorization_code',
    client_id: CLIENT_ID,
    code: result.code,
    redirect_uri: REDIRECT_URI,
    code_verifier: verifier
  })
  return toAuth(tokenResponse, now())
}
