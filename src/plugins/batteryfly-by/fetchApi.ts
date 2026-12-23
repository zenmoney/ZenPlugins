import { stringify } from 'querystring'
import { fetch, fetchJson, FetchOptions } from '../../common/network'
import { getOptString } from '../../types/get'

const ORIGIN = 'https://batteryfly.app'
const OPENID_CONNECT = `${ORIGIN}/auth/realms/batteryfly/protocol/openid-connect`
export const AUTHORIZATION_ENDPOINT = `${OPENID_CONNECT}/auth`
export const REDIRECT_URI = `${ORIGIN}/`
const PAGE_SIZE = 100

export class GrantRejectedError extends Error {
  constructor () {
    super('BatteryFly rejected the grant with invalid_grant')
    this.name = 'GrantRejectedError'
  }
}

export class SessionRejectedError extends Error {
  constructor () {
    super('BatteryFly rejected the access token with HTTP 401')
    this.name = 'SessionRejectedError'
  }
}

function parseJson (body: string): unknown {
  return body === '' ? undefined : JSON.parse(body)
}

/** Token endpoint of the BatteryFly Keycloak realm; returns the token response. */
export async function fetchToken (body: Record<string, string>): Promise<unknown> {
  const response = await fetch(`${OPENID_CONNECT}/token`, {
    method: 'POST',
    body,
    stringify,
    parse: parseJson,
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    sanitizeRequestLog: { body: { code: true, code_verifier: true, refresh_token: true } },
    sanitizeResponseLog: { body: { access_token: true, refresh_token: true, id_token: true } }
  })
  const error = getOptString(response.body, 'error')
  // Keycloak answers invalid_grant to an expired or revoked refresh token and to a used code.
  if (response.status === 400 && error === 'invalid_grant') {
    throw new GrantRejectedError()
  }
  console.assert(response.ok, 'BatteryFly token request failed', { status: response.status, error, description: getOptString(response.body, 'error_description') })
  return response.body
}

export async function fetchUserInfo (accessToken: string): Promise<unknown> {
  const response = await fetch(`${OPENID_CONNECT}/userinfo`, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${accessToken}` },
    parse: parseJson,
    sanitizeRequestLog: { headers: { Authorization: true } },
    sanitizeResponseLog: { body: { name: true, given_name: true, family_name: true, preferred_username: true, email: true, phone_number: true } }
  })
  console.assert(response.ok, 'BatteryFly user info request failed', { status: response.status })
  return response.body
}

async function fetchProtected (path: string, accessToken: string, options: Pick<FetchOptions, 'sanitizeResponseLog'> = {}): Promise<unknown> {
  const response = await fetchJson(`${ORIGIN}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${accessToken}`, 'Accept-Language': 'ru' },
    sanitizeRequestLog: { headers: { Authorization: true } }
  })
  if (response.status === 401) {
    throw new SessionRejectedError()
  }
  console.assert(response.ok, `BatteryFly ${path.split('?')[0]} failed`, { status: response.status, body: response.body })
  return response.body
}

function dateQuery (date: Date): string {
  return encodeURIComponent(date.toISOString())
}

export async function fetchPaymentMethods (accessToken: string): Promise<unknown> {
  return await fetchProtected('/api/payment/payment-methods', accessToken, {
    // A business account carries its owner's name.
    sanitizeResponseLog: { body: { accountList: { owner: true } } }
  })
}

/** One page of the money and PowerBank history; the query follows the web client. */
export async function fetchAccountHistoryPage (accessToken: string, fromDate: Date, toDate: Date, page: number): Promise<unknown> {
  const query = `from=${dateQuery(fromDate)}&to=${dateQuery(toDate)}&sort=created%2Cdesc&page=${page}&size=${PAGE_SIZE}`
  return await fetchProtected(`/api/user/payment/combined/account-history/all?${query}`, accessToken)
}

/** One page of the charging sessions; the query follows the web client. */
export async function fetchChargingSessionsPage (accessToken: string, fromDate: Date, toDate: Date, page: number): Promise<unknown> {
  const query = `sort=id%2Cdesc&page=${page}&size=${PAGE_SIZE}&from=${dateQuery(fromDate)}&to=${dateQuery(toDate)}`
  return await fetchProtected(`/api/transaction/by-user?${query}`, accessToken, {
    sanitizeResponseLog: { body: { content: { electricVehicleRegNumber: true } } }
  })
}
