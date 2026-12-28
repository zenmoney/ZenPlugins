import { AccountType, Amount, ExtendedTransaction, Transaction } from '../../types/zenmoney'
import { AccountBalanceResponse, CardBalanceResponse, CardListResponse, CardTransactionResponse, CreditCard, GetAccountTransactionsResponse, RaiffAccount } from './models'
import moment from 'moment'

const TRANSFER_TRANSACTION_TYPES = ['ExchSell', 'ExchBuy']
// Credit card repayment: 'IzmCard' debit on the current account, matching credit on the card account
const CARD_REPAYMENT_TRANSACTION_TYPE = 'IzmCard'
const CARD_REPAYMENT_CREDIT_DESCRIPTION = 'Plaćanje na račun banke za komitenta'
const CASH_TRANSACTION_TYPES = ['IncomeCash', 'ATM', 'Cash'] // 'PmtDom',
// 'PmtDom' and 'Other' mix payments/card fees with SMART ATM cash payouts, only the payment code tells them apart
const CASH_PAYMENT_BASIS = 190 // NBS šifra plaćanja: oblik 1 = cash, https://www.nbs.rs/sr_RS/drugi-nivo-navigacije/servisi/sifarnik-placanja/index.html

export function convertAccounts (apiAccounts: AccountBalanceResponse[]): RaiffAccount[] {
  const accounts: RaiffAccount[] = []
  for (const apiAccount of apiAccounts) {
    const res = convertAccount(apiAccount)
    if (res != null) {
      accounts.push(res)
    }
  }
  return accounts
}

function convertAccount (apiAccount: AccountBalanceResponse): RaiffAccount | null {
  // Add CurrencyCode for multicurrency accounts
  const id = apiAccount.AccountNumber + apiAccount.CurrencyCode
  const account: RaiffAccount = {
    id,
    type: AccountType.ccard,
    title: apiAccount.Description ?? id,
    instrument: apiAccount.CurrencyCode,
    balance: apiAccount.AvailableBalance,
    creditLimit: 0, // TODO: add credit card support
    syncIds: [id],
    ProductCodeCore: apiAccount.ProductCodeCore
  }
  return account
}

export function convertTransaction (t1: GetAccountTransactionsResponse): ExtendedTransaction {
  const description = t1.TransactionType !== 'PmtDom' ? t1.Description : t1.TransactionBeneficiary
  const details = t1.Details
  const invoice = makeInvoice(t1)
  const transaction: ExtendedTransaction = {
    hold: false,
    date: details?.c_Date_tx != null && details.c_Date_tx.length > 0
      ? new Date(details.c_Date_tx)
      : new Date(t1.ProcessedDate),
    movements: [
      {
        id: t1.TransactionID ?? null,
        account: { id: t1.AccountNumber + t1.CurrencyCode },
        invoice,
        sum: t1.CreditAmount - t1.DebitAmount,
        fee: 0
      }
    ],
    merchant: description != null
      ? {
          fullTitle: description,
          mcc: null,
          location: null
        }
      : null,
    comment: t1.TransactionType === 'PmtDom'
      ? t1.Description
      : details !== undefined && description !== details.s_Note_st
        ? details.s_Note_st
        : null
  }
  if (t1.TransactionType === CARD_REPAYMENT_TRANSACTION_TYPE) {
    transaction.groupKeys = [makeCardRepaymentGroupKey(t1.ValueDate, t1.DebitAmount - t1.CreditAmount, t1.CurrencyCode)]
  }
  return transaction
}

// Neither side carries a shared reference: the current account side and the card side
// have different transaction IDs, so they are paired by day, amount and currency.
function makeCardRepaymentGroupKey (valueDate: string, amount: number, currencyCode: string): string {
  return `${valueDate.slice(0, 10)}_${amount.toFixed(2)}_${currencyCode}`
}

