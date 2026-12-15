import { fetchJson } from '../../common/network'
import { addTrustedCertificates } from '../../common/network/tls'

/** Web client UP Online (bundle 2fe157cbc449e7632531) and its SSO application (bundle 0cb1343206debe45fd67). */
const upOrigin = 'https://up.by'
const ssoOrigin = 'https://sso.up.by'
const userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

/**
 * GlobalSign GCC R46 AlphaSSL CA 2025 (valid until 2029-06-23), issuer of the `*.up.by` certificate.
 * up.by and sso.up.by send only their own certificate without this intermediate one, so clients that do not
 * fetch missing intermediates (Node.js) reject the connection with UNABLE_TO_VERIFY_LEAF_SIGNATURE.
 */
const intermediateCertificate = `-----BEGIN CERTIFICATE-----
MIIFfjCCA2agAwIBAgIRAIRDWG9jliZDgTN8gBouYRgwDQYJKoZIhvcNAQELBQAw
RjELMAkGA1UEBhMCQkUxGTAXBgNVBAoTEEdsb2JhbFNpZ24gbnYtc2ExHDAaBgNV
BAMTE0dsb2JhbFNpZ24gUm9vdCBSNDYwHhcNMjUwOTE3MDI1NTMwWhcNMjkwNjIz
MDAwMDAwWjBWMQswCQYDVQQGEwJCRTEZMBcGA1UEChMQR2xvYmFsU2lnbiBudi1z
YTEsMCoGA1UEAxMjR2xvYmFsU2lnbiBHQ0MgUjQ2IEFscGhhU1NMIENBIDIwMjUw
ggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQCV0s/1NfwruxzhrfoOWN/B
V8j/6KxInyuIpVJ50pmHimyU5ACjC4ST2ZyU2Ltggfc/ydc1OrTUqDyoTGjWOazH
obK+GQQtBd+MUEykZbnVCfNj14Um7UiqTGOFaOK551Etd9aE/F9/hYl+4XMXJPqC
+V3ziJbO0QQcL4/wZBvqbW3xZjqb/bcLKHttfNF+JMmO+DrT9VWyomNWVeC3Grs4
DybZLgs4RVmg8sp/Ic0quOdBjIhE+W0jYbUW6Z9HP9q2lh7UVCwn1rZ1mFTRhIXa
shGqL43uXnXfRls3T93w2dnCpgTundq28WmWuzb/RZ6kHvALQmu8f891gHfbb+kb
AgMBAAGjggFVMIIBUTAOBgNVHQ8BAf8EBAMCAYYwEwYDVR0lBAwwCgYIKwYBBQUH
AwEwEgYDVR0TAQH/BAgwBgEB/wIBADAdBgNVHQ4EFgQUo0yssb+0iO2LdNhfNDjJ
6QolnnswHwYDVR0jBBgwFoAUA1yrc4GHqMywptWU4jaWSf8FmSwwewYIKwYBBQUH
AQEEbzBtMC4GCCsGAQUFBzABhiJodHRwOi8vb2NzcC5nbG9iYWxzaWduLmNvbS9y
b290cjQ2MDsGCCsGAQUFBzAChi9odHRwOi8vc2VjdXJlLmdsb2JhbHNpZ24uY29t
L2NhY2VydC9yb290cjQ2LmNydDA2BgNVHR8ELzAtMCugKaAnhiVodHRwOi8vY3Js
Lmdsb2JhbHNpZ24uY29tL3Jvb3RyNDYuY3JsMCEGA1UdIAQaMBgwCAYGZ4EMAQIB
MAwGCisGAQQBoDIKAQMwDQYJKoZIhvcNAQELBQADggIBAFidiFkGjaslf0o1kWbY
Y1Fe0N/OtR28cj5js0b6mhb0AXgyi8m3IOBBnHFsyGb/OGpGlsfnyOCNHNc4p12Z
f8tqkqtd1qh2oks7+MvEAatwDy4NMlQYmjRpdTzTu6+HFv3waK+UOHbm1NC5s5fb
lPjio082KdjQsG+isWSCUGP7hjVjTcPioy5v0HJDYzmbX1oro7fa7potZ4vjNPRI
mMH2St+E2OphOO4NkrllXtSUw5ThyiFaymFIvWfSXSWOHIcK3HwOlUxgpgrJMDi0
ZuKX3W2+wDVRmrPJXgaX+6R/uBqtdMi2O+ebkjmS5zyk2U7sHsaa9lPQz3PS5hBv
aeW0FHeJK4Yc2yeQ/HBRL3YORG5JQdH1+P/+OJnv7s10Qjipe0tPwHccfMSprzRs
0t/2wG3b2GdTBX9JJjxWp3SJs/Bib7ScMJYyMMgrUBQ/BSCreEpvKvrsw2SAsPwY
dx7fjCpsFBM0Tdrqzc1HUm/qNgETPA6tWTMn+27ot19Q94KpnEHYL1hRyCJ5JB/6
OWVNCbn2YhtwJON6787ZbkVHOz9itAZKajPNH/nO/wB4gtlhnQb1yhZ6nG6LZAsu
gJBL58/BSqH1KWGnHyp9s7VwFJPI3LoSEqLd5BryAOQg/5P5uW339YFmbJCcqS3G
3CVvDrQnx+qrRlxBrS/QeigQ
-----END CERTIFICATE-----`

