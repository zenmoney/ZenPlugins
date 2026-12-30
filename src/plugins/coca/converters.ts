import get, { getOptArray, getOptNumber, getOptString } from '../../types/get'
import { readRecord, UnsupportedRecord } from './records'
import { AccountOrCard, AccountType, Merchant, Movement, Transaction } from '../../types/zenmoney'
import type { FetchParams, Products } from './types'

function required (value: unknown, path: string): string {
  const text = getOptString(value, path)?.trim()
  if (text == null || text === '') throw new UnsupportedRecord(`Missing COCA field ${path}`)
  return text
}

function amount (value: unknown, path: string): number {
  const number = getOptNumber(value, path)
  if (number == null || !Number.isFinite(number)) throw new UnsupportedRecord(`Invalid COCA amount at ${path}`)
  return number
}

function currency (symbol: string): string {
  if (symbol === 'WUSD' || symbol === 'WEUR') return symbol.slice(1)
  if (symbol === 'USD' || symbol === 'EUR' || symbol === 'USDT') return symbol
  throw new UnsupportedRecord('Unsupported COCA banking instrument')
}

const trackedCrypto = new Set(['USDT', 'USDC', 'CBBTC', 'WETH'])

function cryptoValue (item: unknown, symbol: string): number {
  const quantity = amount(item, 'balance')
  if (!trackedCrypto.has(symbol)) {
    if (quantity === 0) return 0
    throw new UnsupportedRecord('Unsupported COCA crypto asset')
  }
  const reference = amount(item, 'reference_balance')
  if (reference === 0 && quantity === 0) return 0
  if (required(item, 'reference_currency') !== 'USD') throw new UnsupportedRecord('Missing USD valuation')
  return reference
}

// Cards and local banking details are access routes to the same two unified balances.
export function convertAccounts ({ wallet, bankAccounts }: Products): {
  accounts: AccountOrCard[]
  fetchParams: FetchParams
  cryptoAccount: AccountOrCard
} {
  const address = getOptString(wallet, 'wallet_address')?.trim().toLowerCase()
  if (address == null || address === '') throw new Error('Missing COCA wallet address')
  if (get(wallet, 'chain_id') != null && get(wallet, 'chain_id') !== 8453) throw new Error('Unexpected COCA banking chain')
  const tokens = getOptArray(wallet, 'balances')
  if (tokens == null || tokens.length === 0) throw new Error('Missing COCA wallet balances')
  const numbers = new Map<string, Set<string>>()
  for (const bank of bankAccounts) {
    readRecord('bank account', () => {
      const instrument = required(bank, 'currency')
      if (instrument !== 'USD' && instrument !== 'EUR') throw new UnsupportedRecord('Unsupported COCA bank currency')
      const iban = getOptString(bank, 'details.iban')?.trim()
      const number = (iban === '' || iban == null ? getOptString(bank, 'details.account_number') : iban)?.replace(/\s/g, '')
      if (number == null || number === '') return
      const ids = numbers.get(instrument) ?? new Set<string>()
      ids.add(number)
      numbers.set(instrument, ids)
    })
  }
  const accounts: AccountOrCard[] = []
  const seen = new Set<string>()
  let balanceUsd = 0
  for (const item of tokens) {
    readRecord('balance', () => {
      const symbol = required(item, 'token_symbol')
      if (seen.has(symbol)) throw new UnsupportedRecord('Duplicate COCA balance')
      if (symbol === 'WUSD' || symbol === 'WEUR') {
        const instrument = currency(symbol)
        const id = address + ':' + instrument
        accounts.push({
          id,
          instrument,
          type: AccountType.checking,
          title: 'COCA ' + instrument,
          balance: amount(item, 'balance'),
          syncIds: Array.from(numbers.get(instrument) ?? [id]).sort()
        })
      } else {
        balanceUsd += cryptoValue(item, symbol)
      }
      seen.add(symbol)
    })
  }
  // Keep the balance-only wallet separate from banking USD when matching activity.
  const id = 'crypto-USD'
  return {
    accounts,
    fetchParams: { chain: 8453 },
    cryptoAccount: { id, syncIds: [id], title: 'COCA Crypto', type: AccountType.checking, instrument: 'USD', balance: balanceUsd }
  }
}

