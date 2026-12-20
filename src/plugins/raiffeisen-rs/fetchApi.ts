import '../../polyfills/webAssembly'
import { fetchJson, FetchOptions, FetchResponse } from '../../common/network'
import { InvalidLoginOrPasswordError } from '../../errors'
import { parse, splitCookiesString } from 'set-cookie-parser'
import { AccountBalanceResponse, Auth, CardBalanceResponse, CardListResponse, CardTransactionResponse, GetAccountTransactionsResponse, GetTransactionDetailsResponse, LoginResponse } from './models'
import { isArray, isPlainObject, chunk, mapValues, uniqBy } from 'lodash'
import * as argon2 from 'argon2-browser'
import moment from 'moment'
import { splitDateRange } from './converters'
import { sanitize } from '../../common/sanitize'
import get from '../../types/get'

/** Internal control-flow signal: the bank no longer accepts the session cookies. */
export class SessionExpiredError extends Error {}

/**
 * Internal control-flow signal: GetPrimaryCardBalance returned Err_96460/1
 * ("Usluga nije dostupna za izabrani proizvod" — service not available for
 * this product).  Observed on supplementary business cards with
 * BusinessCardFlag=1 in the GetAllCard response (types MDBR, DBDR).
 * Personal supplementary cards (BusinessCardFlag=0, e.g. VSE) return 200 and
 * must NOT be skipped.  BusinessCardFlag is not used here; the error code
 * drives the decision so it adapts if the bank changes which products reject
 * the call.
 */
export class CardBalanceUnavailableError extends Error {}

// A data request without a valid session is answered with HTTP 401 and this message
// (observed on DataService.svc/GetAllAccountBalance on 2026-12-13).
const SESSION_REJECTED_MESSAGE = 'Authentication failed.'