export async function trustBankCertificates (): Promise<void> {
  await addTrustedCertificates([intermediateCertificate])
}

export interface ApiResponse {
  status: number
  body: unknown
}

/** Replace the values of the listed query parameters, keeping the rest of the URL readable in logs. */
function redactQuery (keys: string[]): (url: unknown) => unknown {
  return url => {
    if (typeof url !== 'string') return url
    return keys.reduce((result, key) => result.replace(new RegExp(`([?&]${key}=)[^&#]*`, 'g'), '$1<redacted>'), url)
  }
}

/** `Local-Time` header of the web client: device time as `yyyy-MM-dd'T'HH:mm:ssXXX`. */
function formatLocalTime (date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  const offset = -date.getTimezoneOffset()
  const sign = offset >= 0 ? '+' : '-'
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`
}

const sessionHeaderMask = { Authorization: true, 'Session-ID': true, Cookie: true }
const responseHeaderMask = { 'set-cookie': true, location: redactQuery(['token', 'code']) }

const letter = 'А-Яа-яЁёA-Za-z'
let customerNamePattern: RegExp | null = null

function escapeRegExp (text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Remember the customer's names from the profile: account postings repeat the full name in free text
 * (`... БЕЗ НДС <SURNAME NAME PATRONYMIC>`, `зачис.в деп.... <deposit> <SURNAME NAME PATRONYMIC>`).
 * A whole name is masked wherever it occurs, a single name word only as a separate word.
 */
export function registerCustomerNames (names: string[]): void {
  const sequences: string[] = []
  const words: string[] = []
  for (const name of names) {
    const nameWords = name.trim().split(/\s+/).filter(word => word !== '')
    if (nameWords.length > 1) sequences.push(nameWords.map(escapeRegExp).join('\\s+'))
    words.push(...nameWords.filter(word => word.length >= 3).map(escapeRegExp))
  }
  const byLength = (a: string, b: string): number => b.length - a.length
  // Both alternatives capture the preceding character, so that a whole name wins over its first word.
  const sequenceAlternative = sequences.length > 0 ? `([^${letter}]|^)(?:${sequences.sort(byLength).join('|')})` : '(?!)()'
  const wordAlternative = words.length > 0 ? `([^${letter}]|^)(?:${words.sort(byLength).join('|')})(?![${letter}])` : '(?!)()'
  customerNamePattern = sequences.length > 0 || words.length > 0 ? new RegExp(`${sequenceAlternative}|${wordAlternative}`, 'gi') : null
}

function maskCustomerNames (value: unknown): unknown {
  if (typeof value !== 'string' || customerNamePattern === null) return value
  return value.replace(customerNamePattern, (_match, beforeSequence: string | undefined, beforeWord: string | undefined) => `${beforeSequence ?? beforeWord ?? ''}<name>`)
}

/** Personal data inside otherwise useful payloads: ERIP personal accounts (phone numbers), holder names. */
const bodyMasks: Record<string, unknown> = {
  '/access/v2/login': { accessToken: true },
  '/profile/client-profile': true,
  '/history/operations-history': {
    history: { paymentFor: true, personalAccount: true, detailsOperation1: true, detailsOperation: maskCustomerNames, serviceProvider: maskCustomerNames }
  },
  '/account/accounts': { data: { cards: { firstName: true, lastName: true } } }
}

/**
 * Call the up.by REST API (`/api` + path) as the web client's axios instance does: `Session-ID` on every call,
 * `Authorization: Bearer` once a token exists, and the device time. Cookies (`APP_SESSIONID`) go through the
 * shared jar. Error statuses are returned to the caller with their `{ status, code, message }` envelope.
 */
export async function fetchUpApi (path: string, options: { method?: 'GET' | 'POST', body?: unknown, sessionId: string, accessToken?: string }): Promise<ApiResponse> {
  const pathname = path.split('?')[0]
  const response = await fetchJson(`${upOrigin}/api${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'User-Agent': userAgent,
      Origin: upOrigin,
      Referer: `${upOrigin}/`,
      'Session-ID': options.sessionId,
      'Local-Time': formatLocalTime(new Date()),
      ...options.accessToken !== undefined && { Authorization: `Bearer ${options.accessToken}` }
    },
    ...options.body !== undefined && { body: options.body },
    sanitizeRequestLog: { headers: sessionHeaderMask },
    sanitizeResponseLog: { headers: responseHeaderMask, ...bodyMasks[pathname] !== undefined && { body: bodyMasks[pathname] } }
  })
  return { status: response.status, body: response.body }
}

