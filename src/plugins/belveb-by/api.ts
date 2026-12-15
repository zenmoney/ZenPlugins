import forge from 'node-forge'
import { generateUUID } from '../../common/utils'
import { ui } from '../../common/ui'
import { InvalidOtpCodeError, InvalidPreferencesError, UserInteractionError } from '../../errors'
import get, { getArray, getBoolean, getNumber, getOptBoolean, getOptString, getString } from '../../types/get'
import { ApiResponse, fetchSsoApi, fetchUpApi, openRedirect, registerCustomerNames } from './fetchApi'
import { Auth, FetchParams, Preferences } from './models'

const upCallback = 'https://up.by/api/access/oauth2/callback'
const MAX_PAGES = 1000
const PAGE_SIZE = 100
/** The history request accepts at most 365 calendar days; a 366-day period is rejected with DATA_PROCESSING_EXCEPTION. */
const MAX_HISTORY_DAYS = 365
/**
 * `operations-history` sometimes answers 519 OPERATION_TERMINATED, and then keeps failing for every history request of
 * that up.by session, while the same request succeeds in a new session. Renew the session at most this many times.
 */
const MAX_SESSION_RENEWALS = 2
const DAY_MS = 86400000
/** Europe/Minsk has been UTC+3 without daylight saving time since 2011; the web client builds history periods in it. */
const MINSK_OFFSET_MS = 3 * 3600000

/** Authorized up.by session of one synchronization; `api` replaces its token and session when they expire. */
export interface Connection {
  auth: Auth
  accessToken: string
  persistAuth: (auth: Auth) => Promise<void>
  sessionRenewals: number
}

interface Credentials {
  login: string
  password: string
}

interface OAuthEntry {
  clientId: string
  redirectUri: string
  state: string
  url: string
}

function validatePreferences (preferences: Preferences): Credentials {
  const login = typeof preferences.login === 'string' ? preferences.login.trim() : ''
  const password = typeof preferences.password === 'string' ? preferences.password : ''
  if (login === '' || password === '') throw new InvalidPreferencesError()
  return { login, password }
}

/** Validate stored auth; an absent or malformed value starts a new identity. */
export function parseAuth (stored: unknown): Auth | undefined {
  const sessionId = get(stored, 'sessionId')
  const userUuid = get(stored, 'userUuid')
  const pinHash = get(stored, 'pinHash')
  const using2FA = get(stored, 'using2FA')
  if (typeof sessionId !== 'string' || sessionId === '') return undefined
  return {
    sessionId,
    userUuid: typeof userUuid === 'string' && userUuid !== '' ? userUuid : null,
    pinHash: typeof pinHash === 'string' && /^[0-9a-f]{64}$/.test(pinHash) ? pinHash : null,
    using2FA: typeof using2FA === 'boolean' ? using2FA : null
  }
}

function assertOk (response: ApiResponse, context: string): void {
  console.assert(response.status === 200, 'UP Online request failed', { context, status: response.status, code: get(response.body, 'code'), message: get(response.body, 'message') })
}

/** SHA-256 hex of a PIN, as the SSO application hashes it before sending. */
function hashPin (pin: string): string {
  return forge.md.sha256.create().update(pin, 'utf8').digest().toHex()
}

function generatePin (): string {
  const bytes = forge.random.getBytesSync(4)
  const value = ((bytes.charCodeAt(0) << 24) | (bytes.charCodeAt(1) << 16) | (bytes.charCodeAt(2) << 8) | bytes.charCodeAt(3)) >>> 0
  return String(value % 1000000).padStart(6, '0')
}

/**
 * `/api/access/v2/login` returns the token of the up.by session bound to the `Session-ID` header and the
 * `APP_SESSIONID` cookie, or, without such a session, the SSO entry URL with the OAuth request.
 */
async function requestToken (sessionId: string): Promise<{ accessToken: string } | { entry: OAuthEntry }> {
  const response = await fetchUpApi('/access/v2/login', { sessionId })
  assertOk(response, 'access/v2/login')
  const accessToken = get(response.body, 'accessToken')
  if (typeof accessToken === 'string' && accessToken !== '') return { accessToken }
  const url = getString(response.body, 'redirectUri')
  const parsed = new URL(url)
  const clientId = parsed.searchParams.get('client_id')
  const redirectUri = parsed.searchParams.get('redirect_uri')
  const state = parsed.searchParams.get('state')
  console.assert(parsed.origin === 'https://sso.up.by' && clientId !== null && redirectUri === upCallback && state !== null,
    'Unexpected UP Online SSO entry URL', { origin: parsed.origin, path: parsed.pathname, clientId, redirectUri })
  return { entry: { clientId: clientId ?? '', redirectUri: redirectUri ?? '', state: state ?? '', url } }
}