function merchantFor (party: unknown): Merchant | null {
  const title = getOptString(party, 'merchant.name')?.trim() ?? getOptString(party, 'bank_account.owner_name')?.trim()
  if (title == null || title === '') return null
  const mcc = getOptString(party, 'merchant.mcc')
  const category = getOptString(party, 'merchant.category')?.trim()
  const latitude = parseFloat(getOptString(party, 'merchant.latitude') ?? '')
  const longitude = parseFloat(getOptString(party, 'merchant.longitude') ?? '')
  return {
    title,
    country: null,
    city: null,
    mcc: mcc != null && /^\d{4}$/.test(mcc) ? Number(mcc) : null,
    ...(mcc == null && category != null ? { category } : {}),
    location: Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null
  }
}

function movement (accounts: AccountOrCard[], id: string, value: unknown, sign?: number): Movement {
  const instrument = currency(getOptString(value, 'token_symbol') ?? required(value, 'currency'))
  const account = accounts.find(account => account.instrument === instrument)
  if (account == null) throw new UnsupportedRecord('Missing COCA movement account')
  const raw = amount(value, 'amount')
  const sum = sign == null ? raw : sign * Math.abs(raw)
  return { id, account: { id: account.id }, sum, fee: 0, invoice: null }
}

function isPending (value: unknown): boolean {
  const status = required(value, 'status')
  if (status !== 'Completed' && status !== 'Failed' && status !== 'Pending') throw new UnsupportedRecord('Unknown COCA status')
  return status === 'Pending'
}

// Wirex v2 retail activity types. Unrecognized types need their own movement mapping.
const activityTypes = new Set([
  'Crypto', 'Exchange', 'CardTransaction', 'ExternalCardTransaction', 'CardTransfer', 'CardTopup', 'CardFeesPayment',
  'Sepa', 'AchPush', 'AchPull', 'Fedwire', 'FedNow', 'FasterPayment', 'Swift', 'Spei', 'Pix', 'FpsHk', 'Imps',
  'Instapay', 'BiFast', 'Nip', 'Ipp', 'Pse', 'Chats', 'Cips', 'YieldClaim'
])

