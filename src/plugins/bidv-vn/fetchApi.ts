import { fetch, fetchJson } from '../../common/network'
import get from '../../types/get'
import { ClientKeys, decryptBody, encryptBody, generateClientKeys, randomString } from './crypto'

const apiUrl = 'https://omnigateway.bidv.com.vn/'
const webOrigin = 'https://smartbanking.bidv.com.vn'
/** `environment.xc9x` of web client 3.15.12.75 (stored there as base64 of this PEM). */
export const serverPublicKey = [
  '-----BEGIN PUBLIC KEY-----',
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAy6bC9ub46VDwZL5rwtbW',
  '2vBlHsqGzn6kr8OX7dKn+jHZxJxHSOGwTlqi+/QsSZ8wbUDkyK66atYB4Y06j1HS',
  'RimLG2zKK6BwqtMwM1VBwepy6nB+JsbobmvDInU/8cArdQRVNwWMHWwV0ZB0a3wp',
  'FCvVSwF61zFh5aG1Gbfvkbwdh4bpRa860MTyK19+rRXboROQmQYXfLWbrsI7vc3Q',
  'FRfgHIdh3baVd0mjmgMhE9yXwzroOxd418aWUQ9eSY1xmEmX9QynG9dYBMl/zzuS',
  'mM6CfJwKdsswKF0vmhRSLOBv+j/jABADcnrcIhcBS3EnTtSXDQPn/O/osqvRu5q',
  'xvQIDAQAB',
  '-----END PUBLIC KEY-----'
].join('\n')

/** Browser fingerprint fields sent by the web client (UA parse of Chrome on Windows) and its version. */
export const browserDevice = { DT: 'WINDOWS_WEB', PM: 'Chrome', OV: '156.0.8078.129', appVersion: '3.15.12.75' }
const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36'
/** UI language of the observed session; it selects the language of `des` messages. */
const language = 'en'

export interface Endpoint {
  path: string
  mid: number
  /** Web client function id of the screen that sends the request. */
  functionId: string
}

/** Paths and mids from the web client's mid map; function ids as observed in the 2026-12-09 capture. */
export const endpoints = {
  login: { path: 'authensrv/auth/login', mid: 1, functionId: '1' },
  crossLogin: { path: 'authensrv/auth/result-cross-login', mid: 30, functionId: '1' },
  logout: { path: 'authensrv/logout-user', mid: 9, functionId: '3' },
  accounts: { path: 'transferinsrv/accounts', mid: 10, functionId: '6' },
  transactionHistory: { path: 'transferinsrv/accounts/history', mid: 12, functionId: '6' },
  cardList: { path: 'cardbanksrv/card/list', mid: 310, functionId: '41' },
  cardDetail: { path: 'cardbanksrv/card/detail', mid: 311, functionId: '41' }
}

/** Identity fields the web client adds to every request. */
export interface RequestIdentity {
  user: string
  browserId: string
  clientId: string
  accessKey: string
}

const secretKey = /^(pin|password|captchaValue|otp|user|cif|primaryCif|clientId|cusIdnumber|sessionId|accessKey|accessToken|token|E|clientPubKey|mobileOtp|name|accName|address|email|dob|issueDate|issuePlace|nationality|avatarUrl|defaultAcc|addrStmt|cardName|mainCardholderName)$/

const nameKey = /^(name|accName|cardName|mainCardholderName)$/
/**
 * Customer names seen in earlier payloads. Remarks repeat the name in either word order and in any case
 * (`9021000000001_BINH TRAN`, `Sent by Binh Tran`), glued to other text (`@VATRAN BINH`) and as the given
 * name alone (`Binh transfers money quickly via Zalo`). A whole name in any word order is masked wherever it
 * occurs; a single name word only when it stands alone, so that `TRAN` does not hide `Transfer`.
 */
const knownNames = new Map<string, string[]>()
let namePattern: RegExp | null = null

function collectNames (value: unknown): void {
  if (Array.isArray(value)) value.forEach(collectNames)
  else if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (nameKey.test(key) && typeof item === 'string') {
        const words = item.trim().toLowerCase().split(/\s+/).filter(word => word.length > 0)
        const id = words.join(' ')
        if (id.length >= 3 && !knownNames.has(id)) {
          knownNames.set(id, words)
          namePattern = null
        }
      } else collectNames(item)
    }
  }
}