/** Open the SSO entry page and register the OAuth request in the SSO session, as the SSO application does on start. */
async function startSso (entry: OAuthEntry, userUuid: string | null): Promise<{ knowsDevicePin: boolean }> {
  await openRedirect(entry.url)
  const params = await fetchSsoApi('/auth/login/params', 'POST', {
    clientId: entry.clientId,
    redirectUri: entry.redirectUri,
    ...userUuid !== null && { userUuid },
    state: entry.state
  })
  assertOk(params, 'auth/login/params')
  // Observed: `correctUser` and `usingPIN` are both true for a device with a PIN and both false without `userUuid`.
  return { knowsDevicePin: getBoolean(params.body, 'correctUser') && getBoolean(params.body, 'usingPIN') }
}

/**
 * Finish the OAuth flow: the up.by callback stores the session in `APP_SESSIONID` and redirects to the web client;
 * the token is then read from `/api/access/v2/login` as the web client does.
 */
async function completeOAuth (redirectUri: string, sessionId: string): Promise<string> {
  console.assert(redirectUri.startsWith(upCallback + '?'), 'Unexpected UP Online SSO redirect', { path: redirectUri.split('?')[0] })
  const callback = await openRedirect(redirectUri)
  console.assert(callback.status === 302 && callback.location !== null && /^https:\/\/up\.by\/home\?token=/.test(callback.location),
    'UP Online OAuth callback did not create a session', { status: callback.status, location: callback.location?.split('?')[0] })
  const token = await requestToken(sessionId)
  console.assert('accessToken' in token, 'UP Online returned no token after the OAuth callback')
  return 'accessToken' in token ? token.accessToken : ''
}

/** Rejected login value: `400 { message, attemptCount, valid: false }`, observed for a wrong PIN. */
function isRejectedLogin (response: ApiResponse): boolean {
  return response.status === 400 && get(response.body, 'valid') === false && typeof get(response.body, 'attemptCount') === 'number'
}

/** Log in with the device PIN; `null` when the SSO rejects it. */
async function pinLogin (pinHash: string, sessionId: string): Promise<string | null> {
  const response = await fetchSsoApi('/auth/login', 'POST', { valueType: 'PIN', value: pinHash })
  if (isRejectedLogin(response)) {
    console.info('UP Online rejected the device PIN', { attemptCount: get(response.body, 'attemptCount') })
    return null
  }
  assertOk(response, 'auth/login PIN')
  console.assert(getOptBoolean(response.body, 'using2FA') !== true, 'UP Online asks for an SMS code after a PIN login')
  return await completeOAuth(getString(response.body, 'redirectUri'), sessionId)
}

/**
 * Log in to UP Online. Hot authorization uses the persisted up.by session and, once it has expired, the PIN that
 * this connection created for its device in the SSO: the SSO lets a known device (`userUuid`) log in with that PIN
 * without an SMS code. Cold authorization uses the login and password, asks for the SMS code when the customer has
 * two-factor authentication, and creates the device PIN when the SSO asks for it.
 */
export async function login (
  preferences: Preferences,
  storedAuth: unknown,
  persistAuth: (auth: Auth) => Promise<void>,
  isInBackground: boolean
): Promise<Connection> {
  const credentials = validatePreferences(preferences)
  let auth = parseAuth(storedAuth)
  if (auth === undefined) {
    auth = { sessionId: generateUUID(), userUuid: null, pinHash: null, using2FA: null }
    await persistAuth(auth)
  }

  const token = await requestToken(auth.sessionId)
  if ('accessToken' in token) return { auth, accessToken: token.accessToken, persistAuth, sessionRenewals: 0 }

  const { knowsDevicePin } = await startSso(token.entry, auth.userUuid)
  if (auth.pinHash !== null) {
    const accessToken = knowsDevicePin ? await pinLogin(auth.pinHash, auth.sessionId) : null
    if (accessToken !== null) return { auth, accessToken, persistAuth, sessionRenewals: 0 }
    if (!knowsDevicePin) console.info('UP Online no longer knows the device PIN')
    auth = { ...auth, pinHash: null }
    await persistAuth(auth)
  }

  // A password login sends an SMS code to customers with two-factor authentication.
  if (isInBackground && auth.using2FA !== false) throw new UserInteractionError()
  const result = await passwordLogin(credentials, auth, persistAuth)
  return { auth: result.auth, accessToken: result.accessToken, persistAuth, sessionRenewals: 0 }
}

