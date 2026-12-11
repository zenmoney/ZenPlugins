import forge from 'node-forge'
import { ui } from '../../common/ui'
import { InvalidLoginOrPasswordError, InvalidOtpCodeError, InvalidPreferencesError, UserInteractionError } from '../../errors'
import get, { getArray, getOptBoolean, getOptString, getString } from '../../types/get'
import { ClientKeys } from './crypto'
import { browserName, callApi, createClientKeys, Endpoint, endpoints, fetchCaptchaImage } from './fetchApi'
import { Auth, FetchParams, Preferences, Session } from './models'

/** Encryption keys and the live session of one synchronization. */
export interface Connection {
  keys: ClientKeys
  session: Session
}

const SUCCESS = '00'
/** Observed `login` result for a rejected username or password. */
const INVALID_CREDENTIALS = '3005'
/** Observed `login` result for a browser that has not been confirmed by OTP (TRUST_BROWSER_LOGIN in the web client). */
const UNTRUSTED_BROWSER = '20231'
/** SMS OTP method code in `transaction.listMethods` (web client `getAuthenMethods`). */
const SMS_OTP_METHOD = '1'
/** Page size used by the web client for current (D) accounts. */
const HISTORY_PAGE_SIZE = 10
/** The web client limits one history query to 31 days and the whole history to the last year. */
const HISTORY_WINDOW_DAYS = 31
const MAX_HISTORY_PAGES = 1000
/** Card purchases are dated by purchase day but posted later (1–2 days observed); request this far back. */
const POSTING_LAG_DAYS = 7
const DAY_MS = 86400000
/** Vietnam time, used only to choose request date bounds; returned dates are not interpreted in it. */
const BANK_OFFSET_MS = 7 * 3600000

export function parseAuth (stored: unknown): Auth | undefined {
  const browserId = get(stored, 'browserId')
  return typeof browserId === 'string' && /^[0-9a-f]{32}$/.test(browserId) ? { browserId } : undefined
}

function validatePreferences (preferences: Preferences): void {
  if (typeof preferences.login !== 'string' || preferences.login.trim() === '' ||
    typeof preferences.password !== 'string' || preferences.password === '') {
    throw new InvalidPreferencesError()
  }
}

function randomHex (bytes: number): string {
  return forge.util.bytesToHex(forge.random.getBytesSync(bytes))
}