const ssoBodyMasks: Record<string, { request?: unknown, response?: unknown }> = {
  '/auth/login/params': { request: { userUuid: true } },
  '/auth/login': { request: { value: true, userName: true }, response: { userUuid: true, phone: true, redirectUri: redactQuery(['code']) } },
  '/auth/sms-code': { request: { smsCode: true }, response: { userUuid: true, phone: true, redirectUri: redactQuery(['code']) } },
  '/pin': { request: { value: true, userName: true }, response: { userUuid: true, redirectUri: redactQuery(['code']) } }
}

/** Call the SSO REST API (`https://sso.up.by/sso` + path); its `SESSION` cookie goes through the shared jar. */
export async function fetchSsoApi (path: '/auth/login/params' | '/auth/login' | '/auth/sms-code' | '/pin', method: 'POST' | 'PUT', body: unknown): Promise<ApiResponse> {
  const masks = ssoBodyMasks[path]
  const response = await fetchJson(`${ssoOrigin}/sso${path}`, {
    method,
    headers: {
      'User-Agent': userAgent,
      Origin: ssoOrigin,
      Referer: `${ssoOrigin}/authn/login`
    },
    body,
    sanitizeRequestLog: { headers: { Cookie: true }, body: masks.request },
    sanitizeResponseLog: { headers: responseHeaderMask, body: masks.response }
  })
  return { status: response.status, body: response.body }
}

export interface RedirectResponse {
  status: number
  location: string | null
}

/**
 * Open a page of the OAuth flow without following its redirect: the SSO entry page (`/oauth`, which only
 * redirects to the SSO application) and the up.by callback, which sets `APP_SESSIONID` and redirects to the
 * web client with the token.
 */
export async function openRedirect (url: string): Promise<RedirectResponse> {
  const response = await fetchJson(url, {
    headers: { 'User-Agent': userAgent, Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
    redirect: 'manual',
    parse: () => undefined,
    sanitizeRequestLog: { headers: { Cookie: true }, url: { query: { code: true } } },
    sanitizeResponseLog: { headers: responseHeaderMask, url: { query: { code: true } }, body: true }
  })
  const location = response.headers.get('location')
  return { status: response.status, location: typeof location === 'string' && location !== '' ? location : null }
}