async function passwordLogin (credentials: Credentials, initialAuth: Auth, persistAuth: (auth: Auth) => Promise<void>): Promise<{ auth: Auth, accessToken: string }> {
  const response = await fetchSsoApi('/auth/login', 'POST', { valueType: 'PASSWORD', value: credentials.password, userName: credentials.login })
  assertOk(response, 'auth/login password')
  const using2FA = getOptBoolean(response.body, 'using2FA') === true
  let auth: Auth = { ...initialAuth, userUuid: getString(response.body, 'userUuid'), using2FA }
  await persistAuth(auth)

  let redirectUri = getOptString(response.body, 'redirectUri')
  if (using2FA) {
    const code = await ui.readLine('Введите код из SMS, отправленного Банком БелВЭБ', { inputType: 'number' })
    if (code === null || code.trim() === '') throw new InvalidOtpCodeError()
    const sms = await fetchSsoApi('/auth/sms-code', 'POST', { smsCode: Number(code.trim()) })
    assertOk(sms, 'auth/sms-code')
    redirectUri = getOptString(sms.body, 'redirectUri')
  }

  if (redirectUri === undefined) {
    // Before it completes the first login of a device, the SSO asks for a PIN for it (the web client asks the
    // customer to choose one). The PIN is generated here and only its hash is kept.
    const pinHash = hashPin(generatePin())
    const pin = await fetchSsoApi('/pin', 'PUT', { valueType: 'PIN', value: pinHash, userName: credentials.login })
    assertOk(pin, 'pin')
    auth = { ...auth, userUuid: getOptString(pin.body, 'userUuid') ?? auth.userUuid, pinHash }
    await persistAuth(auth)
    redirectUri = getString(pin.body, 'redirectUri')
  }
  return { auth, accessToken: await completeOAuth(redirectUri, auth.sessionId) }
}

/** Start a new up.by session of this device with its PIN, as needed after a failed session; the password is not used. */
async function renewSession (connection: Connection): Promise<void> {
  console.assert(connection.auth.pinHash !== null, 'UP Online session cannot be renewed without a device PIN')
  const auth = { ...connection.auth, sessionId: generateUUID() }
  const token = await requestToken(auth.sessionId)
  console.assert(!('accessToken' in token), 'UP Online returned a token for a new Session-ID')
  if ('accessToken' in token) return
  const { knowsDevicePin } = await startSso(token.entry, auth.userUuid)
  console.assert(knowsDevicePin, 'UP Online no longer knows the device PIN')
  const accessToken = await pinLogin(auth.pinHash ?? '', auth.sessionId)
  console.assert(accessToken !== null, 'UP Online rejected the device PIN during a session renewal')
  await connection.persistAuth(auth)
  connection.auth = auth
  connection.accessToken = accessToken ?? ''
}

/**
 * Call the up.by API within the connection. The token lives 20 minutes; on 401 the web client asks
 * `/api/access/v2/login` for a new token of the same session, and the session itself is renewed with the PIN when
 * it has expired too.
 */
async function callApi (connection: Connection, path: string, body?: unknown): Promise<ApiResponse> {
  const send = async (): Promise<ApiResponse> => await fetchUpApi(path, {
    sessionId: connection.auth.sessionId,
    accessToken: connection.accessToken,
    ...body !== undefined && { method: 'POST', body }
  })
  let response = await send()
  if (response.status === 401) {
    const token = await requestToken(connection.auth.sessionId)
    if ('accessToken' in token) {
      connection.accessToken = token.accessToken
    } else {
      await renewSession(connection)
    }
    response = await send()
  }
  return response
}

/** Load all pages of a product list (`{ data, pagination: [{ pageOffset, pageSize, totalObject }] }`). */
async function fetchPagedList (connection: Connection, path: string): Promise<unknown[]> {
  const items: unknown[] = []
  for (let page = 0, offset = 0; ; page++) {
    console.assert(page < MAX_PAGES, 'UP Online list paging did not terminate', { path })
    const response = await callApi(connection, `${path}?pageOffset=${offset}&pageSize=${PAGE_SIZE}`)
    assertOk(response, path)
    const pageItems = getArray(response.body, 'data')
    items.push(...pageItems)
    const pagination = getArray(response.body, 'pagination')[0]
    const next = getNumber(pagination, 'pageOffset') + getNumber(pagination, 'pageSize')
    if (next >= getNumber(pagination, 'totalObject')) break
    console.assert(pageItems.length > 0, 'UP Online returned an empty page before the end of the list', { path, offset })
    offset = next
  }
  return items
}