export function convertCashTransaction (t1: GetAccountTransactionsResponse): Transaction {
  const description = t1.Description
  const details = t1.Details
  const invoice = makeInvoice(t1)
  return {
    hold: false,
    date: details?.c_Date_tx != null && details.c_Date_tx.length > 0
      ? new Date(details.c_Date_tx)
      : new Date(t1.ProcessedDate),
    movements: [
      {
        id: t1.TransactionID ?? null,
        account: { id: t1.AccountNumber + t1.CurrencyCode },
        invoice,
        sum: t1.CreditAmount - t1.DebitAmount,
        fee: 0
      },
      {
        id: t1.TransactionID ?? null,
        account: {
          type: AccountType.cash,
          instrument: invoice === null ? t1.CurrencyCode : invoice.instrument,
          syncIds: null,
          company: null
        },
        invoice: null,
        sum: invoice === null ? t1.DebitAmount - t1.CreditAmount : -invoice.sum,
        fee: 0
      }
    ],
    merchant: description != null
      ? {
          fullTitle: description,
          mcc: null,
          location: null
        }
      : null,
    comment: details !== undefined && description !== details.s_Note_st ? details.s_Note_st : null
  }
}

function makeInvoice (t: GetAccountTransactionsResponse): Amount | null {
  const details = t.Details
  const isRefund = t.CreditAmount > t.DebitAmount
  return details?.c_CurrencyCode_tx != null &&
    details.c_CurrencyCode_tx.length > 0 &&
    details.c_CurrencyCode_tx !== details.s_CurrencyCode
    ? {
        sum: isRefund ? (details.c_Amount_tx ?? 0) : -(details.c_Amount_tx ?? 0),
        instrument: details.c_CurrencyCode_tx
      }
    : null
}

export function convertTransfer (t1: GetAccountTransactionsResponse, t2: GetAccountTransactionsResponse): Transaction {
  const description = t1.Description
  return {
    hold: false,
    date: t1.Details?.c_Date_tx != null && t1.Details.c_Date_tx.length > 0
      ? new Date(t1.Details.c_Date_tx)
      : new Date(t1.ProcessedDate),
    movements: [
      {
        id: t1.TransactionID ?? null,
        account: { id: t1.AccountNumber + t1.CurrencyCode },
        invoice: null,
        sum: t1.CreditAmount - t1.DebitAmount,
        fee: 0
      },
      {
        id: t2.TransactionID ?? null,
        account: { id: t2.AccountNumber + t2.CurrencyCode },
        invoice: null,
        sum: t2.CreditAmount - t2.DebitAmount,
        fee: 0
      }
    ],
    merchant: description != null
      ? {
          fullTitle: description,
          mcc: null,
          location: null
        }
      : null,
    comment: t1.Details !== undefined && description !== t1.Details.s_Note_st ? t1.Details.s_Note_st : null
  }
}

export function convertTransactionInProgress (transaction: string[], accountNumber: string): Transaction {
  enum RESPONSE_FIELDS {
    FIELD_1 = 0,
    DATE,
    DESCRIPTON,
    AMOUNT,
    CURRENCY_CODE,
    CURRENCY_CODE_NUM,
    FIELD_6,
    FIELD_7,
    FIELD_8
  }
  const description = transaction[RESPONSE_FIELDS.DESCRIPTON]
  return {
    hold: true,
    date: moment(transaction[RESPONSE_FIELDS.DATE], 'DD.MM.YYYY hh:mm:ss').toDate(),
    movements: [
      {
        id: null,
        account: { id: accountNumber + transaction[RESPONSE_FIELDS.CURRENCY_CODE] },
        invoice: null,
        sum: -transaction[RESPONSE_FIELDS.AMOUNT],
        fee: 0
      }
    ],
    merchant: description != null && description !== ''
      ? {
          fullTitle: description,
          mcc: null,
          location: null
        }
      : null,
    comment: null
  }
}

