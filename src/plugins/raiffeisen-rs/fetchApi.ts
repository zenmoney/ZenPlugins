import '../../polyfills/webAssembly'
import { fetchJson, FetchOptions, FetchResponse } from '../../common/network'
import { InvalidLoginOrPasswordError } from '../../errors'
import { parse, splitCookiesString } from 'set-cookie-parser'
import { AccountBalanceResponse, Auth, CardBalanceResponse, CardListResponse, CardTransactionResponse, GetAccountTransactionsResponse, GetTransactionDetailsResponse, LoginResponse, Preferences } from './models'
import { isArray, chunk, uniqBy } from 'lodash'
import * as argon2 from 'argon2-browser'
import moment from 'moment'
import { splitDateRange } from './converters'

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

export async function fetchAuthorization ({ login, password }: Preferences): Promise<Auth> {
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

  const cookies: string[] = parse(splitCookiesString(response.headers['set-cookie']))
    .map(cookie => cookie.name + '=' + cookie.value)

  return { cookie: cookies.join(';') }
}

export async function fetchAllAccounts (auth: Auth): Promise<AccountBalanceResponse[]> {
  const response = await fetchApi('DataService.svc/GetAllAccountBalance', {
    method: 'POST',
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

  assert(isArray(response.body), 'cant get accounts array', response)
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

  assert(isArray(response.body), 'cant get transactions array', response)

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

  assert(isArray(response.body), 'cant get transaction details', response)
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

  assert(isArray(response.body), 'cant get cards array', response)
  return response.body
}

export async function fetchCardBalance (cardID: string, cardType: string, auth: Auth): Promise<CardBalanceResponse> {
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

  assert(isArray(response.body) && response.body.length === 1, 'cant get card balance', response)
  return response.body[0]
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

    assert(isArray(response.body), 'cant get card transactions array', response)
    if (response.body.length > 0) {
      assert(isArray(response.body[0]), 'cant get card transactions array', response)
      transactions.push(...response.body[0])
    }
  }
  return uniqBy(transactions, transaction => transaction.TransactionID)
}
