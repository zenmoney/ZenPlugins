import type { Bindings, Cashback, DatedPeriod, PluginCashbacksPayload, Reward, ScopeExclusions } from '../../types/cashback'
import get, { getOptArray, getOptNumber, getOptString } from '../../types/get'
import { AccountType } from '../../types/zenmoney'
import type { Account, Transaction } from '../../types/zenmoney'
import { fetchLoyaltyAccount, fetchLoyaltyCategories, fetchLoyaltyHistoryPage } from './api'
import { readCategoryScope } from './loyalty-scope'

interface LoyaltyData {
  cashbacks?: PluginCashbacksPayload
  account?: Account
  transactions: Transaction[]
}

// Eligibility follows appendix 1 of the Vzaimno rules effective 2026-12-01.
// The products endpoint may expose the 1-2-3 product only through its artwork.
// The Zenmoney Android engine rejects Unicode property escapes (\p{L}), so word boundaries list Latin, Russian and Belarusian letters.
const eligibleCardName = /(?:^|[^0-9a-zа-яёіў])(?:1[-–‑]2[-–‑]3|один[-–‑]два[-–‑]три|premier|pandacard)(?:$|[^0-9a-zа-яёіў])/i
const cardArtwork = /\/card\/1_2_3_(?:mastercard_n_horizontal_small|mastercard_horizontal_big)$/
const minskOffsetMs = 3 * 60 * 60 * 1000
const inactiveStatuses = new Set(['NEW', 'CLOSED', 'ACCOUNT_NOT_FOUND'])
const maxHistoryPages = 1000

function requiredString (value: unknown, path: string): string {
  const result = getOptString(value, path)
  if (result === undefined || result.trim().length === 0) throw new Error(`Не удалось прочитать поле программы «Взаимно»: ${path}`)
  return result
}

function requiredArray (value: unknown, path: string): unknown[] {
  const result = getOptArray(value, path)
  if (result === undefined) throw new Error(`Не удалось прочитать список программы «Взаимно»: ${path}`)
  return result
}

function isEligibleCard (card: unknown): boolean {
  return getOptString(card, 'balance.currency') === 'BYN' && (
    eligibleCardName.test(getOptString(card, 'name') ?? '') ||
    cardArtwork.test(getOptString(card, 'content.horizontalSmall') ?? '') ||
    cardArtwork.test(getOptString(card, 'content.horizontalBig') ?? '')
  )
}

function toMonthlyPeriod (year: number, month: number): DatedPeriod {
  return {
    type: 'month',
    from: new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10),
    to: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
  }
}

function toReward (rate: string): Reward {
  const percent = /^(\d+(?:[.,]\d+)?)\s*%?$/.exec(rate.trim())?.[1]
  return percent === undefined
    ? { type: 'raw', text: rate }
    : { type: 'percent', value: percent.replace(',', '.'), unit: 'PERCENT' }
}

function convertCategories (response: unknown, programId: string, period: DatedPeriod, bindings: Bindings): Cashback[] {
  const categories = new Map<string, Cashback>()
  for (const category of requiredArray(response, 'selectedConditions')) {
    const id = requiredString(category, 'id')
    const title = requiredString(category, 'name')
    const description = getOptString(category, 'description')
    categories.set(id, {
      externalId: `${period.from}:${programId}:${id}`,
      content: { type: 'structured', title, description },
      reward: toReward(requiredString(category, 'categoryRate')),
      period,
      status: 'selected',
      bindings,
      scope: readCategoryScope(id, title, description ?? '')
    })
  }
  const selected = [...categories.values()]
  return selected.map(cashback => {
    if (cashback.scope.type !== 'all_purchases') return cashback
    const exclude: ScopeExclusions = [...(cashback.scope.exclude ?? [])]
    for (const other of selected) {
      if (other.scope.type === 'mcc') exclude.push({ type: 'mcc', mcc: other.scope.mcc })
      if (other.scope.type === 'category') exclude.push({ type: 'text', text: other.scope.category.title })
    }
    return { ...cashback, scope: { type: 'all_purchases', ...(exclude.length > 0 && { exclude }) } }
  })
}

async function loadCategorySnapshot (token: string, bonusAccount: unknown, id: string, bindings: Bindings): Promise<PluginCashbacksPayload | undefined> {
  // The account model declares the list nullable before programs are published.
  if (get(bonusAccount, 'monthCategories') == null) return undefined
  const bankNow = new Date(Date.now() + minskOffsetMs)
  const month = bankNow.getUTCMonth() + 1
  const nextMonth = month % 12 + 1
  const cashbacks: Cashback[] = []
  const seen = new Set<string>()
  for (const record of requiredArray(bonusAccount, 'monthCategories')) {
    const programMonth = getOptNumber(record, 'month')
    if (programMonth === undefined || !Number.isInteger(programMonth) || programMonth < 1 || programMonth > 12) {
      throw new Error('Банк вернул некорректный месяц программы «Взаимно»')
    }
    if (programMonth !== month && programMonth !== nextMonth) continue
    // The native app only opens the category list when the program ID is nonempty.
    const rawProgramId = get(record, 'programId')
    if (rawProgramId == null) continue
    const programId = typeof rawProgramId === 'number' && Number.isSafeInteger(rawProgramId)
      ? String(rawProgramId)
      : rawProgramId
    if (typeof programId !== 'string') {
      const valueType = Array.isArray(programId) ? 'массив' : typeof programId
      throw new Error(`Банк вернул некорректный programId программы «Взаимно» за месяц ${programMonth}. Тип: ${valueType}`)
    }
    if (programId.trim() === '') continue
    const key = `${programMonth}:${programId}`
    if (seen.has(key)) continue
    seen.add(key)
    const year = bankNow.getUTCFullYear() + Number(programMonth < month)
    const response: unknown = await fetchLoyaltyCategories(token, id, programId)
    cashbacks.push(...convertCategories(response, programId, toMonthlyPeriod(year, programMonth), bindings))
  }
  return seen.size === 0 ? undefined : { schemaVersion: 1, cashbacks }
}

