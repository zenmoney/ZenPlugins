import { fetch, fetchJson } from '../../common/network'
import get from '../../types/get'
import { ClientKeys, crc16, decryptBody, encryptBody, generateClientKeys, sha256Hex } from './crypto'

const apiUrl = 'https://digiapp-r46.vietcombank.com.vn'
const webOrigin = 'https://vcbdigibank.vietcombank.com.vn'
/** `environment.crcKey` of web client 3.5.20.3. */
const crcKey = '6q93-@u9'
/** `environment.publicKey` of web client 3.5.20.3 (stored there as base64 of this PEM). */
const serverPublicKey = [
  '-----BEGIN PUBLIC KEY-----',
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAikqQrIzZJkUvHisjfu5ZCN+TLy//43CIc5hJE709TIK3HbcC9vuc2+PPEtI6peSUGqOnFoYOwl3i8rRdSaK17G2RZN01MIqRIJ/6ac9H4L11dtfQtR7KHqF7KD0fj6vU4kb5+0cwR3RumBvDeMlBOaYEpKwuEY9EGqy9bcb5EhNGbxxNfbUaogutVwG5C1eKYItzaYd6tao3gq7swNH7p6UdltrCpxSwFEvc7douE2sKrPDp807ZG2dFslKxxmR4WHDHWfH0OpzrB5KKWQNyzXxTBXelqrWZECLRypNq7P+1CyfgTSdQ35fdO7M1MniSBT1V33LdhXo73/9qD5e5VQIDAQAB',
  '-----END PUBLIC KEY-----'
].join('\n')

/** Browser fingerprint fields sent by the web client (bowser parse of Chrome on Windows). */
export const browserDevice = { DT: 'WINDOWS_WEB', PM: 'Chrome', OV: '156.0.8078.129', appVersion: '' }
export const browserName = 'Chrome 156.0.8078.129'
const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36'

export interface Endpoint {
  path: string
  mid: number
}

export const endpoints = {
  login: { path: '/authen-service/v1/login', mid: 6 },
  logout: { path: '/authen-service/v1/logout', mid: 7 },
  initNewBrowser: { path: '/authen-service/v1/api-3008', mid: 3008 },
  saveNewBrowser: { path: '/authen-service/v1/api-3009', mid: 3009 },
  sendNewBrowserOtp: { path: '/authen-service/v1/api-3010', mid: 3010 },
  verifyNewBrowserOtp: { path: '/authen-service/v1/api-3011', mid: 3011 },
  accounts: { path: '/bank-service/v2/get-list-account-via-cif', mid: 8 },
  transactionHistory: { path: '/bank-service/v1/transaction-history', mid: 14 }
}

const secretKey = /^(password|captchaValue|otp|user|username|cif|personalCif|mobileId|clientId|cusId|sessionId|browserId|browserToken|clientPubKey|accessKey|ottKey|E|token|rrn|otpPhoneNumber|mobileNo|receiverOTP|customerName|cardHolderName|cusName|cusAddr|cusEmail|cusIdNumber|address|accountName|accountAddr|clientIp|userInfo)$/

const nameKey = /^(customerName|cardHolderName|cusName|accountName|fullName|fullname)$/
/** Customer names seen in earlier payloads; the bank repeats them inside free-text remarks such as transfer notes. */
const knownNames = new Set<string>()

function collectNames (value: unknown): void {
  if (Array.isArray(value)) value.forEach(collectNames)
  else if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (nameKey.test(key) && typeof item === 'string' && item.trim().length >= 3) knownNames.add(item.trim())
      else collectNames(item)
    }
  }
}

function maskValue (value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskValue)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, secretKey.test(key) ? '<redacted>' : maskValue(item)]))
  }
  if (typeof value === 'string') {
    let masked = value
    for (const name of knownNames) masked = masked.split(name).join('<name>')
    return masked
  }
  return value
}

/** Field-level mask for decrypted VCB payloads: credentials, session state and customer identity, including known names in free text. */
export function maskPayload (value: unknown): unknown {
  collectNames(value)
  return maskValue(value)
}

export function createClientKeys (): ClientKeys {
  return generateClientKeys()
}

/**
 * Post one encrypted VCB Digibank API call and return the decrypted response object.
 * `fields` are request fields beyond the endpoint mid, language and browser device fields.
 */
export async function callApi (keys: ClientKeys, endpoint: Endpoint, fields: Record<string, unknown>, username: string): Promise<unknown> {
  const body = { ...fields, mid: endpoint.mid, lang: 'vi', ...browserDevice }
  console.debug('vcb request', endpoint.path, maskPayload(body))
  const response = await fetchJson(apiUrl + endpoint.path, {
    method: 'POST',
    headers: {
      'User-Agent': userAgent,
      Origin: webOrigin,
      Referer: webOrigin + '/',
      'X-Request-ID': String(Date.now()) + String(Math.floor(Math.random() * 100)) + crc16(username).toString(16),
      'X-Channel': 'Web',
      'X-Lim-ID': sha256Hex(username + crcKey)
    },
    body: encryptBody(JSON.stringify({ clientPubKey: keys.publicKey, ...body }), serverPublicKey),
    sanitizeRequestLog: { headers: { 'X-Request-ID': true, 'X-Lim-ID': true }, body: true },
    sanitizeResponseLog: { headers: { 'set-cookie': true }, body: true }
  })
  console.assert(response.status === 200, 'VCB API request failed', { path: endpoint.path, status: response.status })
  const d = get(response.body, 'd')
  const k = get(response.body, 'k')
  const encrypted = typeof d === 'string' && typeof k === 'string'
  const result: unknown = encrypted ? JSON.parse(decryptBody({ d, k }, keys.privateKey)) : response.body
  console.debug('vcb response', endpoint.path, { encrypted }, maskPayload(result))
  console.assert(result !== null && typeof result === 'object', 'VCB API response is not an object', { path: endpoint.path })
  return result
}

/** Download a fresh login captcha image for a client-generated GUID. */
export async function fetchCaptchaImage (captchaToken: string): Promise<Uint8Array> {
  const response = await fetch(`${apiUrl}/utility-service/v2/captcha/MASS/${captchaToken}`, {
    headers: { 'User-Agent': userAgent, Origin: webOrigin, Referer: webOrigin + '/' },
    binaryResponse: true,
    sanitizeResponseLog: { headers: { 'set-cookie': true }, body: true }
  })
  const contentType = get(response.headers, 'content-type')
  console.assert(response.status === 200 && typeof contentType === 'string' && contentType.startsWith('image/'), 'VCB captcha request failed', { status: response.status, contentType })
  return new Uint8Array(response.body as ArrayBuffer)
}
