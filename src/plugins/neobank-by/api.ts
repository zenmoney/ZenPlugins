import { generateRandomString } from '../../common/utils'
import { InvalidLoginOrPasswordError, InvalidPreferencesError } from '../../errors'
import get, { getArray, getOptArray, getString } from '../../types/get'
import { fetchBalances, fetchLogin, fetchOverview, fetchStatement } from './fetchApi'
import { AccountsData, FetchParams, Preferences, Session } from './models'

const SUCCESS = '0'
/**
 * `LOGIN_ERROR` of the web client; observed for a login that is not registered. The web client also lists
 * a locked user under this code.
 */
const LOGIN_REJECTED = '10004'
/** `Сессия не найдена`: observed for a session after 17 idle minutes and for a token the bank does not know. */
const SESSION_GONE = ['10001']

const DAY_MS = 86400000
/**
 * Card statements select operations by posting date, which was up to three days after the operation date;
 * the upper bound is moved this far ahead so that operations up to `toDate` are posted within it.
 * The bank accepts bounds in the future.
 */
const POSTING_LAG_DAYS = 7

function errorCode (response: unknown): string {
  return getString(response, 'errorInfo.error')
}

function assertSuccess (response: unknown, method: string): void {
  console.assert(errorCode(response) === SUCCESS, 'Unexpected Neobank response', { method, error: get(response, 'errorInfo.error'), errorText: get(response, 'errorInfo.errorText') })
}

function validatePreferences (preferences: Preferences): Preferences {
  const login = typeof preferences.login === 'string' ? preferences.login.trim() : ''
  if (login === '' || typeof preferences.password !== 'string' || preferences.password === '') {
    throw new InvalidPreferencesError('Укажите логин и пароль интернет-банка Нео Банк Азия')
  }
  return { login, password: preferences.password }
}

const deviceUdidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Stored device identifier, or undefined when it is absent or malformed. */
export function parseDeviceUdid (stored: unknown): string | undefined {
  return typeof stored === 'string' && deviceUdidPattern.test(stored) ? stored : undefined
}

/** A random identifier in the UUID layout of the web client's `DeviceUUID`. */
export function createDeviceUdid (): string {
  const hex = generateRandomString(32, '0123456789abcdef')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** Stored session, or undefined when it is absent or malformed. */
export function parseSession (stored: unknown): Session | undefined {
  const token = get(stored, 'token')
  return typeof token === 'string' && token !== '' ? { token } : undefined
}

/** Log in with the internet banking login and password. No confirmation was requested for a new device. */
async function login (preferences: Preferences, deviceUdid: string): Promise<Session> {
  const { login, password } = validatePreferences(preferences)
  const response = await fetchLogin(login, password, deviceUdid)
  if (errorCode(response) === LOGIN_REJECTED) {
    throw new InvalidLoginOrPasswordError('Неверный логин или пароль интернет-банка Нео Банк Азия')
  }
  assertSuccess(response, 'session/login')
  return { token: getString(response, 'sessionToken') }
}

/**
 * The product overview with a working session, and the balances of its card and current accounts. The stored
 * session is used first; the bank keeps a session for 15 idle minutes, and a later login does not end it. Only when
 * the bank answers that it does not know the session, the plugin logs in with the current preferences and hands the
 * new session to `persistSession` before loading anything with it.
 */
export async function fetchAccounts (preferences: Preferences, deviceUdid: string, storedSession: unknown, persistSession: (session: Session) => void): Promise<AccountsData> {
  let session = parseSession(storedSession)
  let overview: unknown
  if (session !== undefined) {
    overview = await fetchOverview(session.token)
    if (SESSION_GONE.includes(errorCode(overview))) {
      console.log('Neobank session is not valid anymore, logging in again', { error: errorCode(overview) })
      session = undefined
    }
  }
  if (session === undefined) {
    session = await login(preferences, deviceUdid)
    persistSession(session)
    overview = await fetchOverview(session.token)
  }
  assertSuccess(overview, 'products/getUserAccountsOverview')
  const accounts = [
    ...(getOptArray(overview, 'overviewResponse.cardAccount') ?? []).map(account => ({ internalAccountId: getString(account, 'internalAccountId'), kind: 'card' as const })),
    ...(getOptArray(overview, 'overviewResponse.currentAccount') ?? []).map(account => ({ internalAccountId: getString(account, 'internalAccountId'), kind: 'current' as const }))
  ]
  if (accounts.length === 0) {
    return { session, overview, balances: { balances: [] } }
  }
  const balances = await fetchBalances(session.token, accounts)
  assertSuccess(balances, 'products/getAccountsBalances')
  return { session, overview, balances }
}

/**
 * Statement operations of one account. A single request covers the whole interval: three years of history were
 * returned at once and the halves of that interval added up to it. An empty statement has no `operations` field.
 */
export async function fetchTransactions (session: Session, fetchParams: FetchParams, fromDate: Date, toDate?: Date | null, now = new Date()): Promise<unknown[]> {
  const till = new Date((toDate ?? now).getTime() + POSTING_LAG_DAYS * DAY_MS)
  const response = await fetchStatement(session.token, fetchParams, fromDate, till)
  assertSuccess(response, `${fetchParams.kind} statement`)
  return get(response, 'operations') === undefined ? [] : getArray(response, 'operations')
}
