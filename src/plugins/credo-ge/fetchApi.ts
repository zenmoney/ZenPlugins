import { TemporaryError } from '../../errors'
import { fetchJson, FetchResponse } from '../../common/network'
import get, { getOptArray, getOptBoolean, getOptNumber, getOptString } from '../../types/get'
import {
  Auth,
  OperationStatus,
  Preferences,
  Session,
  AuthInitiatePayload,
  LanguageType,
  Account as CredoAccount,
  Card as CredoCard,
  Deposit as CredoDeposit,
  Loan as CredoLoan,
  Transaction as CredoTransaction,
  AccountsResponse,
  CardsResponse,
  TransactionListResponse,
  DepositsResponse,
  LoansResponse,
  TransactionDetail,
  TransactionDetailResponse
} from './models'
import { isArray } from 'lodash'

const IEBaseUrl = 'https://mobileapp.mycredo.ge'
const initiatePath = '/api/Auth/Initiate'
const confirmPath = '/api/Auth/confirm'
const graphqlPath = '/graphql'

// The bank's gateway rejects requests without a User-Agent; the browser harness does not add one.
const userAgent = 'ZenPlugins'

async function fetchApi (url: string, body: object, session?: Session): Promise<FetchResponse> {
  return await fetchJson(IEBaseUrl + url, {
    method: 'POST',
    headers: {
      'User-Agent': userAgent,
      ...session !== undefined && { Authorization: 'Bearer ' + session.auth.accessToken, Language: LanguageType.english }
    },
    body,
    sanitizeRequestLog: {
      headers: { Authorization: true, Cookie: true },
      body: {
        username: true,
        password: true,
        WebDevicePublicId: true,
        TwoFactorHandle: true,
        variables: { twoFactorHandle: true, data: { deviceId: true, userIP: true } }
      }
    },
    sanitizeResponseLog: {
      headers: { 'Set-Cookie': true },
      body: { data: { operationData: true, bindedDevices: { deviceId: true } } }
    }
  })
}

async function fetchGraphQL (session: Session | undefined, body: object): Promise<FetchResponse> {
  const response = await fetchApi(graphqlPath, body, session)
  const errorName = getOptString(response.body, 'error_name')
  const retryAfter = getOptNumber(response.body, 'retry_after')
  if (response.status === 504 && errorName === 'origin_gateway_timeout' && getOptBoolean(response.body, 'retryable') === true &&
      retryAfter !== undefined && Number.isSafeInteger(retryAfter) && retryAfter > 0) {
    throw new TemporaryError(`Credo Bank took too long to respond. Retry in at least ${retryAfter} seconds.`)
  }
  const data = get(response.body, 'data')
  const errors = get(response.body, 'errors')
  console.assert(response.status === 200 && data != null && typeof data === 'object' && !Array.isArray(data) &&
    (errors === undefined || (Array.isArray(errors) && errors.length === 0)),
  'Unexpected Credo GraphQL response', { status: response.status, errorName })
  return response
}

export async function fetchAllAccounts (session: Session): Promise<CredoAccount[]> {
  const body = {
    query: '{accounts {hasActiveWallet  accountId  accountNumber  account  currency  categoryId  category  hasCard  status  type  cssAccountId  availableBalance  currencyPriority  availableBalanceEqu  isDefault  isHidden  rate  activationDate  allowedOperations accountItemId balance}}',
    variables: {}
  }
  const response = await fetchGraphQL(session, body)
  const accountsResponse = response.body as AccountsResponse
  const accounts = accountsResponse.data.accounts
  assert(isArray(accounts), 'cant get accounts array', response)
  return accounts
}

export async function fetchCards (session: Session): Promise<CredoCard[]> {
  const body = {
    query: '{ cards { cardId cardNumber cardCurrency cardNickName cardImageId cardImageAddress cardStatusId cardProduct cardAvailableAmount cardBlockedAmount cardExpireShortDate cardStatus cardExpireDate accountNumber isDigitalCard cardCurrencyId priority applicationId cardSafetyPackageStatus cardImageAddressV2 cardType }}',
    variables: {}
  }
  const response = await fetchGraphQL(session, body)
  const cardsResponse = response.body as CardsResponse
  const cards = cardsResponse.data.cards
  assert(isArray(cards), 'can not get cards array', response)
  return cards
}

export async function fetchDeposits (session: Session): Promise<CredoDeposit[]> {
  const body = {
    query: '{ customer { deposits { targetingImageUrl targetingName targetingId targetingCardUrl hasActiveWallet availableToTopUp balanceEqu depositNickName depositType depositBalance depositCurrency accruedInterestAmount contractN depositInterestRate relatedAccount openningDate closeDate interestAmountIfCanceled productId type prolongationType type isProlongable t24AccountId cssAccountId } } }',
    variables: {}
  }
  const response = await fetchGraphQL(session, body)
  const depositsResponse = response.body as DepositsResponse
  const deposits = depositsResponse.data.customer.deposits
  assert(isArray(deposits), 'can not get deposits array', response)
  return deposits
}

