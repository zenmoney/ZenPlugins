import { fetchJson } from '../../common/network'
import { getString } from '../../types/get'
import { FetchParams, StatementKind } from './models'

const baseUrl = 'https://app.neobank.by/services/v2/'

/** `APPLIC_ID`, `CLIENT_KIND` and the platform name of the web client (app.neobank.by, bundle of 2026-08-28) on macOS. */
const applicationId = '1'
const clientKind = '5'
const platform = 'Macos'

/** `productTypeId` of the web client's product types, used by `products/getAccountsBalances`. */
const balanceProductTypes: Record<'card' | 'current', number> = { card: 3, current: 1 }

const statementMethods: Record<StatementKind, string> = {
  card: 'products/getCardAccountStatement',
  current: 'products/getCurrentAccountStatement',
  deposit: 'products/getDepositAccountStatement'
}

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
export async function fetchLogin (login: string, password: string, deviceUdid: string): Promise<unknown> {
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

/** The product overview, requested with every product group as the web client does. */
export async function fetchOverview (token: string): Promise<unknown> {
  return await callService('products/getUserAccountsOverview', {
    cardAccount: {},
    currentAccount: {},
    creditAccount: {},
    depositAccount: {},
    additionCardAccount: {},
    corpoCardAccount: {},
    returnStatus: 1,
    stateFilter2: {}
  }, { token })
}

export async function fetchBalances (token: string, accounts: Array<{ internalAccountId: string, kind: 'card' | 'current' }>): Promise<unknown> {
  return await callService('products/getAccountsBalances', {
    accounts: accounts.map(({ internalAccountId, kind }) => ({ internalAccountId, productType: balanceProductTypes[kind] }))
  }, { token })
}

/**
 * The statement of one account for an interval of epoch milliseconds. The web client requests a card account
 * statement by the account alone; it includes the operations of every card of the account.
 */
export async function fetchStatement (token: string, fetchParams: FetchParams, from: Date, till: Date): Promise<unknown> {
  const reportData = { from: from.getTime(), till: till.getTime() }
  const body = fetchParams.kind === 'card'
    ? { internalAccountId: fetchParams.internalAccountId, reportData }
    : { currencyCode: fetchParams.currencyCode, internalAccountId: fetchParams.internalAccountId, accountType: fetchParams.accountType, reportData }
  return await callService(statementMethods[fetchParams.kind], body, { token })
}
