import { getOptArray, getOptBoolean, getOptNumber, getOptString } from '../../types/get'
import {
  Account,
  AccountOrCard,
  AccountType,
  DepositOrLoan,
  ExtendedTransaction,
  Movement,
  NonParsedMerchant
} from '../../types/zenmoney'
import { ConvertedAccount } from './types'

interface RawAccountEntity {
  raw: unknown
  source: string
  id: string
  instrument: string
  balance: number
  naturalSyncIds: string[]
  linkedCards: string[]
}

interface RawCreditCardEntity {
  raw: unknown
  id: string
  instrument: string
  naturalSyncIds: string[]
  accountKind: 'card' | 'additional-card' | 'virtual-card'
  isAdditionalCard: boolean
}

interface RawPrepaidCardEntity {
  raw: unknown
  id: string
  balance: number
  naturalSyncIds: string[]
}

const ACCOUNT_COLLECTIONS = [
  'accountList',
  'depositAccounts',
  'timeDepositAccounts',
  'goldAccounts',
  'silverAccounts',
  'platinumAccounts',
  'cumulativeDeposits',
  'directAccountList',
  'superDirectAccountList',
  'directPlusAccountList',
  'groupAccountList',
  'creditAccountList',
  'currencyProtectedTreasuryAccountList',
  'currencyProtectedTcmbAccountList',
  'currencyProtectedYuvamAccountList',
  'winWinAccountList',
  'akbankAGAccountList'
] as const

const TERM_ACCOUNT_COLLECTIONS = new Set([
  'timeDepositAccounts',
  'cumulativeDeposits',
  'currencyProtectedTreasuryAccountList',
  'currencyProtectedTcmbAccountList',
  'currencyProtectedYuvamAccountList'
])

const METAL_INSTRUMENTS: Record<string, string> = {
  goldAccounts: 'XAU',
  silverAccounts: 'XAG',
  platinumAccounts: 'XPT'
}

export function convertAccounts (apiAccounts: unknown): ConvertedAccount[] {
  const debitCards = getOptArray(apiAccounts, 'debitCardList') ?? []
  const rawAccounts = collectAccountEntities(apiAccounts, debitCards)
  const rawCreditCards = collectCreditCardEntities(apiAccounts)
  const rawPrepaidCards = collectPrepaidCardEntities(apiAccounts)
  logUnsupportedProducts(apiAccounts)
  const allNaturalIds = [
    ...rawAccounts.flatMap(item => [...item.naturalSyncIds, ...item.linkedCards]),
    ...rawCreditCards.flatMap(item => item.naturalSyncIds),
    ...rawPrepaidCards.flatMap(item => item.naturalSyncIds)
  ]
  const counts = countValues(allNaturalIds)

  const convertedDeposits = rawAccounts.map(entity => {
    const naturalSyncIds = unique([...entity.naturalSyncIds, ...entity.linkedCards])
      .filter(value => counts.get(value) === 1)
    const syncIds = naturalSyncIds.length > 0 ? naturalSyncIds : [`akbank:account:${entity.id}`]
    return {
      account: convertDepositAccount(entity, syncIds),
      fetchParams: { type: 'deposit' as const, accountId: entity.id }
    }
  })
  const convertedCreditCards = rawCreditCards.map(entity => {
    const naturalSyncIds = entity.naturalSyncIds.filter(value => counts.get(value) === 1)
    const accountId = creditCardAccountId(entity)
    const syncIds = naturalSyncIds.length > 0 ? naturalSyncIds : [accountId]
    return {
      account: convertCreditCard(entity, syncIds, accountId),
      fetchParams: { type: 'creditCard' as const, cardId: entity.id, isAdditionalCard: entity.isAdditionalCard }
    }
  })
  const convertedPrepaidCards = rawPrepaidCards.map(entity => {
    const naturalSyncIds = entity.naturalSyncIds.filter(value => counts.get(value) === 1)
    return {
      account: convertPrepaidCard(entity, naturalSyncIds),
      fetchParams: { type: 'prepaid' as const, cardId: entity.id }
    }
  })
  return [...convertedDeposits, ...convertedCreditCards, ...convertedPrepaidCards]
}