function convertActivity (item: unknown, accounts: AccountOrCard[], date: Date): Transaction[] {
  const id = required(item, 'id')
  const type = required(item, 'type')
  if (!activityTypes.has(type)) throw new UnsupportedRecord('Unsupported COCA activity type')
  const direction = required(item, 'direction')
  const hold = isPending(item)
  const failed = get(item, 'status') === 'Failed'
  const reference = getOptString(item, 'reference')?.trim() ?? null
  // COCA's activity schema defaults an omitted operations list to empty.
  const operations = get(item, 'operations', [])
  if (!Array.isArray(operations)) throw new UnsupportedRecord('Invalid COCA operations')
  const records: unknown[] = operations
  const active = records.filter(op => get(op, 'status') !== 'Failed')
  if (failed && active.length === 0) return []

  if (type === 'Exchange') {
    const debit = active.find(op => amount(op, 'operation_amount.amount') < 0)
    const credit = active.find(op => amount(op, 'operation_amount.amount') > 0)
    if (failed || active.length > 2 || (active.length === 2 && (debit == null || credit == null))) {
      throw new UnsupportedRecord('Ambiguous COCA exchange')
    }
    const pending = active.map(isPending).some(Boolean) || hold
    const from = movement(accounts, id, get(debit, 'operation_amount') ?? get(item, 'source_amount'), -1)
    const to = movement(accounts, id, get(credit, 'operation_amount') ?? get(item, 'destination_amount'), 1)
    return [{ date, hold: pending, movements: [from, to], merchant: null, comment: reference }]
  }
  if (direction !== 'Inbound' && direction !== 'Outbound') throw new UnsupportedRecord('Unknown COCA activity direction')
  const incoming = direction === 'Inbound'
  const party = get(item, incoming ? 'source' : 'destination')
  const merchant = merchantFor(party)
  const fee = get(item, 'fee_amount')
  // Inclusion in the posted amount is not specified. Preserve the fee without charging it twice.
  const feeText = fee != null && amount(fee, 'amount') !== 0 ? `Fee ${amount(fee, 'amount')} ${required(fee, 'currency')}` : null
  const description = [reference !== merchant?.title ? reference : null, feeText].filter(Boolean).join(' · ')
  const comment = description === '' ? null : description

  // v2 groups the original charge, refunds and reversals under one activity, even for fully refunded (Failed) purchases.
  if (active.length === 0 && operations.length > 0) throw new UnsupportedRecord('No matching COCA operation')
  const entries = active.length > 0 ? active : [null]
  const ids = new Set<string>()
  const transactions: Transaction[] = []
  for (const op of entries) {
    const transaction = readRecord('operation', (): Transaction => {
      if (op == null && active.length > 0) throw new UnsupportedRecord('Missing COCA operation')
      const operationId = getOptString(op, 'operation_id') ?? id
      if (ids.has(operationId)) throw new UnsupportedRecord('Ambiguous COCA operation IDs')
      const local = op == null
        ? movement(accounts, operationId, get(item, incoming ? 'destination_amount' : 'source_amount'), incoming ? 1 : -1)
        : movement(accounts, operationId, get(op, 'operation_amount'))
      const pending = (op != null && isPending(op)) || hold
      const counterpart = get(item, incoming ? 'source_amount' : 'destination_amount')
      const other = entries.length === 1 && counterpart != null ? counterpart : get(op, 'transaction_amount')
      const instrument = getOptString(other, 'currency') ?? getOptString(other, 'token_symbol')
      const own = accounts.find(account => 'id' in local.account && account.id === local.account.id)
      if (own == null || local.sum == null) throw new Error('Missing COCA account')
      const externalSum = instrument != null ? -Math.sign(local.sum) * Math.abs(amount(other, 'amount')) : -local.sum
      const result = { date, hold: pending, merchant, comment: transactions.length === 0 ? comment : reference }
      const atm = get(item, 'sub_type') === 'Atm'
      const transfer = atm || get(party, 'bank_account') != null || get(party, 'type') === 'ExternalCard' ||
        type === 'Crypto' || get(item, 'sub_type') === 'MoneyTransfer'
      ids.add(operationId)
      if (transfer) {
        const identifier = getOptString(party, 'bank_account.iban') ?? getOptString(party, 'bank_account.account_number') ??
          getOptString(party, 'card.pan_last') ?? getOptString(party, 'wallet.address')
        const external: Movement = {
          id: null,
          sum: externalSum,
          fee: 0,
          invoice: null,
          account: { type: atm ? AccountType.cash : null, instrument: instrument ?? own.instrument, company: null, syncIds: identifier != null ? [identifier] : null }
        }
        return { ...result, movements: local.sum > 0 ? [external, local] : [local, external] }
      }
      if (instrument != null && instrument !== own.instrument) local.invoice = { instrument, sum: -externalSum }
      return { ...result, movements: [local] }
    })
    if (transaction != null) transactions.push(transaction)
  }
  return transactions
}

export function convertTransactions (items: unknown[], accounts: AccountOrCard[], fromDate: Date, toDate?: Date): Transaction[] {
  const transactions: Transaction[] = []
  for (const item of items) {
    const converted = readRecord('activity', () => {
      const date = new Date(required(item, 'created_at'))
      if (!Number.isFinite(date.getTime())) throw new UnsupportedRecord('Invalid COCA activity date')
      if (date < fromDate || (toDate != null && date > toDate)) return []
      return convertActivity(item, accounts, date)
    })
    if (converted != null) transactions.push(...converted)
  }
  return transactions
}
