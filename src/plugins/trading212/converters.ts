import { AccountOrCard, AccountType, Movement, Transaction } from '../../types/zenmoney'
import { AccountSummary, ExportOperation, Preferences } from './models'

const CURRENCY_CONVERSION_ACTION = 'Currency conversion'

function getCurrencyAccountId (accountId: string, currency: string): string {
  return `${accountId}-${currency.toLowerCase()}`
}

function getAccountIdForCurrency (accountId: string, accountCurrency: string, currency: string): string {
  return currency === accountCurrency ? accountId : getCurrencyAccountId(accountId, currency)
}

function getOperationCurrency (op: ExportOperation): string | null {
  const rawCurrency = 'Total' in op ? op['Currency (Total)'] : op['Currency (Gross Total)']
  const currency = rawCurrency?.trim() ?? ''
  return currency === '' ? null : currency
}

interface ConversionLegs {
  fromAmount: number
  fromCurrency: string
  toAmount: number
  toCurrency: string
}

function getConversionLegs (op: ExportOperation): ConversionLegs | null {
  const fromAmountRaw = op['Currency conversion from amount']?.trim() ?? ''
  const fromCurrency = op['Currency (Currency conversion from amount)']?.trim() ?? ''
  const toAmountRaw = op['Currency conversion to amount']?.trim() ?? ''
  const toCurrency = op['Currency (Currency conversion to amount)']?.trim() ?? ''
  if (fromAmountRaw === '' || fromCurrency === '' || toAmountRaw === '' || toCurrency === '') {
    return null
  }
  const fromAmount = Number(fromAmountRaw)
  const toAmount = Number(toAmountRaw)
  if (!Number.isFinite(fromAmount) || !Number.isFinite(toAmount) || fromAmount <= 0 || toAmount <= 0) {
    return null
  }
  return { fromAmount, fromCurrency, toAmount, toCurrency }
}

function getOperationCurrencies (op: ExportOperation): string[] {
  if (op.Action === CURRENCY_CONVERSION_ACTION) {
    const legs = getConversionLegs(op)
    if (legs != null) {
      return [legs.fromCurrency, legs.toCurrency]
    }
  }
  const currency = getOperationCurrency(op)
  return currency == null ? [] : [currency]
}

function getConversionFee (op: ExportOperation): { amount: number, currency: string | null } {
  const rawFee = op['Currency conversion fee']?.trim() ?? ''
  const rawFeeCurrency = op['Currency (Currency conversion fee)']?.trim() ?? ''
  if (rawFee !== '') {
    const fee = Number(rawFee)
    if (!Number.isFinite(fee)) {
      throw new Error(`Invalid Trading212 currency conversion fee for ${op.ID}`)
    }
    const amount = fee === 0 ? 0 : -Math.abs(fee)
    const currency = rawFeeCurrency !== '' ? rawFeeCurrency : getOperationCurrency(op)
    return { amount, currency }
  }
  const totalRaw = 'Total' in op ? op.Total.trim() : ''
  const totalCurrency = getOperationCurrency(op)
  if (totalRaw !== '' && totalCurrency != null) {
    const fee = Number(totalRaw)
    if (!Number.isFinite(fee)) {
      throw new Error(`Invalid Trading212 operation amount for ${op.ID}`)
    }
    return { amount: fee === 0 ? 0 : -Math.abs(fee), currency: totalCurrency }
  }
  return { amount: 0, currency: null }
}

export function convertAccount (accountSummary: AccountSummary): { account: AccountOrCard, card: AccountOrCard } {
  const id = accountSummary.id.toString()
  const rawCardBalance =
    accountSummary.totalValue -
    accountSummary.investments.currentValue -
    accountSummary.cash.availableToTrade -
    accountSummary.cash.reservedForOrders -
    accountSummary.cash.inPies
  const cardBalance = Math.max(0, Number(rawCardBalance.toFixed(2)))
  const accountBalance = Number((accountSummary.totalValue - cardBalance).toFixed(2))
  return {
    account: {
      id,
      type: AccountType.investment,
      title: 'Trading212',
      instrument: accountSummary.currency,
      balance: accountBalance,
      syncIds: [id]
    },
    card: {
      id: id + '-card',
      type: AccountType.ccard,
      title: 'Trading212 Card',
      instrument: accountSummary.currency,
      balance: cardBalance,
      syncIds: [id + '-card']
    }
  }
}

export function convertCurrencyAccounts (
  accountSummary: AccountSummary,
  operations: ExportOperation[]
): AccountOrCard[] {
  const primaryCurrency = accountSummary.currency
  const accountId = accountSummary.id.toString()
  const currencies = new Set<string>()
  for (const operation of operations) {
    for (const currency of getOperationCurrencies(operation)) {
      if (currency !== primaryCurrency) {
        currencies.add(currency)
      }
    }
  }
  return [...currencies].sort().map(currency => {
    const id = getCurrencyAccountId(accountId, currency)
    return {
      id,
      type: AccountType.checking,
      title: `Trading212 ${currency}`,
      instrument: currency,
      balance: null,
      syncIds: [id]
    }
  })
}