function escapeRegExp (text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function wordOrders (words: string[]): string[][] {
  if (words.length > 4) return [words, [...words].reverse()]
  if (words.length <= 1) return [words]
  return words.flatMap((word, index) => wordOrders([...words.slice(0, index), ...words.slice(index + 1)]).map(rest => [word, ...rest]))
}

const letter = 'A-Za-z\u00C0-\u024F\u1E00-\u1EFF'

function buildNamePattern (): RegExp {
  const sequences = new Set<string>()
  const words = new Set<string>()
  for (const nameWords of knownNames.values()) {
    if (nameWords.length > 1) for (const order of wordOrders(nameWords)) sequences.add(order.map(escapeRegExp).join('\\s+'))
    for (const word of nameWords) if (word.length >= 3) words.add(escapeRegExp(word))
  }
  const byLength = (a: string, b: string): number => b.length - a.length
  // Both alternatives may start one character early, so that a whole name wins over its first word at a boundary.
  const sequenceAlternative = sequences.size > 0 ? `([^${letter}])?(?:${[...sequences].sort(byLength).join('|')})` : '(?!)()'
  const wordAlternative = words.size > 0 ? `(^|[^${letter}])(?:${[...words].sort(byLength).join('|')})(?![${letter}])` : '(?!)()'
  return new RegExp(`${sequenceAlternative}|${wordAlternative}`, 'gi')
}

function maskNames (value: string): string {
  if (knownNames.size === 0) return value
  if (namePattern === null) namePattern = buildNamePattern()
  return value.replace(namePattern, (_match, beforeSequence: string | undefined, beforeWord: string | undefined) => `${beforeSequence ?? beforeWord ?? ''}<name>`)
}

function maskValue (value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskValue)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, secretKey.test(key) ? '<redacted>' : maskValue(item)]))
  }
  if (typeof value === 'string') {
    return maskNames(value)
  }
  return value
}

/** Field-level mask for decrypted BIDV payloads: credentials, session state and customer identity, including known names in free text. */
export function maskPayload (value: unknown): unknown {
  collectNames(value)
  return maskValue(value)
}

export function createClientKeys (): ClientKeys {
  return generateClientKeys()
}

/** `makeRequestId` of the web client: 13-digit timestamp and ten random digits. */
function requestId (): string {
  return String(Date.now()).padStart(13, '0') + randomString(10, '0123456789')
}

export interface ApiResult {
  /** Decrypted response object. */
  body: unknown
  /** Session token from the `Authorization` response header, or null when the response has none. */
  accessKey: string | null
}

/**
 * Session token as `handleEventDone` of the web client stores it from the `Authorization` response header:
 * the value is sent back unchanged (`Bearer <JWT>`) unless the header repeats `Bearer`.
 */
function responseAccessKey (headers: unknown): string | null {
  const value = get(headers, 'authorization')
  if (typeof value !== 'string' || value === '') return null
  return (value.match(/Bearer/g) ?? []).length > 1 ? value.replace(/^Bearer\s+/i, '') : value
}

/**
 * Post one encrypted BIDV SmartBanking API call and return the decrypted response object with the session token
 * the bank attached to it. The bank also answers failures with encrypted bodies and non-2xx statuses, so the status
 * is not checked for them here; callers check `code`.
 */
export async function callApi (keys: ClientKeys, endpoint: Endpoint, fields: Record<string, unknown>, identity: RequestIdentity): Promise<ApiResult> {
  const body = {
    ...fields,
    mid: endpoint.mid,
    ...browserDevice,
    E: identity.browserId,
    clientId: identity.clientId,
    lang: language,
    user: identity.user,
    function: endpoint.functionId
  }
  console.debug('bidv request', endpoint.path, maskPayload(body))
  const response = await fetchJson(apiUrl + endpoint.path, {
    method: 'POST',
    headers: {
      'User-Agent': userAgent,
      Origin: webOrigin,
      Referer: webOrigin + '/',
      'X-Request-ID': requestId(),
      Accept: 'application/json',
      'Accept-Language': language,
      Authorization: identity.accessKey,
      'X-channel': 'IB'
    },
    body: { ...encryptBody(JSON.stringify({ clientPubKey: keys.publicKey, ...body }), serverPublicKey), mid: endpoint.mid },
    sanitizeRequestLog: { headers: { Authorization: true }, body: true },
    sanitizeResponseLog: { headers: { 'set-cookie': true, authorization: true }, body: true }
  })
  const d = get(response.body, 'd')
  const k = get(response.body, 'k')
  const encrypted = typeof d === 'string' && typeof k === 'string'
  const result: unknown = encrypted ? JSON.parse(decryptBody({ d, k }, keys.privateKey)) : response.body
  console.debug('bidv response', endpoint.path, { status: response.status, encrypted }, maskPayload(result))
  console.assert(encrypted || response.status === 200, 'BIDV API request failed', { path: endpoint.path, status: response.status })
  console.assert(result !== null && typeof result === 'object', 'BIDV API response is not an object', { path: endpoint.path })
  console.assert(get(result, 'gzip') !== true, 'BIDV API response is compressed', { path: endpoint.path })
  return { body: result, accessKey: responseAccessKey(response.headers) }
}

/** Download a login captcha image for a client-generated GUID, as the web client's `<img>` does. */
export async function fetchCaptchaImage (captchaToken: string): Promise<Uint8Array> {
  const response = await fetch(`${apiUrl}authensrv/captcha/${captchaToken}`, {
    headers: { 'User-Agent': userAgent, Referer: webOrigin + '/' },
    binaryResponse: true,
    sanitizeResponseLog: { headers: { 'set-cookie': true }, body: true }
  })
  const contentType = get(response.headers, 'content-type')
  console.assert(response.status === 200 && typeof contentType === 'string' && contentType.startsWith('image/'), 'BIDV captcha request failed', { status: response.status, contentType })
  return new Uint8Array(response.body as ArrayBuffer)
}