export function convertTransaction (operation: unknown, account: Account): ExtendedTransaction {
  const isCard = getOptString(operation, 'Amount') !== undefined || getOptString(operation, 'Description') !== undefined
  const amountText = firstString(operation, isCard ? ['Amount', 'amount'] : ['amount', 'amountOnly'])
  const direction = firstString(operation, ['brAlFlg', 'borcAlacak'])
  const sum = applyDirection(parseAmount(amountText, 'transaction amount'), direction, amountText)
  const operationCurrency = normalizeCurrency(firstString(operation, ['Currency', 'dovizAdi', 'currency'], account.instrument))
  const invoice = operationCurrency === account.instrument ? null : { sum, instrument: operationCurrency }
  const date = parseBankDate(bankDateText(operation, isCard))
  const description = normalizeText(firstString(operation, ['Description', 'aciklama'], ''))
  const identifier = bankIdentifier(operation)
  const movement: Movement = {
    id: identifier,
    account: { id: account.id },
    invoice,
    sum: invoice === null ? sum : null,
    fee: 0
  }
  const hold = isCard ? cardHold(direction) : false
  if (isInternalTransfer(description)) {
    return {
      hold,
      date,
      movements: [movement],
      merchant: null,
      comment: description,
      groupKeys: makeTransferGroupKeys(identifier, date, operationCurrency, sum, description)
    }
  }

  const merchant = isCard && sum < 0 ? parseMerchant(description) : null
  return {
    hold,
    date,
    movements: [movement],
    merchant,
    comment: merchant === null ? description : null
  }
}

export function bankIdentifier (operation: unknown): string | null {
  return normalizeIdentifier(firstString(operation, ['Id', 'id', 'transactionKey', 'recNbr'], ''))
}

export function bankDateText (operation: unknown, isCard: boolean, fallback?: string): string {
  return firstString(operation, isCard ? ['Date', 'transactionTimeStamp'] : ['islmTrh', 'accountActivityTimestamp'], fallback)
}

function collectAccountEntities (apiAccounts: unknown, debitCards: unknown[]): RawAccountEntity[] {
  const byId = new Map<string, RawAccountEntity>()
  for (const source of ACCOUNT_COLLECTIONS) {
    for (const raw of getOptArray(apiAccounts, source) ?? []) {
      if (getOptBoolean(raw, 'isOpenBankingAccount') === true) continue
      const id = requiredString(raw, ['Id', 'refId'], 'Akbank account identifier is missing', { source })
      const instrument = METAL_INSTRUMENTS[source] ?? normalizeCurrency(requiredString(
        raw,
        ['dovizAdi', 'currencyShortName', 'bakiyeDovizAdi'],
        'Akbank account currency is missing',
        { source, id }
      ))
      const balanceText = requiredString(
        raw,
        ['toplamBakiye', 'currentBalanceAmount', 'bakiye'],
        'Akbank account balance is missing',
        { source, id }
      )
      const entity: RawAccountEntity = {
        raw,
        source,
        id,
        instrument,
        balance: parseAmount(balanceText, 'account balance'),
        naturalSyncIds: naturalAccountIds(raw),
        linkedCards: linkedDebitCards(raw, debitCards)
      }
      const previous = byId.get(id)
      if (previous !== undefined) {
        console.assert(previous.instrument === entity.instrument, 'Akbank returned conflicting duplicate account entities', {
          id,
          previousSource: previous.source,
          source,
          previousInstrument: previous.instrument,
          instrument: entity.instrument
        })
        if (TERM_ACCOUNT_COLLECTIONS.has(source) && !TERM_ACCOUNT_COLLECTIONS.has(previous.source)) byId.set(id, entity)
        else {
          previous.naturalSyncIds = unique([...previous.naturalSyncIds, ...entity.naturalSyncIds])
          previous.linkedCards = unique([...previous.linkedCards, ...entity.linkedCards])
        }
      } else {
        byId.set(id, entity)
      }
    }
  }
  return Array.from(byId.values()).sort((left, right) => left.id.localeCompare(right.id))
}

