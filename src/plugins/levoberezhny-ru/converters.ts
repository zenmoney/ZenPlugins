import get, { getOptArray, getOptBoolean, getOptNumber, getOptString } from '../../types/get'
import { Account, AccountType, DepositOrLoan, ExtendedTransaction } from '../../types/zenmoney'
import { getIntervalBetweenDates } from '../../common/momentDateUtils'
import { AccountPlan, BankProducts } from './models'

function loanRows (schedule: unknown): unknown[] {
  const rows = getOptArray(schedule, 'schedules')
  console.assert(rows != null, 'Missing loan schedule')
  return rows ?? []
}

function optionalIdentifier (value: unknown, path: string): string | null {
  const string = getOptString(value, path)
  if (string != null && string !== '') return string
  const number = getOptNumber(value, path)
  return number != null && Number.isSafeInteger(number) ? String(number) : null
}

function annuityTerms (loan: unknown, rows: unknown[]): Pick<DepositOrLoan, 'capitalization' | 'payoffInterval' | 'payoffStep'> | null {
  const bankAnnuity = getOptNumber(loan, 'annuity')
  const methodRows = rows.filter(row => getOptNumber(row, 'earlyRepaymentAmount') == null && getOptNumber(row, 'principalAmount') != null && (getOptNumber(row, 'principalAmount') ?? 0) > 0)
  const amountCounts = new Map<number, number>()
  for (const row of methodRows) {
    const amount = getOptNumber(row, 'amount')
    if (amount != null && Number.isFinite(amount)) amountCounts.set(amount, (amountCounts.get(amount) ?? 0) + 1)
  }
  const bankAmount = bankAnnuity != null && Number.isFinite(bankAnnuity) && bankAnnuity > 0 ? bankAnnuity : null
  const bankAmountCount = bankAmount == null ? 0 : (amountCounts.get(bankAmount) ?? 0)
  const repeatedAmount = bankAmountCount >= 3 ? bankAmount : Array.from(amountCounts).sort((left, right) => right[1] - left[1])[0]?.[0]
  const repeatedRows = repeatedAmount == null ? [] : methodRows.filter(row => getOptNumber(row, 'amount') === repeatedAmount)
  const portions = new Set(repeatedRows.map(row => getOptNumber(row, 'principalAmount')))
  const months = Array.from(new Set(repeatedRows.map(row => {
    const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(getOptString(row, 'dateS') ?? '')
    return match == null ? null : Number(match[3]) * 12 + Number(match[2]) - 1
  }).filter((month): month is number => month != null))).sort((left, right) => left - right)
  let monthlyRun = months.length === 0 ? 0 : 1
  let longestMonthlyRun = monthlyRun
  for (let i = 1; i < months.length; i++) {
    monthlyRun = months[i] === months[i - 1] + 1 ? monthlyRun + 1 : 1
    longestMonthlyRun = Math.max(longestMonthlyRun, monthlyRun)
  }
  return repeatedRows.length >= 3 && portions.size > 1 && longestMonthlyRun >= 3
    ? { capitalization: true, payoffInterval: 'month', payoffStep: 1 }
    : null
}

function completedLoanSchedule (schedule: unknown, principal: number, outstanding: number): unknown | null {
  const rows = getOptArray(schedule, 'schedules')
  if (rows == null) return null
  const actualRows = rows.filter(row => getOptBoolean(row, 'actual') === true)
  let previous = principal
  const rowIds = new Set<string>()
  const normalized = []
  for (const row of actualRows) {
    if (getOptBoolean(row, 'overdue') !== false) return null
    const dateValue = getOptNumber(row, 'date')
    const rowPrincipal = getOptNumber(row, 'principalAmount')
    const interest = getOptNumber(row, 'interestAmount')
    const charges = getOptNumber(row, 'chargesAmount')
    const early = getOptNumber(row, 'earlyRepaymentAmount')
    const total = getOptNumber(row, 'amount')
    const finalBalance = getOptNumber(row, 'finalBalance')
    if (dateValue == null || !Number.isFinite(dateValue) || rowPrincipal == null || rowPrincipal < 0 || !Number.isFinite(rowPrincipal) ||
      interest == null || interest < 0 || !Number.isFinite(interest) || charges == null || charges < 0 || !Number.isFinite(charges) ||
      rowPrincipal + interest + charges <= 0 || total == null || !Number.isFinite(total) || finalBalance == null || !Number.isFinite(finalBalance) ||
      (early != null && (!Number.isFinite(early) || early <= 0 || early > rowPrincipal)) || Math.abs(rowPrincipal + interest + charges - total) >= 0.005 ||
      Math.abs(previous - rowPrincipal - finalBalance) >= 0.005) return null
    previous = finalBalance
    const dateMatch = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(getOptString(row, 'dateS') ?? '')
    if (dateMatch == null) return null
    const day = `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`
    if (new Date(dateValue + 7 * 3600000).toISOString().slice(0, 10) !== day || rowIds.has(day)) return null
    rowIds.add(day)
    normalized.push(row)
  }
  if (Math.abs(previous - outstanding) >= 0.005) return null
  return { schedules: normalized }
}

