import { fetchJson } from '../../common/network'
import { getString } from '../../types/get'

const baseUrl = 'https://app.neobank.by/services/v2/'

/** `APPLIC_ID`, `CLIENT_KIND` and the platform name of the web client (app.neobank.by, bundle of 2026-08-28) on macOS. */
const applicationId = '1'
const clientKind = '5'
const platform = 'Macos'

/** Customer names and full card numbers in overview and statement payloads; everything else stays visible. */
const personalDataMask = {
  overviewResponse: {
    cardAccount: { cards: { owner: true } },
    additionCardAccount: { additionalCards: { owner: true } },
    corpoCardAccount: { corpoCards: { owner: true }, accountHolder: true }
  },
  operations: { clientName: true, cardPAN: true }
}

/**
 * Post one `/services/v2` method and return its JSON body. The bank answers errors with HTTP 400 and the same
 * `errorInfo` envelope, so the status is not checked here; callers check `errorInfo.error`.
 */
async function callService (method: string, body: Record<string, unknown>, options: { token?: string, requestMask?: unknown, errorTextMask?: (text: string) => string } = {}): Promise<unknown> {
  const { errorTextMask } = options
  const response = await fetchJson(baseUrl + method, {
    method: 'POST',
    headers: options.token !== undefined ? { session_token: options.token } : {},
    body,
    sanitizeRequestLog: { headers: { session_token: true }, body: options.requestMask },
    sanitizeResponseLog: {
      body: {
        sessionToken: true,
        refreshToken: true,
        errorInfo: errorTextMask !== undefined ? { errorText: (text: unknown) => typeof text === 'string' ? errorTextMask(text) : text } : undefined,
        ...personalDataMask
      }
    }
  })
  const result = response.body
  console.assert(result !== null && typeof result === 'object', 'Neobank response is not an object', { method, status: response.status })
  getString(result, 'errorInfo.error')
  return result
}

/** `session/login` as sent by the web client's login form. The bank echoes the login in some error texts. */
export async function callLogin (login: string, password: string, deviceUdid: string): Promise<unknown> {
  return await callService('session/login', {
    applicID: applicationId,
    clientKind,
    login,
    password,
    deviceUDID: deviceUdid,
    platform
  }, {
    requestMask: { login: true, password: true },
    errorTextMask: text => text.split(login).join('<login>')
  })
}

export async function callSessionService (token: string, method: string, body: Record<string, unknown>): Promise<unknown> {
  return await callService(method, body, { token })
}