function collectCreditCardEntities (apiAccounts: unknown): RawCreditCardEntity[] {
  const byId = new Map<string, RawCreditCardEntity>()
  for (const source of [
    { name: 'creditCardList', accountKind: 'card', isAdditionalCard: false },
    { name: 'additionalCardList', accountKind: 'additional-card', isAdditionalCard: true },
    { name: 'virtualCardList', accountKind: 'virtual-card', isAdditionalCard: false }
  ] as const) {
    for (const raw of getOptArray(apiAccounts, source.name) ?? []) {
      if (getOptBoolean(raw, 'isOpenBankingCard') === true) continue
      const id = requiredString(raw, ['Id', 'id', 'refId'], 'Akbank credit-card identifier is missing', { source: source.name })
      const instrument = normalizeCurrency(firstString(raw, ['currencyName', 'currencyNameDesc'], 'TRY'))
      const cardNumber = normalizeCardNumber(firstString(raw, ['cardNo', 'cardNumber', 'digitalCardNo'], ''))
      const key = `${source.accountKind}:${id}`
      const previous = byId.get(key)
      if (previous !== undefined) {
        console.assert(previous.instrument === instrument, 'Akbank returned conflicting duplicate credit-card entities', {
          id,
          source: source.name,
          previousInstrument: previous.instrument,
          instrument
        })
        previous.naturalSyncIds = unique([
          ...previous.naturalSyncIds,
          ...(cardNumber === null ? [] : [cardNumber])
        ])
      } else {
        byId.set(key, {
          raw,
          id,
          instrument,
          naturalSyncIds: cardNumber === null ? [] : [cardNumber],
          accountKind: source.accountKind,
          isAdditionalCard: source.isAdditionalCard
        })
      }
    }
  }
  return Array.from(byId.values()).sort((left, right) => creditCardAccountId(left).localeCompare(creditCardAccountId(right)))
}

function collectPrepaidCardEntities (apiAccounts: unknown): RawPrepaidCardEntity[] {
  const byId = new Map<string, RawPrepaidCardEntity>()
  for (const raw of getOptArray(apiAccounts, 'prepaidCardList') ?? []) {
    const id = requiredString(raw, ['Id', 'id'], 'Akbank prepaid-card identifier is missing', { source: 'prepaidCardList' })
    const balanceText = requiredString(raw, ['bakiye'], 'Akbank prepaid-card balance is missing', { id })
    const cardNumber = normalizeCardNumber(firstString(raw, ['kartNo'], ''))
    const entity: RawPrepaidCardEntity = {
      raw,
      id,
      balance: parseAmount(balanceText, 'prepaid-card balance'),
      naturalSyncIds: cardNumber === null ? [] : [cardNumber]
    }
    const previous = byId.get(id)
    if (previous !== undefined) {
      console.assert(previous.balance === entity.balance, 'Akbank returned conflicting duplicate prepaid-card entities', {
        id,
        previousBalance: previous.balance,
        balance: entity.balance
      })
      previous.naturalSyncIds = unique([...previous.naturalSyncIds, ...entity.naturalSyncIds])
    } else {
      byId.set(id, entity)
    }
  }
  return Array.from(byId.values()).sort((left, right) => left.id.localeCompare(right.id))
}

function convertDepositAccount (entity: RawAccountEntity, syncIds: string[]): Account {
  const title = normalizeText(firstString(entity.raw, ['hesapAdi', 'hesapTuruAdi', 'Description'], 'Akbank Hesabı')) ?? 'Akbank Hesabı'
  const isTerm = TERM_ACCOUNT_COLLECTIONS.has(entity.source) || getOptBoolean(entity.raw, 'isVadeli') === true
  if (!isTerm) {
    const overdraftText = firstString(entity.raw, ['artiPara', 'overdraftLimitAmount'], '')
    const creditLimit = overdraftText === '' ? 0 : Math.abs(parseAmount(overdraftText, 'overdraft limit'))
    const account: AccountOrCard = {
      id: `akbank:account:${entity.id}`,
      type: entity.linkedCards.length > 0 ? AccountType.ccard : AccountType.checking,
      title,
      instrument: entity.instrument,
      syncIds,
      balance: entity.balance,
      creditLimit,
      ...(creditLimit > 0 ? { available: entity.balance + creditLimit } : {})
    }
    return account
  }

  const startDate = parseBankDate(requiredString(entity.raw, ['vadeBasi'], 'Akbank term-account start date is missing', {
    id: entity.id,
    source: entity.source
  }))
  const endDate = parseBankDate(requiredString(entity.raw, ['vadeSonu'], 'Akbank term-account end date is missing', {
    id: entity.id,
    source: entity.source
  }))
  const endDateOffset = Math.max(0, Math.round((endDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000)))
  const percentText = firstString(entity.raw, ['faizOrani'], '')
  const account: DepositOrLoan = {
    id: `akbank:account:${entity.id}`,
    type: AccountType.deposit,
    title,
    instrument: entity.instrument,
    syncIds,
    balance: entity.balance,
    startDate,
    startBalance: entity.balance,
    capitalization: getOptBoolean(entity.raw, 'isCumulative') ?? false,
    percent: percentText === '' ? null : parseAmount(percentText, 'interest rate'),
    endDateOffsetInterval: 'day',
    endDateOffset,
    payoffInterval: null,
    payoffStep: 0
  }
  return account
}