function loanPlan (source: { loan: unknown, schedule: unknown }): AccountPlan | null {
  const { loan, schedule } = source
  const id = optionalIdentifier(loan, 'id')
  const rows = getOptArray(schedule, 'schedules')
  const principal = getOptNumber(loan, 'amount')
  const opening = getOptNumber(loan, 'openDate')
  const maturity = getOptNumber(loan, 'maturityDate')
  const outstanding = getOptNumber(loan, 'outstandingDebt.principalAmount')
  const rate = getOptNumber(loan, 'interestRate')
  const currency = getOptString(loan, 'currency.code')
  const contract = getOptString(loan, 'displayNumber')
  const title = getOptString(loan, 'productName') ?? contract
  const closed = (getOptString(loan, 'closeDateS') ?? '') !== ''
  const overduePrincipal = getOptNumber(loan, 'outstandingDebt.overduePrincipalAmount')
  const overdueInterest = getOptNumber(loan, 'outstandingDebt.overdueInterestAmount')
  const penalty = getOptNumber(loan, 'outstandingDebt.penaltyAmount')
  if (id == null || principal == null || principal <= 0 || !Number.isFinite(principal) ||
    opening == null || maturity == null || !Number.isFinite(opening) || !Number.isFinite(maturity) || maturity <= opening ||
    outstanding == null || !Number.isFinite(outstanding) || outstanding < 0 || (closed && outstanding !== 0) ||
    (overduePrincipal != null && overduePrincipal !== 0) || (overdueInterest != null && overdueInterest !== 0) || (penalty != null && penalty !== 0) ||
    (rate != null && (!Number.isFinite(rate) || rate < 0)) || currency == null || currency === '' || title == null || title === '') return null
  if (!closed && getOptBoolean(loan, 'archive') !== false) return null
  const repaymentTerms = annuityTerms(loan, rows ?? [])
  if (repaymentTerms == null) return null
  let term: ReturnType<typeof getIntervalBetweenDates>
  try {
    term = getIntervalBetweenDates(new Date(opening), new Date(maturity))
  } catch (_) {
    return null
  }
  if (!Number.isInteger(term.count) || term.count <= 0) return null
  const account: DepositOrLoan = {
    id: `LN_${id}`,
    type: AccountType.loan,
    title,
    instrument: currency,
    syncIds: [contract == null || contract === '' ? id : contract.replace(/\s/g, '')],
    balance: outstanding === 0 ? 0 : -outstanding,
    archived: closed,
    startDate: new Date(opening),
    startBalance: principal,
    percent: rate ?? null,
    ...repaymentTerms,
    endDateOffsetInterval: term.interval,
    endDateOffset: term.count
  }
  const loanSchedule = completedLoanSchedule(schedule, principal, outstanding)
  return { account, fetchParams: { accountId: id, historyAvailable: false }, ...(loanSchedule == null ? {} : { loanSchedule }) }
}

function text (value: unknown, path: string): string {
  const result = getOptString(value, path)
  console.assert(result != null && result.trim() !== '', 'Missing bank text field', { path })
  return result ?? ''
}

function identifier (value: unknown, path: string): string {
  const id = get(value, path)
  console.assert(typeof id === 'string' || (typeof id === 'number' && Number.isSafeInteger(id)), 'Invalid bank identifier', { path })
  return String(id)
}

