import { delay } from '../../common/utils'
import { ui } from '../../common/ui'
import { BankMessageError, InvalidPreferencesError, TemporaryError, UserInteractionError } from '../../errors'
import get, { getArray, getOptString, getString } from '../../types/get'
import { ClientKeys, randomString } from './crypto'
import { ApiResult, callApi, createClientKeys, Endpoint, endpoints, fetchCaptchaImage, RequestIdentity } from './fetchApi'
import { Auth, FetchParams, Preferences, Session } from './models'

/** Encryption keys and the live session of one synchronization. */
export interface Connection {
  keys: ClientKeys
  session: Session
}

const SUCCESS = '00'
/** `result-cross-login` (mid 30) while the customer has not confirmed the login in the app (`WAITING_USER_CONFIRM`). */
const WAITING_USER_CONFIRM = '88'
/** Observed when the session was taken over by the BIDV app (`EXPIRED_SESSION`, codeFull `SESSION-98`). */
const EXPIRED_SESSION = '98'
/** `loginType` values of the web client: a normal login returns the session directly. */
const NORMAL_LOGIN = '1'
/** `loginType` values that the web client sends to app confirmation (`xac_thuc_MB` and `trust_trinh_duyet`). */
const APP_CONFIRMATION_LOGIN = ['8', '15']
/** Fallback when `crossLoginExpire` is absent; 120 seconds were observed. */
const DEFAULT_CROSS_LOGIN_SECONDS = 120
/** The server holds `result-cross-login` for about 10 seconds; never poll faster than this. */
const MIN_POLL_INTERVAL_MS = 2000
const MAX_HISTORY_PAGES = 1000
/** Card purchases are dated by the purchase moment but posted 1–2 days later; read this far before the start date. */
const POSTING_LAG_DAYS = 7
const DAY_MS = 86400000
/** Vietnam time, used only to choose the request date; returned dates are not interpreted in it. */
const BANK_OFFSET_MS = 7 * 3600000

function validatePreferences (preferences: Preferences): string {
  const user = typeof preferences.login === 'string' ? preferences.login.trim() : ''
  if (!/^\d{9,12}$/.test(user) || typeof preferences.password !== 'string' || preferences.password === '') {
    throw new InvalidPreferencesError()
  }
  return user
}

/** Keep stored identity only for the same phone number: the browser id ends with it. */
export function parseAuth (stored: unknown, user: string): Auth | undefined {
  const browserId = get(stored, 'browserId')
  const clientId = get(stored, 'clientId')
  if (typeof browserId !== 'string' || browserId.length !== 10 + user.length || !browserId.endsWith(user) || typeof clientId !== 'string') {
    return undefined
  }
  return { browserId, clientId }
}