function convertCreditCard (entity: RawCreditCardEntity, syncIds: string[], accountId: string): AccountOrCard {
  logForeignCurrencyDebt(entity)
  const availableText = firstString(entity.raw, ['availableLimit', 'cardAvailableLimit'], '')
  const limitText = firstString(entity.raw, ['TotalLimit', 'totalLimit'], '')
  const available = availableText === '' ? null : parseAmount(availableText, 'credit-card available limit')
  const creditLimit = limitText === '' ? null : Math.abs(parseAmount(limitText, 'credit-card limit'))
  const remainingDebtText = firstString(entity.raw, ['RemainingExtractDebt', 'remainingDebt', 'ExtractDebt'], '')
  const balance = available !== null && creditLimit !== null
    ? available - creditLimit
    : remainingDebtText === '' ? null : -Math.abs(parseAmount(remainingDebtText, 'credit-card debt'))
  const statementDebtText = firstString(entity.raw, ['ExtractDebt', 'remainingDebt'], '')
  const graceDateText = firstString(entity.raw, ['paymentDueDate'], '')
  return {
    id: accountId,
    type: AccountType.ccard,
    title: normalizeText(firstString(entity.raw, ['newCardTurAciklama', 'cardTurAciklama', 'cardGorselName'], 'Akbank Kredi Kartı')) ?? 'Akbank Kredi Kartı',
    instrument: entity.instrument,
    syncIds,
    balance,
    available,
    creditLimit,
    totalAmountDue: statementDebtText === '' ? null : Math.abs(parseAmount(statementDebtText, 'statement debt')),
    gracePeriodEndDate: graceDateText === '' ? null : parseBankDate(graceDateText)
  }
}

function creditCardAccountId (entity: RawCreditCardEntity): string {
  return `akbank:${entity.accountKind}:${entity.id}`
}

function convertPrepaidCard (entity: RawPrepaidCardEntity, naturalSyncIds: string[]): AccountOrCard {
  return {
    id: `akbank:prepaid:${entity.id}`,
    type: AccountType.ccard,
    title: normalizeText(firstString(entity.raw, ['kartTipiDesc', 'kartTipi'], 'Prepaid Kart')) ?? 'Prepaid Kart',
    instrument: 'TRY',
    syncIds: naturalSyncIds.length > 0 ? naturalSyncIds : [`akbank:prepaid:${entity.id}`],
    balance: entity.balance,
    creditLimit: 0
  }
}

function logUnsupportedProducts (apiAccounts: unknown): void {
  const istanbulCards = getOptArray(apiAccounts, 'istanbulKartLists') ?? []
  if (istanbulCards.length > 0) {
    console.info('Akbank returned Istanbulkart cards that are not synchronized', { count: istanbulCards.length })
  }
  const flexibleAccounts = getOptArray(apiAccounts, 'flexibleAccountList') ?? []
  if (flexibleAccounts.length > 0) {
    console.info('Akbank returned flexible saving accounts that are not synchronized', { count: flexibleAccounts.length })
  }
}

function logForeignCurrencyDebt (entity: RawCreditCardEntity): void {
  const debts = [
    { amountFields: ['ExtractDebtYp', 'RemainingExtractDebtYp'], currencyField: 'ExtractDebtYpCurrency' },
    { amountFields: ['ExtractDebtYp2', 'RemainingExtractDebtYp2'], currencyField: 'ExtractDebtYpCurrency2' }
  ].map(fields => ({
    amount: firstString(entity.raw, fields.amountFields, ''),
    currency: firstString(entity.raw, [fields.currencyField], '')
  })).filter(debt => debt.amount !== '' || debt.currency !== '')
  if (debts.length > 0) {
    console.info('Akbank credit card has debt in another currency that its balance does not include', { debts })
  }
}

