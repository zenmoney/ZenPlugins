import { Account, Transaction, Movement } from '../../types/zenmoney'
import { StatementEntry } from './models'

export function getOwnAccountTransferRate (description: string | null): number | null | undefined {
  const match = /^Между своими счетами(?: по курсу (\d+(?:[.,]\d+)?))?$/i.exec(description ?? '')
  if (match == null) return undefined
  if (match[1] === undefined) return null
  const rate = Number(match[1].replace(',', '.'))
  assert(Number.isFinite(rate), 'Invalid bank rate in own-account transfer')
  // Some tenge credits print zero when no exchange rate is available.
  return rate === 0 ? null : rate
}

interface OwnAccountMovement {
  transaction: Transaction
  movement: Movement
  accountId: string
  amount: number
  instrument: string
  rate: number | null
}

function matchesOwnAccountCredit (debit: OwnAccountMovement, credit: OwnAccountMovement): boolean {
  if (debit.accountId === credit.accountId || debit.transaction.date.getTime() !== credit.transaction.date.getTime()) return false
  if (debit.instrument === credit.instrument) return credit.rate === null && debit.amount === -credit.amount

  if (debit.instrument !== 'KZT' || credit.rate === null) return false
  // The rate only verifies a match between two printed amounts, each rounded to cents.
  const tolerance = (credit.rate + 1) / 200
  return Math.abs(debit.amount + credit.amount * credit.rate) <= tolerance
}

export function mergeOwnAccountTransfers (entries: readonly StatementEntry[], accounts: readonly Account[]): Transaction[] {
  const instruments = new Map(accounts.map(account => [account.id, account.instrument]))
  const movements: OwnAccountMovement[] = []
  for (const { ownTransferRate: rate, transaction } of entries) {
    const [movement] = transaction.movements
    if (rate === undefined || transaction.hold !== false || transaction.movements.length !== 1 || !('id' in movement.account)) continue
    const accountId = movement.account.id
    const amount = movement.sum ?? movement.invoice?.sum
    const instrument = movement.invoice?.instrument ?? instruments.get(accountId)
    if (amount === undefined || instrument === undefined) continue
    movements.push({ transaction, movement, accountId, amount, instrument, rate })
  }

  const debits = movements.filter(movement => movement.amount < 0)
  const matches = movements.filter(movement => movement.amount > 0).map(credit => ({
    credit,
    debits: debits.filter(debit => matchesOwnAccountCredit(debit, credit))
  }))
  const debitUses = new Map<OwnAccountMovement, number>()
  for (const match of matches) {
    for (const debit of match.debits) debitUses.set(debit, (debitUses.get(debit) ?? 0) + 1)
  }

  const consumed = new Set<Transaction>()
  const merged = new Map<Transaction, Transaction>()
  for (const { credit, debits: candidates } of matches) {
    if (candidates.length !== 1 || debitUses.get(candidates[0]) !== 1) continue
    const [debit] = candidates
    consumed.add(debit.transaction)
    merged.set(credit.transaction, {
      ...credit.transaction,
      movements: [debit.movement, credit.movement],
      merchant: null,
      comment: credit.transaction.comment ?? debit.transaction.comment
    })
  }

  return entries.flatMap(({ transaction }) => consumed.has(transaction) ? [] : [merged.get(transaction) ?? transaction])
}

export function mergeCounterparts (transactions: Transaction[]): Transaction[] {
  const used = new Set<number>()
  const merged: Transaction[] = []

  for (let i = 0; i < transactions.length; i++) {
    if (used.has(i)) continue
    const txA = transactions[i]
    if (txA.movements.length !== 1 || txA.movements[0].sum == null || txA.hold === true) {
      merged.push(txA)
      continue
    }
    const moveA = txA.movements[0]
    const accKeyA = accountKey(moveA.account as { id?: string, syncIds?: string[] | null })
    if (accKeyA === 'unknown') {
      merged.push(txA)
      continue
    }
    if (moveA.account == null || typeof (moveA.account as { id?: string }).id !== 'string') {
      merged.push(txA)
      continue
    }
    let mergedTx: Transaction | null = null
    for (let j = i + 1; j < transactions.length; j++) {
      if (used.has(j)) continue
      const txB = transactions[j]
      if (txB.movements.length !== 1 || txB.movements[0].sum == null || txB.hold === true) continue
      const moveB = txB.movements[0]
      if (moveB.account == null || typeof (moveB.account as { id?: string }).id !== 'string') continue
      const accKeyB = accountKey(moveB.account as { id?: string, syncIds?: string[] | null })
      if (accKeyB === 'unknown' || accKeyB === accKeyA) continue
      if (moveA.invoice != null || moveB.invoice != null) continue
      if (!isSameMinute(txA.date, txB.date)) continue
      const sumsMatch = Math.abs(normalizeSum(moveA.sum ?? 0) + normalizeSum(moveB.sum ?? 0)) < 0.01
      const oppositeSigns = (moveA.sum ?? 0) * (moveB.sum ?? 0) < 0
      const sameAccount = (moveA.account as { id: string }).id === (moveB.account as { id: string }).id
      if (!sumsMatch) continue
      if (!oppositeSigns) continue
      if (sameAccount) continue
      mergedTx = {
        hold: (txA.hold ?? false) || (txB.hold ?? false),
        date: txA.date,
        comment: txA.comment ?? txB.comment ?? null,
        merchant: txA.merchant ?? txB.merchant ?? null,
        movements: [
          moveA,
          { ...moveB, sum: moveB.sum }
        ]
      }
      used.add(j)
      break
    }
    merged.push(mergedTx ?? txA)
  }
  return merged
}

