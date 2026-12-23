import { fetch, fetchJson, FetchOptions, FetchResponse } from '../../common/network'
import { getOptString } from '../../types/get'

const LOGIN_URL = 'https://sapcrm.beloil.by/ma/loy'
const PAYMENT_URL = 'https://bc.beloil.by/belorusneftpay/payment/api/v5'
// Malanka runs the chargers and accepts the Belorusneft token.
const MALANKA_URL = 'https://apigateway.malankabn.by'

export class SessionRejectedError extends Error {
  constructor () {
    super('Belorusneft rejected the session token with HTTP 401')
    this.name = 'SessionRejectedError'
  }
}

/** Card linking orders carry the customer's email and phone among their parameters. */
export function isCustomerParameter (parameter: unknown): boolean {
  return /^Account(Email|Phone)/.test(getOptString(parameter, 'key') ?? '')
}

/** The services take the token in the `WWW-Authenticate` request header. */
function authorize (token: string): Pick<FetchOptions, 'headers' | 'sanitizeRequestLog'> {
  return {
    headers: { 'WWW-Authenticate': token },
    sanitizeRequestLog: { headers: { 'WWW-Authenticate': true } }
  }
}

/** Send an SMS code; the response holds the token of this login attempt. */
export async function fetchCodeRequest (phone: string): Promise<FetchResponse> {
  return await fetchJson(`${LOGIN_URL}/code_verif/initialization`, {
    method: 'POST',
    // The web client always asks for the iOS message template.
    headers: { Source: 'MA', Platform: 'iOS' },
    body: { phone },
    sanitizeRequestLog: { body: { phone: true } },
    sanitizeResponseLog: { headers: { 'set-cookie': true, 'www-authenticate': true }, body: { token: true, phone: true, email: true } }
  })
}

/** Exchange the SMS code for a session token; the caller classifies failures. */
export async function fetchCodeValidation (challengeToken: string, phone: string, phoneCode: number): Promise<FetchResponse> {
  return await fetchJson(`${LOGIN_URL}/code_verif/validate`, {
    method: 'POST',
    headers: { Source: 'MA', 'WWW-Authenticate': challengeToken },
    body: { phone, phoneCode },
    sanitizeRequestLog: { headers: { 'WWW-Authenticate': true }, body: { phone: true, phoneCode: true } },
    sanitizeResponseLog: { headers: { 'set-cookie': true, 'www-authenticate': true }, body: { token: true, phone: true, email: true } }
  })
}

/** Link the Belorusneft user to the charging service, as the application does after every login. */
export async function fetchMalankaProvision (token: string): Promise<FetchResponse> {
  return await fetch(`${MALANKA_URL}/auth/api/v1/auth/sap/provision`, {
    ...authorize(token),
    method: 'POST',
    // The body has never been captured and may describe the customer.
    sanitizeResponseLog: { body: true }
  })
}

/** The body of a rejected session is not parsed: only the status matters, and the body may be anything. */
function parseProtectedBody (this: FetchResponse, body: string): unknown {
  return this.status === 401 || body === '' ? undefined : JSON.parse(body)
}

async function fetchProtected (url: string, token: string, sanitizeResponseLog?: FetchOptions['sanitizeResponseLog']): Promise<unknown> {
  const response = await fetchJson(url, { ...authorize(token), parse: parseProtectedBody, sanitizeResponseLog })
  // The web client drops its session on 401 from any of the services.
  if (response.status === 401) {
    throw new SessionRejectedError()
  }
  console.assert(response.ok, `Belorusneft ${url.replace(/\?.*$/, '')} failed`, { status: response.status })
  return response.body
}

export async function fetchPaymentCards (token: string): Promise<unknown> {
  return await fetchProtected(`${PAYMENT_URL}/PaymentCard`, token)
}

export async function fetchCardBalance (token: string, cardId: string): Promise<unknown> {
  return await fetchProtected(`${PAYMENT_URL}/PaymentCard/${encodeURIComponent(cardId)}/balance`, token)
}

/** One page of the orders, newest first; pages start from 0. */
export async function fetchOrdersPage (token: string, pageIndex: number, pageSize: number): Promise<unknown> {
  return await fetchProtected(`${PAYMENT_URL}/Order?pageSize=${pageSize}&pageIndex=${pageIndex}`, token, {
    body: {
      data: {
        accountFirstName: true,
        accountLastName: true,
        paymentCardTokenId: true,
        car: true,
        parameters: (parameters: unknown) => Array.isArray(parameters)
          ? parameters.map((parameter: unknown) => isCustomerParameter(parameter) ? { key: getOptString(parameter, 'key'), value: '<hidden>' } : parameter)
          : parameters
      }
    }
  })
}

/** One page of the charging sessions, newest first; the server rejects `page` below 1 and `size` below 10. */
export async function fetchChargingSessionsPage (token: string, page: number, size: number, fromDate: Date, toDate: Date): Promise<unknown> {
  const query = `timeFrom=${encodeURIComponent(fromDate.toISOString())}&timeTo=${encodeURIComponent(toDate.toISOString())}&page=${page}&size=${size}`
  return await fetchProtected(`${MALANKA_URL}/central-system/api/v1/device-session-histories/all?${query}`, token)
}