export interface Products {
  accounts: unknown[]
  deposits: unknown[]
  /** `fullName` and `shortName` of the profile; postings of the customer's own payments repeat them. */
  customerNames: string[]
}

/**
 * Current accounts with their cards (`/account/accounts`) and deposits (`/deposit/deposit`). Credits and precious
 * metal accounts have not been observed; their presence in the product summary is reported in the log and they are
 * not imported.
 */
export async function fetchProducts (connection: Connection): Promise<Products> {
  // The web client loads the profile first; only the customer's names are used, to keep them out of logs and comments.
  const profile = await callApi(connection, '/profile/client-profile')
  assertOk(profile, '/profile/client-profile')
  const customerNames = ['fullName', 'shortName'].map(key => getOptString(profile.body, key) ?? '').filter(name => name !== '')
  registerCustomerNames(customerNames)
  const summary = await callApi(connection, '/products/products')
  assertOk(summary, '/products/products')
  const unsupported = { credits: getArray(summary.body, 'credits').length, preciousMetalAccounts: getArray(summary.body, 'preciousMetalAccounts').length }
  if (unsupported.credits > 0 || unsupported.preciousMetalAccounts > 0) {
    console.warn('UP Online credits and precious metal accounts are not supported and are not imported', unsupported)
  }
  const accounts = await fetchPagedList(connection, '/account/accounts')
  const deposits = await fetchPagedList(connection, '/deposit/deposit')
  return { accounts, deposits, customerNames }
}

function minskDayNumber (date: Date): number {
  return Math.floor((date.getTime() + MINSK_OFFSET_MS) / DAY_MS)
}

/** Start or end of a Minsk day as the web client's history filter formats it. */
function minskDayBoundary (day: number, end: boolean): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10) + (end ? 'T23:59:59.999+03:00' : 'T00:00:00.000+03:00')
}

function isTerminatedHistory (response: ApiResponse): boolean {
  return response.status === 519 && get(response.body, 'code') === 'OPERATION_TERMINATED'
}

/**
 * Load the `operations-history` records of one current account or deposit (by IBAN) for the Minsk days covering
 * `fromDate`…`toDate`, newest period first, in periods of at most 365 days. A missing `toDate` means today: the request
 * needs an end date and the history has no later operations.
 */
export async function fetchTransactions (connection: Connection, fetchParams: FetchParams, fromDate: Date, toDate: Date | undefined, now = new Date()): Promise<unknown[]> {
  const firstDay = minskDayNumber(fromDate)
  const records: unknown[] = []
  for (let periodEnd = minskDayNumber(toDate ?? now); periodEnd >= firstDay; periodEnd -= MAX_HISTORY_DAYS) {
    const periodStart = Math.max(firstDay, periodEnd - MAX_HISTORY_DAYS + 1)
    for (let page = 0, offset = 0; ; page++) {
      console.assert(page < MAX_PAGES, 'UP Online history paging did not terminate')
      const body = {
        filters: { dateFrom: minskDayBoundary(periodStart, false), dateTo: minskDayBoundary(periodEnd, true), account: fetchParams.iban },
        pagination: [{ pageOffset: offset, pageSize: PAGE_SIZE }]
      }
      let response = await callApi(connection, '/history/operations-history', body)
      while (isTerminatedHistory(response) && connection.sessionRenewals < MAX_SESSION_RENEWALS) {
        console.info('UP Online history failed in this session; starting a new session', { renewal: connection.sessionRenewals + 1 })
        connection.sessionRenewals++
        await renewSession(connection)
        response = await callApi(connection, '/history/operations-history', body)
      }
      assertOk(response, 'operations-history')
      const pageRecords = getArray(response.body, 'history')
      records.push(...pageRecords)
      const pagination = getArray(response.body, 'pagination')[0]
      const next = getNumber(pagination, 'pageOffset') + getNumber(pagination, 'pageSize')
      if (next >= getNumber(pagination, 'totalObject')) break
      console.assert(pageRecords.length > 0, 'UP Online returned an empty history page before the end', { offset })
      offset = next
    }
  }
  return records
}