export function mergeSinglesIntoSelfTransfers (transactions: Transaction[]): Transaction[] {
  const result = [...transactions]
  const singlesUsed = new Set<number>()

  for (let i = 0; i < result.length; i++) {
    const tx = result[i]
    if (tx.movements.length !== 2 || tx.hold === true) continue
    const [m1, m2] = tx.movements as [Movement, Movement]
    if (m1.sum == null || m2.sum == null) continue
    const key1 = accountKey(m1.account as { id?: string, syncIds?: string[] | null })
    const key2 = accountKey(m2.account as { id?: string, syncIds?: string[] | null })
    if (key1 === 'unknown' || key2 === 'unknown') continue
    if (key1 !== key2) continue // ищем только "самопереводы" внутри одного счета
    const date = tx.date

    for (let j = 0; j < result.length; j++) {
      if (i === j || singlesUsed.has(j)) continue
      const single = result[j]
      if (single.movements.length !== 1 || single.movements[0].sum == null || single.hold === true) continue
      const sm = single.movements[0]
      const singleKey = accountKey(sm.account as { id?: string, syncIds?: string[] | null })
      if (singleKey === 'unknown' || singleKey === key1) continue
      if (!isSameMinute(date, single.date)) continue
      const matchFirst = Math.abs(Math.abs(normalizeSum(sm.sum ?? 0)) - Math.abs(normalizeSum(m1.sum ?? 0))) < 0.01
      const matchSecond = Math.abs(Math.abs(normalizeSum(sm.sum ?? 0)) - Math.abs(normalizeSum(m2.sum ?? 0))) < 0.01
      if (!matchFirst && !matchSecond) continue

      const counterMovement = matchFirst ? m2 : m1
      const newMovements: [Movement, Movement] = [
        { ...sm, invoice: null, fee: sm.fee ?? 0 },
        {
          ...counterMovement,
          account: counterMovement.account,
          sum: -normalizeSum(sm.sum ?? 0),
          invoice: null
        }
      ]

      result[i] = { ...tx, movements: newMovements }
      singlesUsed.add(j)
      break
    }
  }

  return result.filter((_, idx) => !singlesUsed.has(idx))
}

export function dropPlaceholderTransfers (transactions: Transaction[]): Transaction[] {
  return transactions.filter(tx => {
    if (tx.movements.length !== 2) return true
    const [m1, m2] = tx.movements as [Movement, Movement]
    if (m1.sum == null || m2.sum == null) return true
    const key1 = accountKey(m1.account as { id?: string, syncIds?: string[] | null })
    const key2 = accountKey(m2.account as { id?: string, syncIds?: string[] | null })
    const oneUnknown = (key1 === 'unknown') !== (key2 === 'unknown')
    if (!oneUnknown) return true
    const sumsMatch = Math.abs(normalizeSum(m1.sum ?? 0) + normalizeSum(m2.sum ?? 0)) < 0.01
    const oppositeSigns = (m1.sum ?? 0) * (m2.sum ?? 0) < 0
    const knownMovement = key1 === 'unknown' ? m2 : m1
    const unknownMovement = key1 === 'unknown' ? m1 : m2
    const knownId = typeof (knownMovement.account as { id?: string })?.id === 'string'
      ? (knownMovement.account as { id: string }).id
      : ''
    const preserveDepositToCardTransfer =
      /^KZ[A-Z0-9]{15}(KZT|USD|EUR|RUB|CNY|TRY|AED)$/i.test(knownId) &&
      (unknownMovement.account as { type?: string })?.type === 'ccard'

    if (preserveDepositToCardTransfer && oppositeSigns && sumsMatch) {
      return true
    }
    if (oppositeSigns && sumsMatch) {
      return false
    }
    return true
  })
}

function isSameMinute (a: Date, b: Date): boolean {
  return Math.abs(a.getTime() - b.getTime()) < 60 * 1000
}

function accountKey (account: { id?: string, syncIds?: string[] | null }): string {
  if (typeof account.id === 'string' && account.id !== '') return normalizeAccountId(account.id)
  if (Array.isArray(account.syncIds) && account.syncIds.length > 0) return normalizeAccountId(account.syncIds[0])
  return 'unknown'
}

function normalizeAccountId (id: string): string {
  const trimmed = id.trim()
  const match = trimmed.match(/^([A-Z0-9]+)([A-Z]{3})$/)
  if (match?.[1] != null) {
    return match[1]
  }
  return trimmed
}

function normalizeSum (sum: number): number {
  return Number(sum.toFixed(2))
}