export function convertTransactions (apiTransactions: GetAccountTransactionsResponse[]): ExtendedTransaction[] {
  const transactions: ExtendedTransaction[] = []
  for (const apiTransaction of apiTransactions) {
    const hasPairTransaction = TRANSFER_TRANSACTION_TYPES.includes(apiTransaction.TransactionType) &&
      apiTransaction.Details?.DebtorAccount != null &&
      apiTransaction.Details.DebtorAccount.length > 0
    const pairTransactionIndex = hasPairTransaction
      ? apiTransactions.findIndex((t) => t.TransactionID !== apiTransaction.TransactionID &&
          t.Details?.s_OrderNumber === apiTransaction.Details?.s_OrderNumber)
      : -1

    if (pairTransactionIndex !== -1) {
      transactions.push(convertTransfer(apiTransaction, apiTransactions[pairTransactionIndex]))
      apiTransactions.splice(pairTransactionIndex, 1)
    } else if (CASH_TRANSACTION_TYPES.includes(apiTransaction.TransactionType) ||
      apiTransaction.Details?.s_PaymentBasis === CASH_PAYMENT_BASIS) {
      transactions.push(convertCashTransaction(apiTransaction))
    } else {
      transactions.push(convertTransaction(apiTransaction))
    }
  }

  return transactions
}

export function convertCreditCard (card: CardListResponse, balance: CardBalanceResponse): CreditCard {
  assert(balance.CardID === card.CardID, 'card balance does not belong to the card', card.CardType)
  assert(balance.CurrencyCode === card.CardBalanceCurrency, 'unexpected credit card balance currency', balance.CurrencyCode, card.CardBalanceCurrency)
  const id = balance.AccountNumber + balance.CurrencyCode
  return {
    cardID: card.CardID,
    cardType: card.CardType,
    account: {
      id,
      type: AccountType.ccard,
      title: card.CardTypeDescription,
      instrument: balance.CurrencyCode,
      // Overpayment is positive, debt is negative: AvailableBalance = OverdraftAmount + Balance
      balance: balance.Balance,
      creditLimit: balance.OverdraftAmount,
      syncIds: [balance.AccountNumber, card.MaskedPan],
      ProductCodeCore: balance.ProductCodeCore
    }
  }
}

export function addDebitCardSyncIds (accounts: RaiffAccount[], balances: CardBalanceResponse[]): void {
  for (const balance of balances) {
    const account = accounts.find(account => account.id === balance.AccountNumber + balance.CurrencyCode)
    if (account != null && balance.MaskedPan != null && balance.MaskedPan !== '' && !account.syncIds.includes(balance.MaskedPan)) {
      account.syncIds.push(balance.MaskedPan)
    }
  }
}

export function isCreditCard (card: Pick<CardListResponse, 'CardCategoryCode' | 'CreditCardFlag'>): boolean {
  if (card.CardCategoryCode !== 'CREDIT') {
    return false
  }
  assert(card.CreditCardFlag === 0 || card.CreditCardFlag === 1, 'unexpected credit card flag', card.CreditCardFlag)
  return card.CreditCardFlag === 1
}

export function convertCardTransaction (t: CardTransactionResponse, account: RaiffAccount): ExtendedTransaction {
  const amount = t.CreditAmount - t.DebitAmount
  let sum: number | null = amount
  let invoice: Amount | null = null
  if (t.CurrencyCode !== account.instrument) {
    // Foreign purchases are listed in the original currency only, without the amount in the card currency
    sum = null
    invoice = { sum: amount, instrument: t.CurrencyCode }
  }

  const isRepayment = t.TransactionType === 'Income' && t.Description === CARD_REPAYMENT_CREDIT_DESCRIPTION
  const merchantTitle = t.TransactionType === 'POS' ? t.TransactionBeneficiary ?? t.Description : t.Description
  const transaction: ExtendedTransaction = {
    hold: false,
    date: new Date(t.ValueDate),
    movements: [
      {
        id: t.TransactionID,
        account: { id: account.id },
        invoice,
        sum,
        fee: 0
      }
    ],
    merchant: t.TransactionType !== 'Income' && merchantTitle !== ''
      ? {
          fullTitle: merchantTitle,
          mcc: null,
          location: null
        }
      : null,
    comment: t.TransactionType === 'Income' && !isRepayment
      ? t.Description
      : null
  }
  if (isRepayment) {
    transaction.groupKeys = [makeCardRepaymentGroupKey(t.ValueDate, t.CreditAmount - t.DebitAmount, t.CurrencyCode)]
  }
  return transaction
}