export async function fetchLoans (session: Session): Promise<CredoLoan[]> {
  const body = {
    query: '{ customer { loans { id loanBalance loanBalanceEqu currency productId product nickname nextPaymentDate nextPaymentAmount contractN relatedAccount } } }',
    variables: {}
  }
  const response = await fetchGraphQL(session, body)
  const loansResponse = response.body as LoansResponse
  const loans = loansResponse.data.customer.loans
  assert(isArray(loans), 'can not get loans array', response)
  return loans
}

export async function getTransactionDetail (session: Session, stmtEntryId: string): Promise<TransactionDetail> {
  const body = {
    operationName: 'transaction',
    query: 'query transaction($stmtEntryId: String) { customer { transactions(stmtEntryId: $stmtEntryId) { amount transactionId operationId transactionType operationType debit debitEquivalent credit creditEquivalent description operationPerson currency amountEquivalent accountNumber contragentAccount contragentFullName contragentCurrency contragentAmount isCardBlock operationDateTime canRepeat canReverse transactionRate details { cardNumber debitAmount creditBank treasuryCode debitAmountEquivalent creditAmount creditAmountEquivalent debitCurrency creditCurrency accountNumber debitFullName creditFullName debitAccount creditAccount description rate thirdPartyFullName thirdPartyPersonalNumber utilityProviderName utilityServiceName utilityComment treasuryCode p2pFee } p2POperationStatements { amount country currency dateCreated description operationId operationStatusTypeId operationTypeId personId receiverCardLastFourDigits senderCardLastFourDigits senderCardType senderCardTypeName serviceProvider ufcTransactionId } } cards { cardNumber cardNickName cardImageAddress } }}',
    variables: {
      stmtEntryId
    }
  }
  const response = await fetchGraphQL(session, body)
  const transactionDetailResponse = response.body as TransactionDetailResponse
  const transactions = transactionDetailResponse.data.customer.transactions

  return transactions[0]
}

export async function fetchBlockedTransactions (session: Session, fromDate: Date): Promise<CredoTransaction[]> {
  const chunkSize = 30
  let body: object
  let pageNumber = 1
  const blockedTransactions: CredoTransaction[] = []

  console.log('>> fetching blocked transactions')
  while (true) {
    body = {
      operationName: 'transactionPagingList',
      query: 'query transactionPagingList($data: TransactionFilterGType!) {transactionPagingList(data: $data) { pageCount totalItemCount itemList { credit currency transactionType transactionId debit description isCardBlock operationDateTime stmtEntryId canRepeat canReverse amountEquivalent operationType operationTypeId transactionTypeId transactionTypeName }} }',
      variables: {
        data: {
          onlyCanBeReversedOrRepeated: false,
          pageNumber,
          pageSize: chunkSize
        }
      }
    }
    const response = await fetchGraphQL(session, body)

    const transactionsResponse = response.body as TransactionListResponse
    const chunkTransactions = transactionsResponse.data.transactionPagingList.itemList

    assert(isArray(chunkTransactions), 'cant get blocked transactions array', response)

    for (const t of chunkTransactions) {
      if (t.isCardBlock) {
        blockedTransactions.push(t)
      }
    }
    const latestTransaction = chunkTransactions[chunkTransactions.length - 1]
    const operationDateTime = getOptString(latestTransaction, 'operationDateTime')
    if (operationDateTime === undefined) {
      console.log('>>> transaction without operationDateTime: ', latestTransaction)
      break
    }
    const latestTransactionDate = new Date(operationDateTime)
    if (latestTransactionDate < fromDate) {
      break
    }
    pageNumber++
  }
  return blockedTransactions
}

export async function fetchProductTransactions (accountId: string, session: Session, fromDate: Date): Promise<CredoTransaction[]> {
  const chunkSize = 30
  let body: object
  let pageNumber = 1
  let transactions: CredoTransaction[] = []

  while (true) {
    body = {
      operationName: 'transactionPagingList',
      query: 'query transactionPagingList($data: TransactionFilterGType!) {transactionPagingList(data: $data) { pageCount totalItemCount itemList { credit currency transactionType transactionId debit description isCardBlock operationDateTime stmtEntryId canRepeat canReverse amountEquivalent operationType operationTypeId transactionTypeId transactionTypeName }} }',
      variables: {
        data: {
          accountIdList: [
            Number(accountId)
          ],
          dateFrom: fromDate,
          onlyCanBeReversedOrRepeated: false,
          pageNumber,
          pageSize: chunkSize
        }
      }
    }
    const response = await fetchGraphQL(session, body)

    const transactionsResponse = response.body as TransactionListResponse
    const chunkTransactions = transactionsResponse.data.transactionPagingList.itemList

    assert(isArray(chunkTransactions), 'cant get transactions array', response)
    transactions = transactions.concat(chunkTransactions)
    if (chunkTransactions.length < chunkSize) {
      break
    }
    pageNumber++
  }
  return transactions
}