function depositTerms (deposit: unknown, contract: unknown, accountNumber: string): Omit<DepositOrLoan, 'id' | 'title' | 'instrument' | 'syncIds' | 'balance' | 'archived'> | null {
  if (getOptString(deposit, 'term.typeCode') !== 'time') return null
  const period = getOptString(deposit, 'term.capitalizationPeriod')
  const product = getOptString(deposit, 'productName')
  let payoffInterval: 'month' | null = 'month'
  let payoffStep: number
  if (period === 'В последний день месяца') {
    // Accepted approximation: month-end anchoring and the first short period are lost.
    payoffStep = 1
  } else if (product === 'Снежинка' && period === 'В конце договора') {
    payoffInterval = null
    payoffStep = 0
  } else if (product === 'Копилка' && period === 'Каждые 90 дн.') {
    // Accepted approximation of 90 days as three calendar months, not a term conversion.
    payoffStep = 3
  } else {
    // Kapital has stepped rates and changing periods; keep its savings representation.
    return null
  }
  const opening = getOptNumber(deposit, 'openDate')
  const days = getOptNumber(deposit, 'term.contractPeriod')
  const principal = getOptNumber(contract, 'amount')
  const rate = getOptNumber(contract, 'interestRate')
  const interestAccount = getOptString(contract, 'interestAccountNumber')?.replace(/\s/g, '')
  // Contract terms only enrich the account representation. If they are
  // incomplete or invalid, preserve financial synchronization as savings
  // instead of inventing deposit metadata or rejecting balances and history.
  if (opening == null || !Number.isFinite(opening) ||
    days == null || !Number.isInteger(days) || days <= 0 ||
    principal == null || !Number.isFinite(principal) || principal <= 0 ||
    (rate != null && (!Number.isFinite(rate) || rate < 0)) ||
    interestAccount == null || interestAccount === '') return null
  return {
    type: AccountType.deposit,
    startDate: new Date(opening),
    startBalance: principal,
    // This is the bank's quoted rate, not a calculated yield or an assumed bonus.
    percent: rate ?? null,
    capitalization: interestAccount === accountNumber,
    endDateOffsetInterval: 'day',
    endDateOffset: days,
    // Actual interest transactions come only from bank history.
    payoffInterval,
    payoffStep
  }
}