function readBonusAmount (value: unknown, path: string): number {
  const rawWhole = get(value, `${path}.integerPart`)
  const whole = typeof rawWhole === 'string' && /^\d+$/.test(rawWhole) ? Number(rawWhole) : rawWhole
  const fraction = getOptNumber(value, `${path}.fractionalPart`)
  const sign = getOptString(value, `${path}.sign`)
  if (typeof whole !== 'number' || !Number.isSafeInteger(whole) || whole < 0 ||
    fraction === undefined || !Number.isInteger(fraction) || fraction < 0 || fraction > 99 ||
    (sign !== 'PLUS' && sign !== 'MINUS')) {
    throw new Error(`Банк вернул некорректную сумму в программе «Взаимно»: ${path}`)
  }
  const cents = whole * 100 + fraction
  if (!Number.isSafeInteger(cents)) throw new Error(`Банк вернул слишком большую сумму в программе «Взаимно»: ${path}`)
  return cents / 100 * (sign === 'MINUS' ? -1 : 1)
}

async function loadHistory (token: string, accountId: string, fromDate: Date, toDate?: Date): Promise<Transaction[]> {
  const transactions: Transaction[] = []
  const ids = new Set<string>()
  let offset = 0
  let totalCount: number | undefined
  for (let page = 0; page < maxHistoryPages; page++) {
    const response: unknown = await fetchLoyaltyHistoryPage(token, offset)
    const operations = requiredArray(response, 'operations')
    const count = getOptNumber(response, 'totalCount')
    if (count === undefined || !Number.isSafeInteger(count) || count < offset + operations.length ||
      (totalCount !== undefined && totalCount !== count) || (operations.length === 0 && offset < count)) {
      throw new Error('Банк вернул несогласованные страницы истории кешбэка')
    }
    totalCount = count
    for (const operation of operations) {
      const id = requiredString(operation, 'operationId')
      if (ids.has(id)) throw new Error('Банк вернул повторяющуюся операцию в истории кешбэка')
      ids.add(id)
      const date = new Date(requiredString(operation, 'paymentDate'))
      if (!Number.isFinite(date.getTime())) throw new Error('Банк вернул некорректную дату операции кешбэка')
      if (date < fromDate || (toDate != null && date > toDate)) continue
      const sum = readBonusAmount(operation, 'transactionSum')
      const comment = [...new Set([
        getOptString(operation, 'operationName')?.trim(),
        getOptString(operation, 'operationDetail.bonusTransactionDescription')?.trim()
      ])].filter(text => text !== undefined && text.length > 0).join('\n')
      const merchantTitle = getOptString(operation, 'operationDetail.merchantName')?.trim() ?? ''
      const mcc = getOptString(operation, 'operationDetail.mccCode')
      const merchant = merchantTitle === ''
        ? null
        : {
            title: merchantTitle,
            mcc: mcc !== undefined && /^\d{4}$/.test(mcc) && mcc !== '0000' ? Number(mcc) : null,
            location: null,
            city: null,
            country: null
          }
      const status = getOptString(operation, 'operationDetail.statusCode')
      transactions.push({
        date,
        movements: [{ id: `${accountId}:${id}`, account: { id: accountId }, invoice: null, sum, fee: 0 }],
        merchant,
        comment: comment === '' ? null : comment,
        hold: status === 'EXECUTED' ? false : status === 'IN_PROGRESS' ? true : null
      })
    }
    offset += operations.length
    if (offset === totalCount) return transactions
  }
  throw new Error('Превышен предел страниц истории кешбэка')
}

export async function loadLoyalty (
  token: string,
  rawCards: unknown[],
  cardIds: string[],
  includeHistory: boolean,
  fromDate: Date,
  toDate?: Date
): Promise<LoyaltyData> {
  const eligibleIds = new Set(rawCards.filter(isEligibleCard).map(card => getOptString(card, 'id')))
  const [firstId, ...otherIds] = [...new Set(cardIds)].filter(id => eligibleIds.has(id))
  const bonusAccount: unknown = await fetchLoyaltyAccount(token)
  const status = requiredString(bonusAccount, 'status')
  if (inactiveStatuses.has(status)) return { cashbacks: { schemaVersion: 1, cashbacks: [] }, transactions: [] }
  if (status !== 'ACTIVE' && status !== 'BLOCKED') throw new Error('Банк вернул неизвестный статус бонусного счёта')

  const id = requiredString(bonusAccount, 'id')
  const cashbacks = status === 'ACTIVE' && firstId !== undefined
    ? await loadCategorySnapshot(token, bonusAccount, id, [
      { type: 'account', externalId: firstId },
      ...otherIds.map(externalId => ({ type: 'account' as const, externalId }))
    ])
    : undefined
  const accountId = `bnb:loyalty:${id}`
  const account: Account = {
    id: accountId,
    type: AccountType.checking,
    title: 'Кешбэк «Взаимно»',
    instrument: 'BYN',
    syncIds: [accountId],
    balance: readBonusAmount(bonusAccount, 'balance')
  }
  const transactions = includeHistory && !ZenMoney.isAccountSkipped(accountId)
    ? await loadHistory(token, accountId, fromDate, toDate)
    : []
  return { cashbacks, account, transactions }
}