function naturalAccountIds (raw: unknown): string[] {
  const iban = normalizeIdentifier(firstString(raw, ['ibanNumber', 'iban', 'ibanNumberFormatted'], ''))
  const accountNumber = normalizeIdentifier(firstString(raw, ['subeKoduHesapNo'], ''))
  const number = normalizeIdentifier(firstString(raw, ['hesapNo', 'accountNumber'], ''))
  const branch = normalizeIdentifier(firstString(raw, ['subeKodu', 'branchCode'], ''))
  const domestic = accountNumber ?? (number === null ? null : branch === null ? number : `${branch}-${number}`)
  return unique([iban, domestic].filter((value): value is string => value !== null))
}

function linkedDebitCards (account: unknown, debitCards: unknown[]): string[] {
  const accountNumber = normalizeIdentifier(firstString(account, ['hesapNo', 'accountNumber'], ''))
  const branch = normalizeIdentifier(firstString(account, ['subeKodu', 'branchCode'], ''))
  return unique(debitCards.flatMap(card => {
    const cardAccount = normalizeIdentifier(firstString(card, ['kartHesapNo'], ''))
    const cardBranch = normalizeIdentifier(firstString(card, ['kartHesapSube'], ''))
    if (accountNumber === null || cardAccount !== accountNumber || (branch !== null && cardBranch !== null && branch !== cardBranch)) return []
    const number = normalizeCardNumber(firstString(card, ['maskeliKartNo'], ''))
    return number === null ? [] : [number]
  }))
}

function parseMerchant (description: string | null): NonParsedMerchant | null {
  if (description === null || description === '') return null
  return { fullTitle: description, mcc: null, location: null }
}

function applyDirection (amount: number, direction: string, rawAmount: string): number {
  const normalized = direction.trim().toLocaleUpperCase('tr-TR')
  const explicitNegative = /^\s*-/.test(rawAmount) || amount < 0
  if (['B', 'BORÇ', 'BORC', 'D', 'DEBIT'].includes(normalized)) {
    console.assert(!(!explicitNegative && /^\s*\+/.test(rawAmount)), 'Akbank transaction sign conflicts with its debit direction', { direction })
    return -Math.abs(amount)
  }
  if (['A', 'ALACAK', 'C', 'CREDIT'].includes(normalized)) {
    console.assert(!explicitNegative, 'Akbank transaction sign conflicts with its credit direction', { direction })
    return Math.abs(amount)
  }
  console.assert(explicitNegative || /^\s*\+/.test(rawAmount), 'Akbank transaction direction is unknown and amount has no explicit sign', {
    direction: normalized
  })
  return amount
}

function cardHold (direction: string): boolean | null {
  const normalized = direction.trim().toLocaleUpperCase('tr-TR')
  if (normalized === 'P') return true
  if (normalized === 'A' || normalized === 'B') return false
  console.info('Akbank card transaction has an unknown state', { direction: normalized })
  return null
}

function parseAmount (value: string, context: string): number {
  const cleaned = value.replace(/[^0-9,.-]/g, '')
  console.assert(cleaned !== '' && /\d/.test(cleaned), `Akbank ${context} is invalid`, { value })
  const lastComma = cleaned.lastIndexOf(',')
  const lastDot = cleaned.lastIndexOf('.')
  let normalized = cleaned
  if (lastComma > lastDot) normalized = cleaned.replace(/\./g, '').replace(',', '.')
  else if (lastDot > lastComma && lastComma >= 0) normalized = cleaned.replace(/,/g, '')
  else if (/^-?\d{1,3}(?:\.\d{3})+$/.test(cleaned)) normalized = cleaned.replace(/\./g, '')
  else if (lastComma >= 0) normalized = cleaned.replace(',', '.')
  const amount = Number(normalized)
  console.assert(Number.isFinite(amount), `Akbank ${context} is invalid`, { value })
  return amount
}