export function convertAccounts (source: unknown[] | BankProducts, syncedDepositIds: string[] = []): AccountPlan[] {
  const items = Array.isArray(source) ? source : source.accounts
  const deposits = Array.isArray(source) ? [] : source.deposits
  const loans = Array.isArray(source) ? [] : source.loans ?? []
  const depositPlans: AccountPlan[] = []
  const depositIds = new Set<string>()
  for (const deposit of deposits) {
    const contracts = getOptArray(deposit, 'contractAccounts')
    console.assert(contracts != null && contracts.length > 0, 'Missing deposit accounts')
    for (const contract of contracts ?? []) {
      const id = identifier(contract, 'account.id')
      console.assert(!depositIds.has(id), 'Duplicate deposit account')
      depositIds.add(id)
      const number = text(contract, 'account.number').replace(/\s/g, '')
      const currency = text(contract, 'account.currency.code')
      const linked = items.filter(item => identifier(item, 'id') === id)
      console.assert(linked.length <= 1, 'Duplicate linked deposit account')
      if (linked.length === 1) {
        console.assert(text(linked[0], 'number').replace(/\s/g, '') === number && text(linked[0], 'currency.code') === currency, 'Conflicting deposit account identity')
      }
      const archived = (getOptString(deposit, 'closeDateS') ?? '') !== '' || getOptBoolean(deposit, 'archive') === true
      // Never introduce an already closed deposit, even when history is available.
      // Keep known IDs so a deposit first seen open can finish its lifecycle.
      if (archived && !syncedDepositIds.includes(id)) continue
      const current = getOptNumber(contract, 'currentAmount')
      const balance = current ?? getOptNumber(linked[0], 'availableWhenPay') ?? null
      console.assert(balance == null || Number.isFinite(balance), 'Invalid deposit balance')
      // The observed old closed contracts are absent from accounts.accounts and
      // explicitly have no history in the web client. Known ones still return
      // their metadata. Never query their AC filter:
      // the server returns unrelated accounts instead of a missing-account error.
      const historyAvailable = !(archived && linked.length === 0 && getOptBoolean(contract, 'actions.canDoStatement') === false)
      const terms = depositTerms(deposit, contract, number)
      const productName = getOptString(deposit, 'productName')?.trim()
      const accountName = getOptString(contract, 'account.name')?.trim()
      const title = productName != null && productName !== ''
        ? productName
        : accountName != null && accountName !== '' ? accountName : number
      depositPlans.push({
        account: { id, ...(terms ?? { type: AccountType.checking, savings: true }), title, instrument: currency, syncIds: [number], balance, archived },
        fetchParams: { accountId: id, historyAvailable }
      })
    }
  }
  const seen = new Set<string>()
  const regularPlans: AccountPlan[] = items.flatMap(item => {
    const id = identifier(item, 'id')
    console.assert(!seen.has(id), 'Duplicate bank account')
    seen.add(id)
    if (depositIds.has(id)) return []
    const limits = getOptArray(item, 'limits')
    console.assert(limits != null, 'Missing account card relationships')
    const bankCards = (limits ?? [])
      .flatMap(limit => getOptArray(limit, 'cards') ?? [])
    const cards = bankCards.filter(card => text(card, 'status') !== 'CLOSE')
    const archived = (getOptString(item, 'closeDateS') ?? '') !== '' || getOptBoolean(item, 'archive') === true
    // Open accounts from accounts.accounts also represent current accounts without cards.
    // Keep closed noncard products out until their contracts can be classified.
    const currentWithoutCards = bankCards.length === 0 && !archived
    if (cards.length === 0 && !currentWithoutCards) return []
    const balance = getOptNumber(item, 'availableWhenPay')
    console.assert(balance != null && Number.isFinite(balance), 'Missing or invalid availableWhenPay')
    const syncIds = Array.from(new Set([
      text(item, 'number'),
      ...cards.map(card => text(card, 'num'))
    ].map(value => value.replace(/\s/g, '')))).sort()
    return [{
      account: {
        id,
        type: currentWithoutCards ? AccountType.checking : AccountType.ccard,
        title: text(item, 'name'),
        instrument: text(item, 'currency.code'),
        syncIds,
        // availableWhenPay already includes holds for the supported debit scope.
        balance,
        archived
      },
      fetchParams: { accountId: id }
    }]
  })
  const convertedLoans = loans.map(loan => loanPlan(loan))
  const loanPlans = convertedLoans.filter((plan): plan is AccountPlan => plan != null)
  if (loanPlans.length < loans.length) console.info('Levoberezhny loan products outside verified data contract', { count: loans.length - loanPlans.length })
  const loansWithoutHistory = loanPlans.filter(plan => plan.loanSchedule == null).length
  if (loansWithoutHistory > 0) console.info('Levoberezhny loan histories outside verified data contract', { count: loansWithoutHistory })
  const accountIds = [...regularPlans, ...depositPlans, ...loanPlans].map(plan => plan.account.id)
  console.assert(new Set(accountIds).size === accountIds.length, 'Duplicate account identity')
  return [...regularPlans, ...depositPlans, ...loanPlans]
}

