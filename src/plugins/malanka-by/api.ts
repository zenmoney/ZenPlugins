import { InvalidLoginOrPasswordError } from '../../errors'
import { getArray, getBoolean, getOptArray, getOptString } from '../../types/get'
import {
  fetchBalance,
  fetchChargingSessionsPage,
  fetchLogin,
  fetchPaymentHistoryPage,
  fetchPaymentTypes,
  fetchPaymentVariants,
  SessionRejectedError
} from './fetchApi'
import { Auth, Preferences, WalletHistory } from './models'

const PAGE_SIZE = 100
const MAX_PAGES = 100

// The web client shows its "incorrect username or password" and "email is not registered"
// messages for these login error codes and messages.
const CREDENTIAL_ERROR_CODES = new Set(['INVALID_PASSWORD', 'NOT_FOUND'])
const CREDENTIAL_ERROR_MESSAGES = new Set(['Invalid username or password', 'User not found'])

export function parseSavedAuth (value: unknown): Auth | undefined {
  const token = getOptString(value, 'token')
  const userId = getOptString(value, 'userId')
  return token !== undefined && token !== '' && userId !== undefined && userId !== ''
    ? { token, userId }
    : undefined
}

function getErrorCodes (body: unknown): string[] {
  return (getOptArray(body, 'errors') ?? [])
    .map(error => getOptString(error, 'code'))
    .filter((code): code is string => code !== undefined)
}

function isCredentialRejection (body: unknown): boolean {
  const message = getOptString(body, 'message') ?? getOptString(body, 'error')
  return getErrorCodes(body).some(code => CREDENTIAL_ERROR_CODES.has(code)) ||
    (message !== undefined && CREDENTIAL_ERROR_MESSAGES.has(message))
}

export async function login ({ login, password }: Preferences): Promise<Auth> {
  const response = await fetchLogin(login, password)
  if (!response.ok && isCredentialRejection(response.body)) {
    throw new InvalidLoginOrPasswordError()
  }
  const token = getOptString(response.body, 'token')
  const userId = getOptString(response.body, 'userId')
  console.assert(response.ok && token !== undefined && token !== '' && userId !== undefined && userId !== '', 'Malanka login failed', {
    status: response.status,
    errorCodes: getErrorCodes(response.body),
    message: getOptString(response.body, 'message') ?? getOptString(response.body, 'error'),
    hasToken: token !== undefined,
    hasUserId: userId !== undefined
  })
  return { token: token as string, userId: userId as string }
}

/**
 * Run `work` with the saved token, or log in when there is none. A saved token rejected with
 * HTTP 401 is replaced once by a new login; every new token is persisted before `work` runs.
 */
export async function withSession<T> (
  preferences: Preferences,
  savedAuth: Auth | undefined,
  persistAuth: (auth: Auth) => void,
  work: (auth: Auth) => Promise<T>
): Promise<T> {
  if (savedAuth !== undefined) {
    try {
      return await work(savedAuth)
    } catch (error) {
      if (!(error instanceof SessionRejectedError)) {
        throw error
      }
    }
    console.log('Malanka rejected the saved token, logging in again')
  }
  const auth = await login(preferences)
  persistAuth(auth)
  return await work(auth)
}

export async function fetchWalletBalance (auth: Auth): Promise<unknown> {
  return await fetchBalance(auth.token)
}

async function fetchPayments (token: string, fromDate: Date, toDate: Date): Promise<unknown[]> {
  const payments: unknown[] = []
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const response = await fetchPaymentHistoryPage(token, page, PAGE_SIZE, fromDate, toDate)
    const content = getArray(response, 'content')
    payments.push(...content)
    // The server undercounts the history (131 items reported, 147 returned) and derives `last`
    // from that count, so a full page never ends the history.
    if (getBoolean(response, 'last') && content.length < PAGE_SIZE) {
      return payments
    }
  }
  throw new Error(`Malanka payment history exceeded ${MAX_PAGES} pages`)
}

async function fetchSessions (token: string, fromDate: Date, toDate: Date): Promise<unknown[]> {
  const sessions: unknown[] = []
  // Unlike the payment history, the session pages start from 1.
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const response = await fetchChargingSessionsPage(token, page, PAGE_SIZE, fromDate, toDate)
    console.assert(Array.isArray(response), 'Malanka charging sessions must be an array', { type: typeof response })
    const content = response as unknown[]
    sessions.push(...content)
    if (content.length < PAGE_SIZE) {
      return sessions
    }
  }
  throw new Error(`Malanka charging sessions exceeded ${MAX_PAGES} pages`)
}

export async function fetchWalletHistory (auth: Auth, fromDate: Date, toDate: Date): Promise<WalletHistory> {
  const [paymentTypes, paymentVariants, payments, chargingSessions] = await Promise.all([
    fetchPaymentTypes(auth.token),
    fetchPaymentVariants(auth.token),
    fetchPayments(auth.token, fromDate, toDate),
    fetchSessions(auth.token, fromDate, toDate)
  ])
  return { payments, paymentTypes, paymentVariants, chargingSessions }
}