function groupInstallmentsByPurchase (installments: CardTransactionResponse[]): CardTransactionResponse[][] {
  const occurrences = new Map<string, number>()
  const purchases = new Map<string, CardTransactionResponse[]>()
  for (const t of installments) {
    const purchaseKey = JSON.stringify([t.ProcessedDate, t.Description, t.OriginalCurrencyAmount, t.OriginalCurrencyCode, t.InstallmentCount])
    const installmentKey = `${purchaseKey}#${t.InstallmentOrderNumber ?? ''}`
    const occurrence = occurrences.get(installmentKey) ?? 0
    occurrences.set(installmentKey, occurrence + 1)
    const key = `${purchaseKey}#${occurrence}`
    purchases.set(key, [...purchases.get(key) ?? [], t])
  }
  return [...purchases.values()]
}

export function convertInstallmentPurchase (installments: CardTransactionResponse[], account: RaiffAccount): ExtendedTransaction | null {
  const first = installments.find(t => Number(t.InstallmentOrderNumber) === 1)
  if (first === undefined || installments.length !== first.InstallmentCount) {
    return null
  }
  for (const t of installments) {
    assert(t.CurrencyCode === account.instrument, 'unexpected installment currency', t.CurrencyCode, account.instrument)
  }
  const sum = Number(installments.reduce((total, t) => total + t.CreditAmount - t.DebitAmount, 0).toFixed(2))
  const isForeign = first.OriginalCurrencyCode != null && first.OriginalCurrencyAmount != null && first.OriginalCurrencyCode !== account.instrument
  return {
    hold: false,
    date: new Date(first.ProcessedDate),
    movements: [
      {
        id: first.TransactionID,
        account: { id: account.id },
        invoice: isForeign
          ? { sum: Math.sign(sum) * Number(first.OriginalCurrencyAmount), instrument: String(first.OriginalCurrencyCode) }
          : null,
        sum,
        fee: 0
      }
    ],
    merchant: {
      fullTitle: first.TransactionBeneficiary ?? first.Description,
      mcc: null,
      location: null
    },
    comment: `Broj rata: ${first.InstallmentCount}`
  }
}

export function convertCardTransactions (apiTransactions: CardTransactionResponse[], account: RaiffAccount): ExtendedTransaction[] {
  const transactions = apiTransactions
    .filter(t => t.InstallmentCount == null)
    .map(t => convertCardTransaction(t, account))
  const purchases = groupInstallmentsByPurchase(apiTransactions.filter(t => t.InstallmentCount != null))
  for (const installments of purchases) {
    const transaction = convertInstallmentPurchase(installments, account)
    if (transaction != null) {
      transactions.push(transaction)
    }
  }
  return transactions
}

// The bank rejects turnover requests longer than 12 months (Err_95400), so the range is split into such periods.
export function splitDateRange (fromDate: Date, toDate: Date): Array<[Date, Date]> {
  const periods: Array<[Date, Date]> = []
  let start = moment(fromDate)
  while (!start.isAfter(toDate, 'day')) {
    const end = moment.min(start.clone().add(1, 'year').subtract(1, 'day'), moment(toDate))
    periods.push([start.toDate(), end.toDate()])
    start = end.clone().add(1, 'day')
  }
  return periods
}