export function convertTransactions (
  operations: ExportOperation[],
  accountId: string,
  cardId: string,
  accountCurrency: string,
  preferences: Preferences
): Transaction[] {
  return operations.flatMap(op => convertTransaction(op, accountId, cardId, accountCurrency, preferences))
}

function convertCurrencyConversion (
  op: ExportOperation,
  legs: ConversionLegs,
  date: Date,
  accountId: string,
  accountCurrency: string
): Transaction[] {
  const fee = getConversionFee(op)
  const fromMovement: Movement = {
    id: `${op.ID}:from`,
    account: { id: getAccountIdForCurrency(accountId, accountCurrency, legs.fromCurrency) },
    invoice: null,
    sum: -legs.fromAmount,
    fee: 0
  }
  const toMovement: Movement = {
    id: `${op.ID}:to`,
    account: { id: getAccountIdForCurrency(accountId, accountCurrency, legs.toCurrency) },
    invoice: null,
    sum: legs.toAmount,
    fee: 0
  }
  if (fee.amount !== 0) {
    if (fee.currency === legs.toCurrency) {
      toMovement.fee = fee.amount
    } else if (fee.currency === legs.fromCurrency) {
      fromMovement.fee = fee.amount
    } else if (fee.currency == null) {
      throw new Error(`Missing Trading212 currency conversion fee currency for ${op.ID}`)
    } else {
      throw new Error(`Unsupported Trading212 currency conversion fee currency ${fee.currency} for ${op.ID}`)
    }
  }

  const notes = op.Notes?.trim()
  const comment = notes != null && notes !== '' && notes !== op.Action
    ? `${op.Action}: ${notes}`
    : op.Action

  return [
    {
      hold: false,
      date,
      movements: [fromMovement, toMovement],
      comment,
      merchant: null
    }
  ]
}

function convertTransaction (
  op: ExportOperation,
  accountId: string,
  cardId: string,
  accountCurrency: string,
  preferences: Preferences
): Transaction[] {
  const time = 'Time (UTC)' in op ? op['Time (UTC)'] : op.Time
  const date = new Date('Time (UTC)' in op ? time : `${time}+00:00`)

  console.log('Converting operation', op)

  if (op.Action === CURRENCY_CONVERSION_ACTION) {
    const legs = getConversionLegs(op)
    if (legs != null) {
      return convertCurrencyConversion(op, legs, date, accountId, accountCurrency)
    }
  }

  const isCardDebit = op.Action === 'Card debit'
  const isCardCashback = op.Action === 'Spending cashback' && !preferences.investCashback
  const isCardTransaction = isCardDebit || isCardCashback
  const amount = Number('Total' in op ? op.Total : op['Gross Total'])
  const currency = getOperationCurrency(op)

  if (!Number.isFinite(amount)) {
    throw new Error(`Invalid Trading212 operation amount for ${op.ID}`)
  }
  if (currency == null) {
    throw new Error(`Missing Trading212 operation currency for ${op.ID}`)
  }

  const isSameCurrency = currency === accountCurrency
  const localAccountId = isCardTransaction && isSameCurrency
    ? cardId
    : getAccountIdForCurrency(accountId, accountCurrency, currency)
  const localMovement: Movement = {
    id: op.ID,
    account: { id: localAccountId },
    invoice: null,
    sum: amount,
    fee: 0
  }

  const isExternalTransfer = (op.Action === 'Deposit' || op.Action === 'Withdrawal') && amount !== 0
  const movements: Transaction['movements'] = isExternalTransfer
    ? [
        localMovement,
        {
          id: null,
          account: {
            type: null,
            instrument: currency,
            company: null,
            syncIds: null
          },
          invoice: null,
          sum: -amount,
          fee: 0
        }
      ]
    : [localMovement]

  const notes = op.Notes?.trim()
  const comment = notes != null && notes !== '' && notes !== op.Action
    ? `${op.Action}: ${notes}`
    : op.Action

  const transactions: Transaction[] = [
    {
      hold: false,
      date,
      movements,
      comment,
      merchant: op['Merchant name'] != null
        ? {
            fullTitle: op['Merchant name'],
            category: op['Merchant category'],
            mcc: null,
            location: null
          }
        : null
    }
  ]

  if (preferences.roundUpTransactions && isCardDebit && isSameCurrency && localMovement.sum !== null) {
    const roundedSum = Math.ceil(Math.abs(localMovement.sum))
    const roundUpAmount = +(roundedSum - Math.abs(localMovement.sum)).toPrecision(5)
    if (roundUpAmount > 0) {
      transactions.push({
        hold: false,
        date,
        movements: [
          {
            id: null,
            account: { id: cardId },
            invoice: null,
            sum: -roundUpAmount,
            fee: 0
          },
          {
            id: null,
            account: { id: accountId },
            invoice: null,
            sum: roundUpAmount,
            fee: 0
          }
        ],
        comment: 'Round up',
        merchant: null
      })
    }
  }

  return transactions
}