export function readBankDate (value: string): Date | null {
  if (/^\d{13}$/.test(value)) return new Date(Number(value))
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }
  const match = value.match(/^(\d{2})[./-](\d{2})[./-](\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/)
  if (match === null) return null
  return new Date(
    Number(match[3]),
    Number(match[2]) - 1,
    Number(match[1]),
    Number(match[4] ?? 0),
    Number(match[5] ?? 0),
    Number(match[6] ?? 0)
  )
}

/** Day number of a bank date as the bank states it: a zone-less text in its written day, an instant (epoch milliseconds or a zoned ISO string) in UTC. */
export function readBankDay (value: string): number | null {
  const date = readBankDate(value)
  if (date === null) return null
  return /^\d{13}$/.test(value) || /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)
    ? Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
    : Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
}

function parseBankDate (value: string): Date {
  const date = readBankDate(value)
  console.assert(date !== null, /^\d{4}-\d{2}-\d{2}T/.test(value) ? 'Akbank transaction date is invalid' : 'Akbank transaction date has an unsupported format', { value })
  return date as Date
}

function normalizeCurrency (value: string): string {
  const normalized = value.replace(/[^A-Za-z]/g, '').toUpperCase()
  const mapped: Record<string, string> = {
    TL: 'TRY',
    YTL: 'TRY',
    TRY: 'TRY',
    TRKLIRASI: 'TRY',
    ALTIN: 'XAU',
    GRAMALTIN: 'XAU'
  }
  const currency = mapped[normalized] ?? normalized
  console.assert(/^[A-Z]{3,8}$/.test(currency), 'Akbank currency is invalid', { value })
  return currency
}

function normalizeCardNumber (value: string): string | null {
  const cleaned = value.replace(/[\s-]/g, '')
  if (cleaned === '') return null
  if (/^\d{12,19}$/.test(cleaned)) return `${cleaned.slice(0, 6)}${'*'.repeat(cleaned.length - 10)}${cleaned.slice(-4)}`
  console.assert(/^[0-9*Xx]{8,24}$/.test(cleaned), 'Akbank masked card number has an invalid format')
  return cleaned.replace(/[Xx]/g, '*')
}

function normalizeIdentifier (value: string): string | null {
  const normalized = value.replace(/\s+/g, '').trim()
  return normalized === '' ? null : normalized
}

function normalizeText (value?: string | null): string | null {
  if (value === undefined || value === null) return null
  const normalized = value.replace(/\s+/g, ' ').trim()
  return normalized === '' ? null : normalized
}

function isInternalTransfer (description: string | null): boolean {
  if (description === null) return false
  return /\b(virman|hesaplar(?:ı|i)m arası|kendi hesab(?:ı|i)m)\b/iu.test(description)
}

function extractIdentifiers (description: string | null): string[] | null {
  if (description === null) return null
  const values = description.match(/TR(?:\s*\d){24}/gi)?.map(value => value.replace(/\s+/g, '').toUpperCase()) ?? []
  return values.length === 0 ? null : unique(values)
}

function makeTransferGroupKeys (
  identifier: string | null,
  date: Date,
  instrument: string,
  sum: number,
  description: string | null
): Array<string | null> {
  const ibans = extractIdentifiers(description)
  return [
    identifier === null ? null : `akbank:reference:${identifier}`,
    ibans === null ? null : `akbank:iban:${ibans.sort().join(':')}:${Math.abs(sum).toFixed(8)}`,
    `akbank:inner:${formatDay(date)}:${instrument}:${Math.abs(sum).toFixed(8)}`
  ]
}

function formatDay (date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function requiredString (
  value: unknown,
  paths: string[],
  message: string,
  context: Record<string, unknown>
): string {
  const result = firstString(value, paths, '')
  console.assert(result.trim() !== '', message, { ...context, expectedFields: paths })
  return result
}

function firstString (value: unknown, paths: string[], fallback?: string): string {
  for (const path of paths) {
    const found = getOptString(value, path)
    if (found !== undefined && found.trim() !== '') return found
    const number = getOptNumber(value, path)
    if (number !== undefined) return String(number)
  }
  if (fallback !== undefined) return fallback
  console.assert(false, 'Akbank response is missing a required string field', { expectedFields: paths })
  return ''
}

function countValues (values: string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return counts
}

function unique<T> (values: T[]): T[] {
  return Array.from(new Set(values))
}
