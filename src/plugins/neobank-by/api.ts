import { generateRandomString } from '../../common/utils'
import { InvalidLoginOrPasswordError, InvalidPreferencesError } from '../../errors'
import get, { getArray, getOptArray, getString } from '../../types/get'
import { callLogin, callSessionService } from './fetchApi'
import { AccountsData, FetchParams, Preferences, Session, StatementKind } from './models'

const SUCCESS = '0'
/**
 * `LOGIN_ERROR` of the web client; observed for a login that is not registered. The web client also lists
 * a locked user under this code.
 */
const LOGIN_REJECTED = '10004'

/** `productTypeId` of the web client's product types, used by `products/getAccountsBalances`. */
const BALANCE_PRODUCT_TYPES: Record<string, number> = { cardAccount: 3, currentAccount: 1 }

const statementMethods: Record<StatementKind, string> = {
  card: 'products/getCardAccountStatement',
  current: 'products/getCurrentAccountStatement',
  deposit: 'products/getDepositAccountStatement'
}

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

/** Log in with the internet banking login and password. No confirmation was requested for a new device. */
export async function login (preferences: Preferences, deviceUdid: string): Promise<Session> {
  const { login, password } = validatePreferences(preferences)
  const response = await callLogin(login, password, deviceUdid)
  if (errorCode(response) === LOGIN_REJECTED) {
    throw new InvalidLoginOrPasswordError('Неверный логин или пароль интернет-банка Нео Банк Азия')
  }
  assertSuccess(response, 'session/login')
  return { token: getString(response, 'sessionToken') }
}

/** The product overview requested as the web client does, and the current balances of its card and current accounts. */
export async function fetchAccounts (session: Session): Promise<AccountsData> {
  const overview = await callSessionService(session.token, 'products/getUserAccountsOverview', {
    cardAccount: {},
    currentAccount: {},
    creditAccount: {},
    depositAccount: {},
    additionCardAccount: {},
    corpoCardAccount: {},
    returnStatus: 1,
    stateFilter2: {}
  })
  assertSuccess(overview, 'products/getUserAccountsOverview')
  const accounts = Object.entries(BALANCE_PRODUCT_TYPES).flatMap(([group, productType]) =>
    (getOptArray(overview, `overviewResponse.${group}`) ?? []).map(account => ({ internalAccountId: getString(account, 'internalAccountId'), productType })))
  if (accounts.length === 0) {
    return { overview, balances: { balances: [] } }
  }
  const balances = await callSessionService(session.token, 'products/getAccountsBalances', { accounts })
  assertSuccess(balances, 'products/getAccountsBalances')
  return { overview, balances }
}

/**
 * Statement operations of one account. A single request covers the whole interval: three years of history were
 * returned at once and the halves of that interval added up to it. An empty statement has no `operations` field.
 */
export async function fetchTransactions (session: Session, fetchParams: FetchParams, fromDate: Date, toDate?: Date | null, now = new Date()): Promise<unknown[]> {
  const method = statementMethods[fetchParams.kind]
  const reportData = { from: fromDate.getTime(), till: (toDate ?? now).getTime() + POSTING_LAG_DAYS * DAY_MS }
  // The web client requests a card account statement by the account alone; it includes the operations of every card.
  const body = fetchParams.kind === 'card'
    ? { internalAccountId: fetchParams.internalAccountId, reportData }
    : { currencyCode: fetchParams.currencyCode, internalAccountId: fetchParams.internalAccountId, accountType: fetchParams.accountType, reportData }
  const response = await callSessionService(session.token, method, body)
  assertSuccess(response, method)
  return get(response, 'operations') === undefined ? [] : getArray(response, 'operations')
}