export function convertLoanTransactions (schedule: unknown, account: Account, fromDate: Date, toDate?: Date): ExtendedTransaction[] {
  console.assert(account.type === AccountType.loan, 'Expected loan account')
  const rows = loanRows(schedule)
  const result: ExtendedTransaction[] = []
  const ids = new Set<string>()
  let previous = account.type === AccountType.loan ? account.startBalance : NaN
  let futureSeen = false
  if (account.type === AccountType.loan && account.startDate >= fromDate && (toDate == null || account.startDate <= toDate)) {
    result.push({
      date: account.startDate,
      hold: false,
      merchant: null,
      comment: 'Выдача кредита',
      movements: [{ id: `${account.id}:opening:principal`, account: { id: account.id }, sum: -account.startBalance, fee: 0, invoice: null }]
    })
  }
  for (const row of rows) {
    const actual = getOptBoolean(row, 'actual')
    console.assert(actual != null, 'Unsupported loan schedule state')
    if (actual === false) {
      futureSeen = true
      continue
    }
    console.assert(!futureSeen && getOptBoolean(row, 'overdue') === false, 'Unsupported completed loan schedule state')
    const dateValue = getOptNumber(row, 'date')
    const principal = getOptNumber(row, 'principalAmount')
    const interest = getOptNumber(row, 'interestAmount')
    const charges = getOptNumber(row, 'chargesAmount')
    const early = getOptNumber(row, 'earlyRepaymentAmount')
    const total = getOptNumber(row, 'amount')
    const finalBalance = getOptNumber(row, 'finalBalance')
    console.assert(dateValue != null && Number.isFinite(dateValue), 'Invalid loan payment date')
    console.assert(principal != null && principal >= 0 && Number.isFinite(principal) && interest != null && interest >= 0 && Number.isFinite(interest) && charges != null && charges >= 0 && Number.isFinite(charges) && (principal > 0 || interest > 0 || charges > 0) && total != null && finalBalance != null, 'Unsupported loan payment amounts')
    console.assert((early == null || (early > 0 && principal != null && early <= principal)) && Math.abs((principal ?? NaN) + (interest ?? NaN) + (charges ?? NaN) - (total ?? NaN)) < 0.005 && Math.abs(previous - (principal ?? NaN) - (finalBalance ?? NaN)) < 0.005, 'Loan schedule does not reconcile')
    previous = finalBalance ?? NaN
    const dateText = text(row, 'dateS')
    const dateMatch = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(dateText)
    console.assert(dateMatch != null, 'Invalid loan payment date label')
    const day = `${dateMatch?.[3] ?? ''}-${dateMatch?.[2] ?? ''}-${dateMatch?.[1] ?? ''}`
    const rawDay = new Date((dateValue ?? NaN) + 7 * 3600000).toISOString().slice(0, 10)
    console.assert(rawDay === day, 'Loan payment dates disagree')
    const date = new Date(`${day}T00:00:00+03:00`)
    const rowId = [account.id, day].join(':')
    console.assert(!ids.has(rowId), 'Duplicate completed loan payment')
    ids.add(rowId)
    if (date < fromDate || (toDate != null && date > toDate)) continue
    const movement = (suffix: string, sum: number, key?: string): ExtendedTransaction => ({
      ...(key == null ? {} : { groupKeys: [key] }),
      date,
      hold: false,
      merchant: null,
      comment: suffix === 'principal' ? 'Погашение основного долга' : suffix.startsWith('interest') ? 'Проценты по кредиту' : 'Комиссия по кредиту',
      movements: [{ id: `${rowId}:${suffix}`, account: { id: account.id }, sum, fee: 0, invoice: null }]
    })
    if ((principal ?? 0) > 0) result.push(movement('principal', principal ?? NaN, JSON.stringify(['loan', account.id, 'principal', principal, day])))
    if ((interest ?? 0) > 0) {
      result.push(movement('interest-payment', interest ?? NaN, JSON.stringify(['loan', account.id, 'interest', interest, day])))
      result.push(movement('interest-expense', -(interest ?? NaN)))
    }
    if ((charges ?? 0) > 0) {
      result.push(movement('charges-payment', charges ?? NaN))
      result.push(movement('charges-expense', -(charges ?? NaN)))
    }
  }
  console.assert(account.type === AccountType.loan && account.balance != null && Math.abs(previous + account.balance) < 0.005, 'Loan principal does not reconcile')
  return result
}

function loanTransferKey (item: unknown, accounts: Account[], amount: number, date: Date): string | undefined {
  if (amount >= 0) return undefined
  const details = getOptString(item, 'details') ?? ''
  const principal = /Погашение кредита по договору N ([^ ]+) от /.exec(details)
  const interest = /Погашение процентов за кредит по договору номер ([^ ]+) от /.exec(details)
  if ((principal != null) === (interest != null)) return undefined
  const contract = principal?.[1] ?? interest?.[1]
  const matches = accounts.filter(account => account.type === AccountType.loan && account.syncIds.includes(contract ?? ''))
  if (matches.length !== 1) return undefined
  const day = new Date(date.getTime() + 3 * 3600000).toISOString().slice(0, 10)
  return JSON.stringify(['loan', matches[0].id, principal == null ? 'interest' : 'principal', Math.abs(amount), day])
}

export function operationDate (operation: unknown): Date {
  const time = getOptString(operation, 'operDateTime')
  const dated = time == null ? null : /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})(?::(\d{2}))?(?: мск)?$/.exec(time)
  const day = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text(operation, 'operDate'))
  const dateOnly = time == null ? null : /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(time)
  // Tagged times are Moscow time. For untagged card times, comparison of 16
  // source/PDF pairs established the same UTC+03 instant (PDF uses UTC+07).
  // Never use the device zone or replace the supplied time with midnight.
  console.assert(time == null || dated != null || dateOnly != null, 'Unsupported operation time format')
  console.assert(day != null, 'Unsupported operation date format')
  const parts = dated ?? dateOnly ?? day
  const date = new Date(`${parts?.[3] ?? ''}-${parts?.[2] ?? ''}-${parts?.[1] ?? ''}T${dated?.[4] ?? '00'}:${dated?.[5] ?? '00'}:${dated?.[6] ?? '00'}+03:00`)
  console.assert(Number.isFinite(date.getTime()), 'Invalid operation date')
  return date
}