export async function isWebDeviceTrusted (session: Session, id: string): Promise<boolean> {
  const response = await fetchGraphQL(session, { query: '{ bindedDevices { deviceId channel isActive } }' })
  const devices = getOptArray(response.body, 'data.bindedDevices')
  assert(devices !== undefined, 'Unexpected Credo device list')
  const matches = devices.filter(entry =>
    getOptString(entry, 'channel') === 'WEB' && getOptString(entry, 'deviceId') === id)
  const active = getOptBoolean(matches[0], 'isActive')
  assert(matches.length === 1 && active !== undefined, 'Unexpected Credo web profile status', { matches: matches.length })
  return active
}

export async function authInitiate ({ login, password }: Preferences, webDeviceId: string): Promise<{ operationId: string, requires2FA: boolean }> {
  const isBrowser = ZenMoney.application?.platform === 'browser'
  const os = isBrowser ? undefined : ZenMoney.device?.os
  const payload: AuthInitiatePayload = {
    username: login,
    password,
    channel: 508,
    deviceId: null,
    refreshToken: null,
    loggedInWith: '4',
    WebDevicePublicId: webDeviceId,
    deviceName: userAgent,
    deviceOs: os?.name ?? getOptString(globalThis, 'navigator.platform') ?? 'Unknown',
    deviceOsVersion: os?.version ?? 'unknown',
    // Keep the existing WEB profile dimensions: the plugin runtime has no display API.
    deviceScreenSize: '1536X864',
    userAgent,
    deviceType: isBrowser ? 'desktop' : 'mobile',
    deviceModel: isBrowser ? 'Unknown' : ZenMoney.device?.model ?? 'Unknown',
    deviceLanguage: 'ENGLISH',
    languageType: 'ENGLISH'
  }
  console.log('>>> Starting authInitiate')
  const response = await fetchApi(initiatePath, payload)
  const operationId = getOptString(response.body, 'data.operationId')
  const requires2FA = getOptBoolean(response.body, 'data.requires2FA')
  const state = getOptString(response.body, 'state')
  assert(response.status === 200 && state === 'Ok' && operationId !== undefined && operationId !== '' && requires2FA !== undefined &&
    getOptBoolean(response.body, 'data.requiresAuthentification') !== true,
  'Unexpected Credo authentication initiation response', {
    status: response.status,
    errorCode: getOptString(response.body, 'errorCode'),
    state
  })
  return { operationId, requires2FA }
}

export async function initiate2FA (operationId: string, session?: Session): Promise<void> {
  const payload = {
    query: 'mutation ($operationId: String!) { operationSendChallenge(operationId: $operationId)}',
    variables: { operationId }
  }
  console.log('>>> Initiating 2FA challenge')
  const response = await fetchGraphQL(session, payload)
  console.assert(getOptBoolean(response.body, 'data.operationSendChallenge') === true, 'Unexpected Credo challenge response')
}

async function getMyIp (): Promise<string> {
  // MyCredo uses this lookup only when adding a trusted device.
  const response = await fetchJson('https://api.ipify.org/?format=json', {
    sanitizeResponseLog: { headers: { 'Set-Cookie': true }, body: { ip: true } }
  })
  const ip = getOptString(response.body, 'ip')
  assert(response.status === 200 && ip !== undefined && ip !== '', 'Missing public IP for Credo device registration')
  return ip
}

export async function initiateAddBindedDevice (session: Session, deviceId: string): Promise<unknown> {
  const userIP = await getMyIp()
  const body = {
    query: 'mutation ($data: AddBindedDeviceInput!) { initiateAddBindedDevice(data: $data) { operationId status requires2FA requiresAuthentification }}',
    variables: { data: { deviceId, languageType: LanguageType.english.toUpperCase(), name: userAgent, userIP } }
  }

  console.log('>>> Initiating device binding')
  const response = await fetchGraphQL(session, body)
  return get(response.body, 'data.initiateAddBindedDevice')
}

export async function confirmDeviceBinding (session: Session, operationId: string, otp: string): Promise<void> {
  const body = {
    query: 'mutation ($operationId: String, $twoFactorHandle: String) { operationConfirm(operationId: $operationId twoFactorHandle: $twoFactorHandle authenticatedWith: NONE) { status }}',
    variables: { operationId, twoFactorHandle: otp }
  }
  const response = await fetchGraphQL(session, body)
  const status = getOptString(response.body, 'data.operationConfirm.status')
  console.assert(status === OperationStatus.approved, 'Unexpected Credo device confirmation status', { status })
}

export async function authConfirm (otp: string | null, operationId: string): Promise<Auth> {
  const payload = { OperationId: operationId, TraceId: null, TwoFactorHandle: otp }
  const response = await fetchApi(confirmPath, payload)
  const state = getOptString(response.body, 'state')
  const data = get(response.body, 'data.operationData')
  const accessToken = getOptString(data, 'token')
  const webDeviceId = getOptString(data, 'deviceHistoryId')
  const refreshToken = getOptString(data, 'refreshToken')
  assert(response.status === 200 && state === 'Ok' && accessToken !== undefined && accessToken !== '' &&
    webDeviceId !== undefined && webDeviceId !== '',
  'Unexpected Credo authentication confirmation response', {
    status: response.status, errorCode: getOptString(response.body, 'errorCode'), state
  })
  return { accessToken, webDeviceId, refreshToken }
}