/** Random GUID in the format of guid-typescript `Guid.create()` used by the web client for captcha tokens. */
function captchaGuid (): string {
  const hex = randomString(32, '0123456789abcdef')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

function code (response: unknown): string {
  return String(get(response, 'code'))
}

function assertSuccess (response: unknown, endpoint: Endpoint): void {
  if (code(response) === EXPIRED_SESSION) {
    throw new BankMessageError(getOptString(response, 'des') ?? 'Session expired')
  }
  console.assert(code(response) === SUCCESS, 'Unexpected BIDV response code', { path: endpoint.path, code: get(response, 'code'), codeFull: get(response, 'codeFull'), des: get(response, 'des') })
}

function identity (session: Session): RequestIdentity {
  return { user: session.user, browserId: session.browserId, clientId: session.clientId, accessKey: session.accessKey }
}

/**
 * Call the API within a session. Like the web client, keep the token of the latest response that carries one:
 * the bank renews it with each response.
 */
async function callSession (connection: Connection, endpoint: Endpoint, fields: Record<string, unknown>): Promise<unknown> {
  const { body, accessKey } = await callApi(connection.keys, endpoint, fields, identity(connection.session))
  if (accessKey !== null) connection.session.accessKey = accessKey
  assertSuccess(body, endpoint)
  return body
}

/**
 * The session token is the `Authorization` header of the login result; the `accessKey` body field is a different
 * value that the bank rejects. The confirmation result (mid 30) carries a new `clientId`; the login result of a
 * trusted browser (mid 1, `loginType` 1) has none, and the web client keeps the stored one.
 */
function parseSession ({ body, accessKey }: ApiResult, user: string, auth: Auth): Session {
  console.assert(accessKey !== null, 'BIDV login result has no session token')
  return {
    user,
    browserId: auth.browserId,
    clientId: getOptString(body, 'clientId') ?? auth.clientId,
    accessKey: accessKey ?? ''
  }
}

/**
 * Log in with a captcha answer. A browser the bank does not know yet needs the customer to confirm the login
 * in the BIDV app; the confirmed browser identity is persisted, so later logins need the captcha only.
 * Every login needs the captcha, so synchronization is foreground-only.
 */
export async function login (
  preferences: Preferences,
  storedAuth: unknown,
  persistAuth: (auth: Auth) => void,
  isInBackground: boolean
): Promise<Connection> {
  const user = validatePreferences(preferences)
  if (isInBackground) throw new UserInteractionError()
  const auth = parseAuth(storedAuth, user) ?? { browserId: '', clientId: '' }
  const keys = createClientKeys()

  const captchaToken = captchaGuid()
  const image = await fetchCaptchaImage(captchaToken)
  const captchaValue = await ui.readLine('Nhập mã kiểm tra trong hình', { image })
  if (captchaValue === null || captchaValue.trim() === '') throw new Error('BIDV captcha was not entered')

  const result = await callApi(keys, endpoints.login, {
    user,
    pin: preferences.password,
    captchaToken,
    captchaValue: captchaValue.trim()
  }, { user, browserId: auth.browserId, clientId: auth.clientId, accessKey: '' })
  assertSuccess(result.body, endpoints.login)
  const loginType = String(get(result.body, 'loginType'))

  let session: Session
  if (loginType === NORMAL_LOGIN) {
    session = parseSession(result, user, auth)
  } else if (APP_CONFIRMATION_LOGIN.includes(loginType)) {
    session = await confirmInApp(keys, user, auth, result, persistAuth)
  } else {
    console.assert(false, 'Unsupported BIDV login type', { loginType, des: get(result.body, 'des') })
    throw new Error('unreachable')
  }
  persistAuth({ browserId: session.browserId, clientId: session.clientId })
  return { keys, session }
}

/**
 * Wait until the customer confirms this login in the BIDV app (`result-cross-login`, mid 30).
 * The web client attaches a new browser id right after the login response, before the first poll;
 * it is persisted at once so that the confirmation is not lost if a later step fails.
 */
async function confirmInApp (keys: ClientKeys, user: string, auth: Auth, loginResult: ApiResult, persistAuth: (auth: Auth) => void): Promise<Session> {
  const token = getString(loginResult.body, 'token')
  const expireSeconds = Number(getOptString(loginResult.body, 'crossLoginExpire') ?? DEFAULT_CROSS_LOGIN_SECONDS)
  // The web client sends the token of the login result while it waits for the confirmation.
  let accessKey = loginResult.accessKey ?? ''
  let browserId = auth.browserId
  if (browserId === '') {
    browserId = randomString(10) + user
    persistAuth({ browserId, clientId: auth.clientId })
  }
  await ui.alert('Mở ứng dụng BIDV SmartBanking và xác nhận đăng nhập, sau đó nhấn OK. Không mở lại ứng dụng cho đến khi đồng bộ xong.')
  const deadline = Date.now() + expireSeconds * 1000
  for (;;) {
    const started = Date.now()
    const result = await callApi(keys, endpoints.crossLogin, { user, token }, { user, browserId, clientId: auth.clientId, accessKey })
    if (code(result.body) !== WAITING_USER_CONFIRM) {
      assertSuccess(result.body, endpoints.crossLogin)
      return parseSession(result, user, { browserId, clientId: auth.clientId })
    }
    accessKey = result.accessKey ?? accessKey
    if (Date.now() >= deadline) {
      throw new TemporaryError('Đăng nhập chưa được xác nhận trên ứng dụng BIDV SmartBanking')
    }
    const elapsed = Date.now() - started
    if (elapsed < MIN_POLL_INTERVAL_MS) await delay(MIN_POLL_INTERVAL_MS - elapsed)
  }
}

export async function logout (connection: Connection): Promise<void> {
  await callSession(connection, endpoints.logout, {})
}

/** Load the account list (mid 10) with all account types. */
export async function fetchAccounts (connection: Connection): Promise<unknown> {
  return await callSession(connection, endpoints.accounts, { accType: '' })
}

/** Card types requested by the web client's card list: every type it shows. */
const ALL_CARD_TYPES = '1,2,3,4,7,5,6'
/** Domestic (1) and international (2) debit cards; only their details have been observed. */
const DEBIT_CARD_TYPES = ['1', '2']

/**
 * Details of the customer's debit cards (`card/detail`, mid 311); their `listAcc` names the linked accounts.
 * Other card types are skipped with a warning: their details have not been observed, and credit cards are not
 * linked to current accounts.
 */
export async function fetchDebitCardDetails (connection: Connection): Promise<unknown[]> {
  const list = await callSession(connection, endpoints.cardList, { cardType: ALL_CARD_TYPES })
  const details: unknown[] = []
  for (const card of getArray(list, 'lst')) {
    const cardType = getString(card, 'cardType')
    if (!DEBIT_CARD_TYPES.includes(cardType)) {
      console.warn('BIDV card type is not supported and skipped', { cardType })
      continue
    }
    details.push(await callSession(connection, endpoints.cardDetail, { cardType, cardNo: getString(card, 'cardNo') }))
  }
  return details
}

function bankDay (date: Date): number {
  return Math.floor((date.getTime() + BANK_OFFSET_MS) / DAY_MS)
}

function formatBankDay (day: number): string {
  const date = new Date(day * DAY_MS)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`
}

/** Day number of a `DD/MM/YYYY` posting date. */
function postingDay (txnDate: string): number {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(txnDate)
  console.assert(match !== null, 'Unexpected BIDV transaction date', { txnDate })
  const [, day, month, year] = match as RegExpExecArray
  return Date.UTC(Number(year), Number(month) - 1, Number(day)) / DAY_MS
}

/**
 * Load history rows of one account, newest first, until the posting day of the last loaded row is earlier than
 * the start date minus the posting lag. Pages are chained by the last row, as the web client's "View more" does.
 */
export async function fetchTransactions (connection: Connection, fetchParams: FetchParams, fromDate: Date, now = new Date()): Promise<unknown[]> {
  const oldestDay = bankDay(fromDate) - 1 - POSTING_LAG_DAYS
  const rows: unknown[] = []
  let cursor = { moreRecord: 'N', nextRunbal: '', postingDate: '', postingOrder: '' }
  for (let page = 0; ; page++) {
    console.assert(page < MAX_HISTORY_PAGES, 'BIDV history paging did not terminate', { accNo: fetchParams.accNo })
    const response = await callSession(connection, endpoints.transactionHistory, {
      accNo: fetchParams.accNo,
      toDate: formatBankDay(bankDay(now)),
      fromDate: '',
      ...cursor,
      accType: fetchParams.accType
    })
    const pageRows = getArray(response, 'txnList')
    rows.push(...pageRows)
    const moreRecord = get(response, 'moreRecord')
    console.assert(moreRecord === 'Y' || moreRecord === 'N', 'Unexpected BIDV moreRecord', { moreRecord })
    if (moreRecord === 'N' || pageRows.length === 0) break
    const last = pageRows[pageRows.length - 1]
    if (postingDay(getString(last, 'txnDate')) < oldestDay) break
    cursor = {
      moreRecord: 'Y',
      nextRunbal: getString(last, 'balance'),
      postingDate: getString(last, 'postingDate'),
      postingOrder: getString(last, 'postingOrder')
    }
  }
  return rows
}