function ownTransferKey (item: unknown, account: Account, accounts: Account[], amount: number, date: Date): string | undefined {
  const category = getOptString(item, 'categoryCode')
  const isOutgoing = amount < 0 && category === 'BETWEEN.MY.ACC' && getOptString(item, 'orderFormType') === 'TRANSFER_OWN_INSIDE_BANK'
  const isIncoming = amount > 0 && category === 'OTHER.INCOME'
  if (!isOutgoing && !isIncoming) return undefined
  const payerNumber = getOptString(item, 'payerAccount')?.replace(/\s/g, '')
  const payeeNumber = getOptString(item, 'payeeAccountNumber')?.replace(/\s/g, '')
  if (payerNumber == null || payeeNumber == null) return undefined
  const payers = accounts.filter(item => item.syncIds.includes(payerNumber))
  const payees = accounts.filter(item => item.syncIds.includes(payeeNumber))
  if (payers.length !== 1 || payees.length !== 1) return undefined
  const payer = payers[0]
  const payee = payees[0]
  if (payer.id === payee.id || payer.instrument !== account.instrument || payee.instrument !== account.instrument) return undefined
  if (account.id !== (isOutgoing ? payer.id : payee.id)) return undefined
  // No shared bank transfer ID was observed. This is a constrained fallback:
  // exact full account pair, currency, amount and normalized bank timestamp.
  return JSON.stringify(['own', payer.id, payee.id, account.instrument, Math.abs(amount), date.toISOString()])
}

function depositTransferKey (item: unknown, accounts: Account[], history: unknown[]): string | undefined {
  const amount = getOptNumber(item, 'amount')
  if (amount == null || amount === 0) return undefined
  const account = accounts.find(account => account.id === String(get(item, 'accountId')))
  if (account == null) return undefined
  const number = (record: unknown, path: string): string | undefined => getOptString(record, path)?.replace(/\s/g, '')
  const outgoing = (record: unknown): boolean => {
    const form = getOptString(record, 'orderFormType')
    return getOptString(record, 'categoryCode') === 'BETWEEN.MY.ACC' && (form == null || form === 'DEPOSIT_WITHDRAWAL' || form === 'TRANSFER_OWN_INSIDE_BANK')
  }
  if (amount < 0 ? !outgoing(item) : getOptString(item, 'categoryCode') !== 'OTHER.INCOME') return undefined
  const matches: string[] = []
  for (const other of history) {
    if (getOptNumber(other, 'amount') !== -amount) continue
    const debit = amount < 0 ? item : other
    const credit = amount > 0 ? item : other
    if (!outgoing(debit) || getOptString(credit, 'categoryCode') !== 'OTHER.INCOME') continue
    const payer = accounts.find(account => account.id === String(get(debit, 'accountId')))
    const payee = accounts.find(account => account.id === String(get(credit, 'accountId')))
    const depositAccount = (account: Account): boolean => account.type === AccountType.deposit || ('savings' in account && account.savings === true)
    if (payer == null || payee == null || payer.id === payee.id || (!depositAccount(payer) && !depositAccount(payee))) continue
    if (payer.instrument !== payee.instrument || getOptString(debit, 'currency.code') !== payer.instrument || getOptString(credit, 'currency.code') !== payee.instrument) continue
    const payerNumber = number(credit, 'payerAccount')
    const payeeNumber = number(credit, 'payeeAccountNumber')
    if (payerNumber == null || payeeNumber == null || !payer.syncIds.includes(payerNumber) || !payee.syncIds.includes(payeeNumber)) continue
    if (number(debit, 'payerAccount') !== payerNumber) continue
    const debitPayee = number(debit, 'payeeAccountNumber')
    if (debitPayee != null && debitPayee !== payeeNumber) continue
    const debitDate = operationDate(debit)
    const creditDate = operationDate(credit)
    const precise = [debit, credit].every(record => (getOptString(record, 'operDateTime') ?? '').includes(':'))
    const bankDate = (date: Date): string => new Date(date.getTime() + 3 * 3600000).toISOString().slice(0, 10)
    if (precise ? debitDate.getTime() !== creditDate.getTime() : bankDate(debitDate) !== bankDate(creditDate)) continue
    // Both movements are real. The bank supplies the full pair on the credit;
    // use a day fallback only when one source record has no time precision.
    matches.push(JSON.stringify(['deposit-own', payer.id, payee.id, payer.instrument, Math.abs(amount), precise ? debitDate.toISOString() : bankDate(debitDate)]))
  }
  const keys = Array.from(new Set(matches))
  return keys.length === 1 ? keys[0] : undefined
}

