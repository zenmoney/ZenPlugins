import { TemporaryError } from '../../errors'
import { fetchJson, FetchOptions, FetchResponse } from '../../common/network'
import { generateRandomString } from '../../common/utils'
import get, { getOptBoolean, getOptNumber, getOptString } from '../../types/get'
import {
  AuthInitiateResponse,
  InitiateAddBindedDeviceResponse,
  IpifyResponse,
  BindDeviceConfirmResponse,
  OperationStatus,
  Preferences,
  Session,
  AuthInitiatePayload,
  LanguageType,
  AuthOperationSendChallengeResponse,
  AuthConfirmResponse,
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
/* const userPubliInfoPath = '/api/Auth/UserPublicInfo' */

async function fetchApi (url: string, options?: FetchOptions): Promise<FetchResponse> {
  return await fetchJson(IEBaseUrl + url, options ?? {})
}

async function fetchGraphQL (session: Session, body: object, language: LanguageType = LanguageType.english): Promise<FetchResponse> {
  const fetchOptions: FetchOptions = {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + session.auth.accessToken, Language: language },
    body,
    sanitizeRequestLog: { headers: { Authorization: true } }
  }
  const response = await fetchApi(graphqlPath, fetchOptions)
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

export async function authInitiate ({ login, password }: Preferences): Promise<AuthInitiateResponse> {
  const payload: AuthInitiatePayload = {
    username: login,
    password,
    channel: 508,
    deviceId: null,
    refreshToken: null,
    loggedInWith: '4',
    deviceName: 'Firefox',
    deviceOs: 'Linux',
    deviceOsVersion: 'unknown',
    deviceScreenSize: '1536X864',
    userAgent: 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0',
    deviceType: 'desktop',
    deviceModel: 'Unknown',
    deviceLanguage: 'ENGLISH',
    languageType: 'ENGLISH'
  }
  const deviceId = ZenMoney.getData('deviceId', null) as string
  if (deviceId !== null) {
    payload.WebDevicePublicId = deviceId
  }
  console.log('deviceId is ', deviceId)
  console.log('>>> Starting authInitiate')
  const response = await fetchJson(IEBaseUrl + initiatePath, {
    method: 'POST',
    body: payload,
    sanitizeRequestLog: { body: { username: true, password: true } }
  })
  const operationId = getOptString(response.body, 'data.operationId')
  console.assert(response.status === 200 && operationId !== undefined && operationId.length > 0 &&
    getOptBoolean(response.body, 'data.requires2FA') !== undefined,
  'Unexpected Credo authentication initiation response', {
    status: response.status,
    errorCode: getOptString(response.body, 'errorCode'),
    state: getOptString(response.body, 'state')
  })
  const result = response.body as AuthInitiateResponse
  return result
}

export async function initiate2FA (operationId: string): Promise<AuthOperationSendChallengeResponse> {
  const payload = {
    query: 'mutation ($operationId: String!) { operationSendChallenge(operationId: $operationId)}',
    variables: { operationId }
  }
  console.log('>>> Initiating 2FA challenge')
  const response = await fetchJson(IEBaseUrl + graphqlPath, {
    method: 'POST',
    body: payload
  })
  if (response.status !== 200) {
    throw new TemporaryError('Initiating 2FA failed!')
  }
  const result = response.body as AuthOperationSendChallengeResponse
  return result
}

export async function getMyIp (): Promise<string> {
  const response = await fetchJson('https://api.ipify.org/?format=json')
  const responseBody = response.body as IpifyResponse
  return responseBody.ip
}

export async function initiateAddBindedDevice (session: Session, languageType: LanguageType): Promise<InitiateAddBindedDeviceResponse> {
  let deviceId = ZenMoney.getData('deviceId', null) as string
  if (deviceId === null) {
    deviceId = generateRandomString(16)
    ZenMoney.setData('deviceId', deviceId)
    ZenMoney.saveData()
  }
  const userIP = await getMyIp()

  if (deviceId === null) {
    throw new TemporaryError('Device ID does not exist. Delete and add Credo Bank connection again!')
  }
  const clientName = 'Mozilla Firefox'
  const body = {
    query: 'mutation ($data: AddBindedDeviceInput!) { initiateAddBindedDevice(data: $data) { operationId status requires2FA requiresAuthentification }}',
    variables: { data: { deviceId, languageType: languageType.toUpperCase(), name: clientName, userIP } }
  }

  console.log('>>> Initiating device binding')
  const response = await fetchGraphQL(session, body)

  if (response.status !== 200) {
    throw new TemporaryError('Device binding failed!')
  }
  const result = response.body as InitiateAddBindedDeviceResponse
  return result
}

export async function confirmDeviceBinding (session: Session, operationId: string, otp: string | null): Promise<BindDeviceConfirmResponse> {
  const body = {
    query: 'mutation ($operationId: String, $twoFactorHandle: String) { operationConfirm( operationId: $operationId twoFactorHandle: $twoFactorHandle authenticatedWith: NONE ) { operationId operationData status }}',
    variables: {
      authenticatedWith: 'NONE',
      operationId,
      twoFactorHandle: otp
    }
  }
  const response = await fetchGraphQL(session, body)
  const result = response.body as BindDeviceConfirmResponse

  if (response.status !== 200 || result.data?.operationConfirm?.status !== OperationStatus.approved) {
    throw new TemporaryError('Device binding failed!')
  }
  return result
}

export async function authConfirm (otp: string | null, operationId: string): Promise<AuthConfirmResponse> {
  const payload = { OperationId: operationId, TraceId: null, TwoFactorHandle: otp }
  console.log('>>> Starting 2FA confirmation')
  const response = await fetchJson(IEBaseUrl + confirmPath, {
    method: 'POST',
    body: payload,
    sanitizeRequestLog: { body: { TwoFactorHandle: true } },
    sanitizeResponseLog: { body: { data: { operationData: true } } }
  })
  const token = getOptString(response.body, 'data.operationData.token')
  console.assert(response.status === 200 && token !== undefined && token.length > 0,
    'Unexpected Credo authentication confirmation response', {
      status: response.status,
      errorCode: getOptString(response.body, 'errorCode'),
      state: getOptString(response.body, 'state')
    })
  const result = response.body as AuthConfirmResponse
  return result
}