/** Random GUID in the format of guid-typescript used by the web client for captcha tokens. */
function captchaGuid (): string {
  const hex = randomHex(16)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

function code (response: unknown): string {
  return String(get(response, 'code'))
}

function assertSuccess (response: unknown, endpoint: Endpoint): void {
  console.assert(code(response) === SUCCESS, 'Unexpected VCB response code', { path: endpoint.path, code: get(response, 'code'), des: get(response, 'des') })
}

function sessionFields (session: Session): Record<string, unknown> {
  return {
    user: session.user,
    cif: session.cif,
    ...session.mobileId !== undefined && { mobileId: session.mobileId },
    ...session.clientId !== undefined && { clientId: session.clientId },
    browserId: session.browserId,
    E: session.e,
    sessionId: session.sessionId
  }
}

async function callSession (connection: Connection, endpoint: Endpoint, fields: Record<string, unknown>): Promise<unknown> {
  const response = await callApi(connection.keys, endpoint, { ...fields, ...sessionFields(connection.session) }, connection.session.user)
  const e = get(response, 'E')
  if (e !== undefined) connection.session.e = e
  assertSuccess(response, endpoint)
  return response
}

function parseSession (response: unknown, browserId: string, e: unknown): Session {
  const responseE = get(response, 'E')
  return {
    browserId,
    user: getString(response, 'userInfo.username'),
    cif: getString(response, 'userInfo.cif'),
    mobileId: getOptString(response, 'userInfo.mobileId') ?? undefined,
    clientId: getOptString(response, 'userInfo.clientId') ?? undefined,
    sessionId: getString(response, 'sessionId'),
    e: responseE !== undefined ? responseE : e
  }
}

/**
 * Log in with a captcha answer, confirming the browser by SMS OTP when the bank does not trust it yet.
 * Every login needs the captcha, so synchronization is foreground-only.
 */
export async function login (
  preferences: Preferences,
  storedAuth: unknown,
  persistAuth: (auth: Auth) => void,
  isInBackground: boolean
): Promise<Connection> {
  validatePreferences(preferences)
  if (isInBackground) throw new UserInteractionError()
  let auth = parseAuth(storedAuth)
  if (auth === undefined) {
    auth = { browserId: randomHex(16) }
    persistAuth(auth)
  }
  const keys = createClientKeys()
  const username = preferences.login.trim()

  const captchaToken = captchaGuid()
  const image = await fetchCaptchaImage(captchaToken)
  const captchaValue = await ui.readLine('Nhập mã kiểm tra trong hình', { image })
  if (captchaValue === null || captchaValue.trim() === '') throw new Error('VCB captcha was not entered')

  const response = await callApi(keys, endpoints.login, {
    user: username,
    password: preferences.password,
    captchaToken,
    captchaValue: captchaValue.trim(),
    browserId: auth.browserId
  }, username)
  switch (code(response)) {
    case SUCCESS:
      return { keys, session: parseSession(response, auth.browserId, null) }
    case INVALID_CREDENTIALS:
      throw new InvalidLoginOrPasswordError()
    case UNTRUSTED_BROWSER:
      return await confirmNewBrowser(keys, username, auth.browserId, response)
    default:
      console.assert(false, 'Unexpected VCB login response code', { code: get(response, 'code'), des: get(response, 'des') })
      throw new Error('unreachable')
  }
}

async function confirmNewBrowser (keys: ClientKeys, username: string, browserId: string, loginResponse: unknown): Promise<Connection> {
  const browserToken = get(loginResponse, 'browserToken')
  console.assert(typeof browserToken === 'string' && browserToken !== '', 'VCB untrusted-browser response has no browserToken', {
    fields: Object.keys(loginResponse as object)
  })
  let e = get(loginResponse, 'E') ?? null
  const call = async (endpoint: Endpoint, fields: Record<string, unknown>): Promise<unknown> => {
    const response = await callApi(keys, endpoint, { ...fields, user: username, browserId, E: e }, username)
    const responseE = get(response, 'E')
    if (responseE !== undefined) e = responseE
    return response
  }

  const init = await call(endpoints.initNewBrowser, { browserToken })
  assertSuccess(init, endpoints.initNewBrowser)
  const tranId = getString(init, 'transaction.tranId')
  // The structure of `transaction.listMethods` was not captured; the observed confirmation used SMS.
  console.debug('VCB new-browser confirmation methods', get(init, 'transaction.listMethods'))

  const sent = await call(endpoints.sendNewBrowserOtp, { tranId, type: SMS_OTP_METHOD, browserToken })
  assertSuccess(sent, endpoints.sendNewBrowserOtp)
  const otp = await ui.readLine('Nhập mã OTP ngân hàng gửi qua SMS để xác thực trình duyệt mới', { inputType: 'number' })
  if (otp === null || otp.trim() === '') throw new InvalidOtpCodeError()

  const verified = await call(endpoints.verifyNewBrowserOtp, { tranId, browserToken, otp: otp.trim() })
  assertSuccess(verified, endpoints.verifyNewBrowserOtp)
  const connection = { keys, session: parseSession(verified, browserId, e) }
  if (getOptBoolean(verified, 'allowSave') === true) {
    await callSession(connection, endpoints.saveNewBrowser, { browserName })
  }
  return connection
}

export async function logout (connection: Connection): Promise<void> {
  await callSession(connection, endpoints.logout, {})
}

/** Load the complete account/card graph of the customer. */
export async function fetchAccounts (connection: Connection): Promise<unknown> {
  return await callSession(connection, endpoints.accounts, {})
}

function bankDay (date: Date): number {
  return Math.floor((date.getTime() + BANK_OFFSET_MS) / DAY_MS)
}

function formatBankDay (day: number): string {
  const date = new Date(day * DAY_MS)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}`
}

/**
 * Request bounds in Vietnam posting days: the requested interval widened by one day on each side and by
 * the posting lag before it, never after the bank's current day or earlier than one year back (the web client's limit).
 */
export function historyWindows (fromDate: Date, toDate: Date | null | undefined, now: Date): Array<{ fromDate: string, toDate: string }> {
  const today = bankDay(now)
  const oldestDate = new Date(today * DAY_MS)
  oldestDate.setUTCFullYear(oldestDate.getUTCFullYear() - 1)
  const oldest = Math.round(oldestDate.getTime() / DAY_MS)
  const requested = bankDay(fromDate) - 1 - POSTING_LAG_DAYS
  const first = Math.max(requested, oldest)
  const last = Math.min(toDate == null ? today : bankDay(toDate) + 1 + POSTING_LAG_DAYS, today)
  if (requested < oldest) console.warn('VCB history is limited to one year; earlier dates are not requested')
  const windows = []
  for (let start = first; start <= last; start += HISTORY_WINDOW_DAYS) {
    windows.push({ fromDate: formatBankDay(start), toDate: formatBankDay(Math.min(start + HISTORY_WINDOW_DAYS - 1, last)) })
  }
  return windows
}

/** Load all history pages of one account for the requested interval. */
export async function fetchTransactions (connection: Connection, fetchParams: FetchParams, fromDate: Date, toDate: Date | null | undefined, now = new Date()): Promise<unknown[]> {
  const transactions: unknown[] = []
  for (const window of historyWindows(fromDate, toDate, now)) {
    let pageIndex: unknown = 0
    for (let page = 0; ; page++) {
      console.assert(page < MAX_HISTORY_PAGES, 'VCB history paging did not terminate', { accountNo: fetchParams.accountNo, window })
      const response = await callSession(connection, endpoints.transactionHistory, {
        accountNo: fetchParams.accountNo,
        accountType: fetchParams.accountType,
        fromDate: window.fromDate,
        toDate: window.toDate,
        pageIndex,
        lengthInPage: HISTORY_PAGE_SIZE
      })
      transactions.push(...getArray(response, 'transactions'))
      const nextIndex = get(response, 'nextIndex')
      console.assert((typeof nextIndex === 'string' || typeof nextIndex === 'number') && String(nextIndex) !== '', 'VCB history has no nextIndex', { nextIndex })
      if (String(nextIndex) === '-1') break
      console.assert(String(nextIndex) !== String(pageIndex), 'VCB history nextIndex did not advance', { nextIndex })
      pageIndex = nextIndex
    }
  }
  return transactions
}