const declinedOrderFormTypes = new Set(['TRANSFER_OTHER_OTHER_BANK_PHONE', 'FPS_TRANSFER_ORG'])

export function convertTransactions (items: unknown[], account: Account, fromDate: Date, toDate?: Date, accounts: Account[] = [account], history: unknown[] = items): ExtendedTransaction[] {
  return items.filter(item => {
    console.assert(identifier(item, 'accountId') === account.id, 'History belongs to a different account')
    // Observed bank-declined transfers without a posted movement:
    // - phone transfer (daily limit)
    // - SBP organization transfer (e.g. account-type posting restriction)
    // Other failed/unknown states remain reportable, not successful omissions.
    return !(
      getOptString(item, 'state.code') === 'failed' &&
      getOptString(item, 'state.name') === 'Отклонён' &&
      declinedOrderFormTypes.has(getOptString(item, 'orderFormType') ?? '') &&
      getOptBoolean(item, 'hold') === false
    )
  }).map((item): ExtendedTransaction => {
    console.assert(text(item, 'currency.code') === account.instrument, 'Unsupported operation currency')
    const state = getOptString(item, 'state.code')
    console.assert(state == null || state === 'successes', 'Unsupported operation state', { state })
    const sum = getOptNumber(item, 'amount')
    console.assert(sum != null && Number.isFinite(sum), 'Invalid operation amount')
    const amount = sum ?? 0
    let title = getOptString(item, amount < 0 ? 'payeeName' : 'payerName')?.trim()
    let details = getOptString(item, 'details')?.replace(/\s+/g, ' ').trim() ?? ''
    const purpose = getOptString(item, 'purpose')?.replace(/\s+/g, ' ').trim() ?? ''
    const bank = getOptString(item, 'payerBankName')
    if (getOptString(item, 'categoryCode') === 'OTHERS' && bank != null && details.startsWith(bank + '//')) {
      title = bank
      details = details.slice(bank.length + 2)
    }
    const words = title?.split(' ') ?? []
    const abbreviated = words.length === 3 ? `${words[0]} ${words[1]} ${words[2][0]}` : ''
    if (details === title || (abbreviated !== '' && details === abbreviated)) details = ''
    const merchantDescription = getOptString(item, 'merchantDescription')
    const cardParts = (merchantDescription ?? '').split('\\')
    const mcc = /^MCC (\d{4})$/.exec(getOptString(item, 'mccCodeAndCategory') ?? '')
    let merchant: ExtendedTransaction['merchant'] = title == null || title === '' ? null : { title, country: null, city: null, mcc: null, location: null }
    if (merchantDescription != null && merchantDescription.trim() !== '') {
      merchant = cardParts.length === 3 && /^[A-Z]{2}$/.test(cardParts[2])
        ? { title: cardParts[0].trim(), city: cardParts[1].trim(), country: cardParts[2], mcc: mcc == null ? null : Number(mcc[1]), location: null }
        : { fullTitle: merchantDescription, mcc: mcc == null ? null : Number(mcc[1]), location: null }
      if (details.toLowerCase() === merchantDescription.toLowerCase()) details = ''
    }
    const comment = Array.from(new Set([details, purpose].filter(value => value !== ''))).join('\n')
    const date = operationDate(item)
    const key = depositTransferKey(item, accounts, history) ?? loanTransferKey(item, accounts, amount, date) ?? ownTransferKey(item, account, accounts, amount, date)
    return {
      ...(key == null ? {} : { groupKeys: [key] }),
      date,
      hold: getOptBoolean(item, 'hold') ?? null,
      movements: [{
        id: identifier(item, 'id'),
        account: { id: account.id },
        sum: amount,
        fee: 0,
        invoice: null
      }],
      merchant,
      comment: comment === '' ? null : comment
    }
  }).filter(transaction => transaction.date >= fromDate && (toDate == null || transaction.date <= toDate))
}
