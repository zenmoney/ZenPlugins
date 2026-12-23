import { fetchJson, FetchOptions, FetchResponse } from '../../common/network'

const API_URL = 'https://apigateway.malankabn.by'

export class SessionRejectedError extends Error {
  constructor () {
    super('Malanka rejected the access token with HTTP 401')
    this.name = 'SessionRejectedError'
  }
}

/** Login request and response; the caller classifies failures. */
export async function fetchLogin (login: string, password: string): Promise<FetchResponse> {
  return await fetchJson(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Accept-Language': 'ru' },
    body: { username: login, password, entryPoint: 'WEB_APP' },
    sanitizeRequestLog: { body: { username: true, password: true } },
    sanitizeResponseLog: { body: { token: true, refreshToken: true, username: true, email: true, phone: true } }
  })
}

/** The body of a rejected session is not parsed: only the status matters, and the body may be anything. */
function parseProtectedBody (this: FetchResponse, body: string): unknown {
  return this.status === 401 || body === '' ? undefined : JSON.parse(body)
}

async function fetchProtected (path: string, token: string, options: FetchOptions = {}): Promise<unknown> {
  const response = await fetchJson(API_URL + path, {
    ...options,
    parse: parseProtectedBody,
    headers: { Authorization: `Bearer ${token}`, 'Accept-Language': 'ru' },
    sanitizeRequestLog: { headers: { Authorization: true } }
  })
  // The web client logs the user out on 401 "Unauthorized": the token has expired.
  if (response.status === 401) {
    throw new SessionRejectedError()
  }
  console.assert(response.ok, `Malanka ${path} failed`, { status: response.status, body: response.body })
  return response.body
}

export async function fetchBalance (token: string): Promise<unknown> {
  return await fetchProtected('/payment/balance/', token)
}

export async function fetchPaymentTypes (token: string): Promise<unknown> {
  return await fetchProtected('/payment/transactions/types', token)
}

export async function fetchPaymentVariants (token: string): Promise<unknown> {
  return await fetchProtected('/payment/history/pay-variants', token)
}

/** One page of the wallet history; pages start from 0, as in the web client. */
export async function fetchPaymentHistoryPage (token: string, page: number, pageSize: number, fromDate: Date, toDate: Date): Promise<unknown> {
  return await fetchProtected('/payment/history/users/current/requests', token, {
    method: 'POST',
    body: { page, pageSize, timeStart: fromDate.toISOString(), timeEnd: toDate.toISOString() }
  })
}

/**
 * One page of the charging sessions, newest first. Without `page` and `size` the server returns
 * only the latest 100 sessions of the interval; it rejects `page` below 1 and `size` below 10.
 */
export async function fetchChargingSessionsPage (token: string, page: number, size: number, fromDate: Date, toDate: Date): Promise<unknown> {
  const query = `timeFrom=${encodeURIComponent(fromDate.toISOString())}&timeTo=${encodeURIComponent(toDate.toISOString())}&page=${page}&size=${size}`
  return await fetchProtected(`/central-system/api/v1/device-session-histories/all?${query}`, token)
}