// A data request that reaches the bank without session cookies is redirected to the login page instead:
// HTTP 302 "Object moved", Location: /Retail/home/login?r=%2fRetail%2fProtected%2fServices%2fDataService.svc%2fGetAllAccountBalance
// (observed on GetAllAccountBalance on 2026-12-17). The ZenMoney app got this redirect for saved cookies
// and, following it, failed with "Reached maximum redirect of 20 for URL: https://rol.raiffeisenbank.rs/Retail/home/login".
const LOGIN_PAGE_LOCATION = /^(?:https:\/\/rol\.raiffeisenbank\.rs)?\/Retail\/home\/login(?:[?#]|$)/i

function isRedirect (status: number): boolean {
  return status >= 300 && status < 400
}

function isSessionRejected (response: FetchResponse): boolean {
  if (response.status === 401) {
    return get(response.body, 'Message') === SESSION_REJECTED_MESSAGE
  }
  const location = get(response.headers, 'location')
  return isRedirect(response.status) && typeof location === 'string' && LOGIN_PAGE_LOCATION.test(location)
}

// Login responses carry the customer profile (names, address, phone numbers, birth date, e-mail, ticket);
// only the login outcome and error fields stay readable in logs.
const LOGIN_OUTCOME_FIELDS = ['LoginError', 'PinMustBeChanged', 'ForceSecondLogin', 'FailedAttempts', 'TempBlockPeriodInMinutes', 'ValidationErrors', 'ErrorCode', 'Message']

function maskLoginResponseBody (body: unknown): unknown {
  if (!isPlainObject(body)) {
    return sanitize(body, true)
  }
  return mapValues(body as Record<string, unknown>, (value, key) => LOGIN_OUTCOME_FIELDS.includes(key) ? value : sanitize(value, true))
}

function getSessionCookie (response: FetchResponse): string {
  const header = get(response.headers, 'set-cookie')
  return parse(splitCookiesString(typeof header === 'string' || isArray(header) ? header as string | string[] : undefined))
    .map(cookie => cookie.name + '=' + cookie.value)
    .join(';')
}

const baseUrl = 'https://rol.raiffeisenbank.rs/Retail/Protected/Services/'
const concurrentFetchOps = 10
const delayBetweenFetches = 500

async function fetchApi (url: string, options?: FetchOptions): Promise<FetchResponse> {
  return await fetchJson(baseUrl + url,
    {
      // needs for android,
      // for some reason it fails to farse JSON with whitespaces in the beginning
      parse: (body: string) => JSON.parse(body.trim()),
      ...options
    })
}

function listResponseContext (response: FetchResponse): { status: number, rowCount: number | null } {
  return { status: response.status, rowCount: Array.isArray(response.body) ? response.body.length : null }
}

async function getSaltedPassword (login: string, password: string): Promise<string> {
  const salt = login.toLowerCase().padEnd(8, '\0')
  const saltedPassword = await argon2.hash({
    pass: password,
    salt,
    time: 3,
    mem: 4096,
    hashLen: 32,
    type: argon2.ArgonType.Argon2i
  })
  return saltedPassword.hashHex
}

export async function fetchAuthorization (login: string, password: string): Promise<Auth> {
  const isPasswordSalted = (await fetchApi('RetailLoginService.svc/SaltedPassword', {
    method: 'POST',
    body: {
      userName: login
    },
    sanitizeRequestLog: {
      body: {
        userName: true
      }
    },
    sanitizeResponseLog: {
      headers: { 'set-cookie': true }
    }
  })).body === true

  const response = await fetchApi('RetailMobileLoginService.svc/Login', {
    method: 'POST',
    body: {
      username: login,
      password: isPasswordSalted ? await getSaltedPassword(login, password) : password,
      sessionID: 1
    },
    sanitizeRequestLog: {
      body: {
        username: true,
        password: true
      }
    },
    sanitizeResponseLog: {
      headers: { 'set-cookie': true },
      body: {
        Username: true,
        Ticket: true,
        SocialIdentityNumber: true,
        FirstName: true,
        LastName: true,
        FullName: true,
        Address: true,
        Street: true,
        PrincipalID: true,
        SessionID: true,
        HolosSessionID: true,
        HolosUserID: true,
        RequestToken: true
      }
    }
  }) as FetchResponse & { body: LoginResponse, headers: { 'set-cookie': string } }

  if (response.body.Ticket == null || response.body.Ticket.length === 0) {
    throw new InvalidLoginOrPasswordError()
  }

  return { cookie: getSessionCookie(response) }
}

/** Login methods the bank offers on its login page, e.g. `{ MTKRO: 'AUTH_1', KORIMELOZ: 'KORIMELOZ', ... }`. */
export async function fetchAuthorizationTypes (): Promise<unknown> {
  const response = await fetchApi('RetailLoginService.svc/GetAuthorizationTypesForLogin', {
    method: 'POST',
    body: {},
    sanitizeResponseLog: {
      headers: { 'set-cookie': true }
    }
  })
  console.assert(response.status === 200, 'Unexpected Raiffeisen authorization types response', { status: response.status })
  return response.body
}

/**
 * Logs in with a one-time code generated by the Moja mBanka app instead of the password,
 * the same request the bank's web login page sends for "Prijava jednokratnom lozinkom".
 */
export async function fetchOtpLogin (login: string, otp: string, appType: string): Promise<{ status: number, body: unknown, cookie: string }> {
  const response = await fetchApi('RetailLoginService.svc/LoginOTPFont', {
    method: 'POST',
    body: {
      username: login,
      password: otp,
      appType,
      sessionID: 1
    },
    sanitizeRequestLog: {
      body: {
        username: true,
        password: true
      }
    },
    sanitizeResponseLog: {
      headers: { 'set-cookie': true },
      body: maskLoginResponseBody
    }
  })
  return { status: response.status, body: response.body, cookie: getSessionCookie(response) }
}

export async function fetchAllAccounts (auth: Auth): Promise<AccountBalanceResponse[]> {
  const response = await fetchApi('DataService.svc/GetAllAccountBalance', {
    method: 'POST',
    // Stop at the login page redirect of a rejected session instead of following it.
    redirect: 'manual',
    // A redirect carries the HTML "Object moved" page, not JSON.
    parse (this: FetchResponse, body: string) {
      return isRedirect(this.status) ? body : JSON.parse(body.trim())
    },
    headers: {
      Cookie: auth.cookie
    },
    sanitizeRequestLog: {
      headers: { cookie: true }
    },
    sanitizeResponseLog: {
      headers: { 'set-cookie': true },
      body: {
        AccountNumber: true,
        IBANNumber: true,
        AccountID: true,
        AvailableBalance: true,
        Balance: true,
        LastChangeAmount: true
      }
    }
  }) as FetchResponse & { body: AccountBalanceResponse[] }

  if (isSessionRejected(response)) {
    throw new SessionExpiredError('Raiffeisen rejected the session cookies')
  }
  assert(isArray(response.body), 'cant get accounts array', listResponseContext(response))
  return response.body
}

export async function fetchAccountTransactions (accountNumber: string, productCoreID: string, auth: Auth, fromDate: Date, toDate: Date): Promise<GetAccountTransactionsResponse[]> {
  const apiTransactions: GetAccountTransactionsResponse[] = []
  for (const [periodFrom, periodTo] of splitDateRange(fromDate, toDate)) {
    apiTransactions.push(...await fetchAccountTurnover(accountNumber, productCoreID, auth, periodFrom, periodTo))
  }

  for (const apiTransactionsChunk of chunk(apiTransactions, concurrentFetchOps)) {
    // eslint-disable-next-line @typescript-eslint/return-await
    await Promise.all(apiTransactionsChunk.map(async apiTransaction => fetchTransactionDetails(apiTransaction, auth)))
    await new Promise(resolve => setTimeout(resolve, delayBetweenFetches))
  }

  return apiTransactions
}

async function fetchAccountTurnover (accountNumber: string, productCoreID: string, auth: Auth, fromDate: Date, toDate: Date): Promise<GetAccountTransactionsResponse[]> {
  // FIXME: find a better way to check if that's a time deposit
  const TIMED_DEPOSIT_PRODUCT_CORE_IDS = ['21']
  const requestURL = 'DataService.svc/' +
    (TIMED_DEPOSIT_PRODUCT_CORE_IDS.includes(productCoreID)
      ? 'GetTimeDepositAccountTurnover'
      : 'GetTransactionalAccountTurnover')
  const response = await fetchApi(requestURL, {
    method: 'POST',
    headers: {
      Cookie: auth.cookie
    },
    body: {
      accountNumber,
      filterParam: {
        FromDate: moment(fromDate).format('DD.MM.YYYY'),
        ToDate: moment(toDate).format('DD.MM.YYYY')
      },
      productCoreID
    },
    sanitizeRequestLog: {
      headers: { cookie: true }
    },
    sanitizeResponseLog: {
      headers: { 'set-cookie': true },
      body: {
        TransactionID: true,
        IBANNumber: true,
        ClientAddress: true,
        SocialIdentityNumber: true,
        Reference: true,
        AccountNumber: true,
        Note: true,
        ComplaintNumber: true,
        ClientName: true
      }
    }
  }) as FetchResponse & { body: GetAccountTransactionsResponse[][] }

  assert(isArray(response.body), 'cant get transactions array', listResponseContext(response))

  return response.body.length > 0 ? response.body[0] : []
}

async function fetchTransactionDetails (transaction: GetAccountTransactionsResponse, auth: Auth): Promise<void> {
  // The bank sometimes answers 400 (Err_95136) for details of a particular transaction.
  // Retry once and, if it still fails, import the transaction without details
  // instead of failing the whole sync.
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetchApi('DataService.svc/getAllTransactionalDetails', {
      method: 'POST',
      headers: {
        Cookie: auth.cookie
      },
      body: {
        filterParam: {
          TransactionID: transaction.TransactionID
        }
      },
      sanitizeRequestLog: {
        headers: { cookie: true }
      },
      sanitizeResponseLog: {
        headers: { 'set-cookie': true },
        body: {
          UserName: true,
          s_Group: true,
          OrderNumber_pp: true,
          DebtorAccount: true,
          s_OrderNumber: true,
          UserAccount: true,
          s_Note_st: true
        }
      }
    }) as FetchResponse & { body: GetTransactionDetailsResponse[] }

    if (isArray(response.body)) {
      transaction.Details = response.body[0]
      return
    }
    await new Promise(resolve => setTimeout(resolve, delayBetweenFetches))
  }
  console.log('cant get transaction details, importing without them')
}

export async function fetchTransactionsInProgress (accountNumber: string, auth: Auth): Promise<string[][]> {
  const response = await fetchApi('DataService.svc/GetTransactionalAccountReservedFunds', {
    method: 'POST',
    headers: {
      Cookie: auth.cookie
    },
    body: {
      accountNumber,
      gridName: 'RetailAccountReservedFundsPreviewFlat'
    },
    sanitizeRequestLog: {
      headers: { cookie: true }
    },
    sanitizeResponseLog: {
      headers: { 'set-cookie': true }
    }
  }) as FetchResponse & { body: string[][] }

  assert(isArray(response.body), 'cant get transaction details', listResponseContext(response))
  return response.body.reverse()
}

export async function fetchAllCards (auth: Auth): Promise<CardListResponse[]> {
  const response = await fetchApi('DataService.svc/GetAllCard', {
    method: 'POST',
    headers: {
      Cookie: auth.cookie
    },
    body: {},
    sanitizeRequestLog: {
      headers: { cookie: true }
    },
    sanitizeResponseLog: {
      headers: { 'set-cookie': true },
      body: {
        CardID: true,
        MaskedPan: true,
        ProtectedCardID: true,
        CustomName: true,
        SocialIdentityNumber: true
      }
    }
  }) as FetchResponse & { body: CardListResponse[] }

  assert(isArray(response.body), 'cant get cards array', listResponseContext(response))
  return response.body
}

export async function fetchCardBalances (cardID: string, cardType: string, auth: Auth): Promise<CardBalanceResponse[]> {
  const response = await fetchApi('DataService.svc/GetPrimaryCardBalance', {
    method: 'POST',
    headers: {
      Cookie: auth.cookie
    },
    body: {
      cardID,
      productCodeCore: cardType,
      gridName: null
    },
    sanitizeRequestLog: {
      headers: { cookie: true },
      body: { cardID: true }
    },
    sanitizeResponseLog: {
      headers: { 'set-cookie': true },
      body: {
        CardID: true,
        MaskedPan: true,
        AccountNumber: true,
        ClientName: true,
        PrincipalID: true
      }
    }
  }) as FetchResponse & { body: CardBalanceResponse[] }

  if (!isArray(response.body) && isPlainObject(response.body)) {
    const errorCode = get(response.body, 'ErrorCode') ?? get(response.body, 'Error_Code')
    if (typeof errorCode === 'string' && errorCode.startsWith('Err_96460/')) {
      throw new CardBalanceUnavailableError(`GetPrimaryCardBalance rejected ${cardType}: ${errorCode}`)
    }
  }
  assert(isArray(response.body), 'cant get card balance', listResponseContext(response))
  return response.body
}

export async function fetchCardTransactions (cardID: string, cardType: string, auth: Auth, fromDate: Date, toDate: Date): Promise<CardTransactionResponse[]> {
  const transactions: CardTransactionResponse[] = []
  for (const [periodFrom, periodTo] of splitDateRange(fromDate, toDate)) {
    const response = await fetchApi('DataService.svc/GetCardTurnover', {
      method: 'POST',
      headers: {
        Cookie: auth.cookie
      },
      body: {
        primaryCardID: cardID,
        productCodeCore: cardType,
        filterParam: {
          AccountType: 'DIN',
          FromDate: moment(periodFrom).format('DD.MM.YYYY'),
          ToDate: moment(periodTo).format('DD.MM.YYYY'),
          FromAmount: '',
          ToAmount: ''
        }
      },
      sanitizeRequestLog: {
        headers: { cookie: true },
        body: { primaryCardID: true }
      },
      sanitizeResponseLog: {
        headers: { 'set-cookie': true },
        body: {
          CardID: true,
          MaskedPan: true,
          SupplementaryMaskedPan: true,
          SupplementaryCardNumber: true,
          BeneficiaryAccount: true
        }
      }
    }) as FetchResponse & { body: CardTransactionResponse[][] }

    assert(isArray(response.body), 'cant get card transactions array', listResponseContext(response))
    if (response.body.length > 0) {
      assert(isArray(response.body[0]), 'cant get card transactions array', listResponseContext(response))
      transactions.push(...response.body[0])
    }
  }
  return uniqBy(transactions, transaction => transaction.TransactionID)
}
