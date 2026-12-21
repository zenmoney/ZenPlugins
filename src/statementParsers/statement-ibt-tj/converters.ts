import { AccountOrCard, AccountType, Amount, Merchant, Movement, Transaction } from '../../types/zenmoney'
import { ParsedStatement, StatementRow } from './models'

// Description layouts observed in IBT24 payment account statements (whitespace collapsed by the parser).
// The PDF shows "№", but its text layer spells the sign as Latin "No".

// Card network operations: "<prefix><city>, <DD.MM.YY> <HH:MM:SS> <authorization code><tail>";
// their place cell is "<merchant>, <city>,"
const CARD_NETWORK_LAYOUTS = [
  { prefix: 'Оплата Purchase (POS - o) ', kind: 'purchase', comment: null },
  { prefix: 'Возврат Refund ', kind: 'refund', comment: null },
  { prefix: 'Снятие наличных в чужом устройстве Cash withdrawal Manual cash not on us ', kind: 'cashWithdrawal', comment: null },
  { prefix: 'Комиссия за снятие наличных в чужом АТМ Cash withdrawal on ATM not on us fee ', kind: 'cashWithdrawalFee', comment: 'Комиссия за снятие наличных в чужом АТМ' },
  { prefix: 'Перевод средств через чужое устройство Money transfer not on us ', kind: 'cardTransferIn', comment: 'Перевод средств через чужое устройство' }
] as const
const CARD_NETWORK_BODY = /^(.+?), (\d{2}\.\d{2}\.\d{2}) (\d{2}:\d{2}:\d{2}) (\d{6})(.*)$/
const AUTHORIZATION_TAIL = /^ Код авторизации:(\d{6})(?: TransactionId: \d+)?$/
const TRANSACTION_ID_TAIL = /^ TransactionId ?: ?(\d+)$/
// Incoming transfers through the OSON service, two layouts
const TRANSFER_WITH_OPERATION_ID = /^(Перевод через \S+)\. ID операции: (\S+)\. Отправитель:(.*)$/
const TRANSFER_WITH_NUMBER = /^(Перевод \S+)\. (?:No|№)(\S+) oson_id=\d+$/
// The sender cell is clipped in the PDF: either nothing follows "Отправитель:",
// or the abbreviated sender name followed by a clipped "Получатель:"
const CLIPPED_SENDER = /^ (.+?)\. Получатель:$/
// Incoming transfer from a Russian bank app, observed: 'Пополнение счета через приложение
// банка "Т-Банк". Получатель: <phone>. ID <operation ID>' and 'Пополнение счета через приложение
// Сбербанк - онлайн. Получатель: <phone>. <DD.MM.YY HH:MM:SS>'. The cell is clipped after four
// lines, so the recipient and what follows may be cut anywhere, even entirely.
const BANK_APP_TOP_UP = /^(Пополнение счета через приложение [^.]+)\. Получатель:(.*)$/
const CLIPPED_TOP_UP_TAIL = /^(?: \d+(?:\.(?: ID(?: [\da-f-]*)?| \d{2}\.\d{2}\.\d{2}(?: [\d:]*)?)?)?)?$/
// Transfers between the user's own current account and the card, made in the bank app:
// "<operation>. <source> -- <destination>. Операция №<number> <code or TransactionId>"
const OWN_ACCOUNT_TRANSFER = /^(Со счета на свою карту|С карты на свой счет|Перевод между своими счетами)\. (.+?) -- (.+?)\. Операция (?:No|№)(\d+)(?: Код авторизации:(\d{6})| TransactionId :\d+)?$/
const OWN_CURRENT_ACCOUNT = /^Текущий счет \*(\d{6})$/
const OWN_CARD = /^\S+ \*\d{4}$/
// Bank app payments from the card. The payer is the user (name and masked phone are not kept);
// the operation number may be clipped.
const USER_TRANSFER_OUT = /^(Перевод между пользователями)\. Отправитель .+?, \S+, \S+ \*\d{4}\. Получатель \S+ \*(\d{4})\.(?: Операция(?: (?:No|№)\d*)?)?$/
const QR_PAYMENT = /^Оплата по QR коду коммерсанта\. Плательщик .+?, \S+, \S+ \*\d{4}\. Магазин (.+?)\.(?: Операция(?: (?:No|№)\d*)?)?$/
// Observed: "Оплата за alif mobi, (93)114-70-00. Операция №… TransactionId :…"; the payee account is not kept
const SERVICE_PAYMENT = /^Оплата за ([^,]+), [^.]+\. Операция (?:No|№)(\d+)(?: TransactionId :\d+)?$/
// A copy of a national-currency card operation with its conversion to the account currency.
// The statement totals do not include it (observed on a USD account: 14 rows, 477,82 USD).
const EXCHANGE_RECORD = /^Реализованная курсовая разница на сумму (\d+\.\d{4})([A-Z]{3})\. Исходный документ /
const CARD_FEE = /^Комиссия за ежемесячное обслуживание карты (\d{4}\*{3}\d{4})\. Период с \d{2}\.\d{2}\.\d{2} по \d{2}\.\d{2}\.\d{2}$/
// Card-not-present acquirers put the merchant phone number in the city field
const PHONE_NUMBER = /^[\d ]+$/

type CardNetworkKind = typeof CARD_NETWORK_LAYOUTS[number]['kind']

type RowOperation =
  | { kind: CardNetworkKind, id: string, city: string, comment: string | null }
  | { kind: 'incomingTransfer', id: string, comment: string, sender: string | null }
  | { kind: 'ownAccountTransfer', id: string, comment: string, accountSuffix: string, incoming: boolean }
  | { kind: 'userTransferOut', id: string, comment: string, cardSuffix: string }
  | { kind: 'payment', merchant: string, id: string }
  | { kind: 'cardFee', cardMask: string, id: string }
  | { kind: 'exchangeRecord' }

interface ConvertedRow {
  transaction: Transaction
  // Signed account-currency amount in cents, for reconciliation with the statement totals
  accountCents: number
  cardMask: string | null
}

export function convertAccounts (statements: ParsedStatement[]): AccountOrCard[] {
  const byAccount = groupByAccount(statements)
  return [...byAccount.entries()].map(([accountNumber, accountStatements]) => {
    const instrument = statementInstrument(accountStatements[0])
    const cardMasks = new Set<string>()
    const snapshots = accountStatements.map(statement => {
      assert(statementInstrument(statement) === instrument, 'IBT statements of one account have different currencies', { accountNumber })
      const rows = convertStatementRows(statement, accountNumber, instrument)
      for (const { cardMask } of rows) {
        if (cardMask != null) {
          cardMasks.add(cardMask)
        }
      }
      return {
        periodEnd: parseDate(statement.periodEnd).getTime(),
        closingCents: reconcileClosingBalance(statement, rows.map(row => row.accountCents))
      }
    })

    const latestPeriodEnd = Math.max(...snapshots.map(snapshot => snapshot.periodEnd))
    const latestClosings = new Set(snapshots.filter(snapshot => snapshot.periodEnd === latestPeriodEnd).map(snapshot => snapshot.closingCents))
    assert(latestClosings.size === 1, 'IBT statements with the same period end have different closing balances', { accountNumber })

    return {
      id: accountNumber,
      type: AccountType.ccard,
      title: `IBT ${instrument}`,
      instrument,
      syncIds: [accountNumber, ...[...cardMasks].sort()],
      balance: [...latestClosings][0] / 100
    }
  })
}

export function convertTransactions (statements: ParsedStatement[], accounts: AccountOrCard[]): Transaction[] {
  const transactionsById = new Map<string, Transaction>()
  for (const statement of statements) {
    const account = accounts.find(account => account.id === statement.accountNumber)
    assert(account != null, 'IBT statement account was not converted', { accountNumber: statement.accountNumber })

    const statementIds = new Set<string>()
    for (const { transaction } of convertStatementRows(statement, account.id, account.instrument)) {
      assertOwnAccountIsNotImported(transaction, accounts)
      const id = transaction.movements[0].id
      assert(id != null, 'IBT statement operation has no identifier')
      const key = `${account.id}/${id}`
      assert(!statementIds.has(key), 'IBT statement operation identifier is not unique', { id })
      statementIds.add(key)

      // Overlapping statements repeat the same operation
      const existing = transactionsById.get(key)
      if (existing == null) {
        transactionsById.set(key, transaction)
      } else {
        assert(JSON.stringify(existing) === JSON.stringify(transaction), 'IBT statements disagree about one operation', { id })
      }
    }
  }
  return [...transactionsById.values()].sort((a, b) => {
    const byDate = a.date.getTime() - b.date.getTime()
    return byDate !== 0 ? byDate : String(a.movements[0].id).localeCompare(String(b.movements[0].id))
  })
}

// The own current account is referenced as external while its statement is not imported.
// Imported together, the transfer would be internal and need the debit record of the other
// statement (TRANSFER-001/002), which is not supported yet.
function assertOwnAccountIsNotImported (transaction: Transaction, accounts: AccountOrCard[]): void {
  for (const { account } of transaction.movements) {
    if ('type' in account && account.type === AccountType.checking) {
      const suffixes = account.syncIds ?? []
      assert(
        !accounts.some(imported => suffixes.some(suffix => imported.id.endsWith(suffix))),
        'IBT transfer between two imported accounts is not supported',
        { syncIds: suffixes }
      )
    }
  }
}

function convertStatementRows (statement: ParsedStatement, accountId: string, instrument: string): ConvertedRow[] {
  const classified = statement.rows.map(row => ({ row, operation: classifyRow(row) }))
  const converted: ConvertedRow[] = []
  for (const { row, operation } of classified) {
    if (operation.kind === 'exchangeRecord') {
      // Skipped only when the operation it copies is present: the totals confirm the rest
      const sameAmounts = JSON.stringify(row.amounts)
      assert(
        classified.some(other => other.operation.kind !== 'exchangeRecord' && other.row.authCode === row.authCode &&
          other.row.operationDate === row.operationDate && other.row.operationTime === row.operationTime &&
          JSON.stringify(other.row.amounts) === sameAmounts),
        'IBT exchange record has no matching operation',
        { operationDate: row.operationDate, operationTime: row.operationTime }
      )
    } else {
      converted.push(convertRow(row, operation, accountId, instrument))
    }
  }
  return converted
}

function convertRow (row: StatementRow, operation: Exclude<RowOperation, { kind: 'exchangeRecord' }>, accountId: string, instrument: string): ConvertedRow {
  const { sum, invoice } = selectAmounts(row, operation, instrument)
  const date = parseDateTime(row.operationDate, row.operationTime)
  const localMovement: Movement = { id: operation.id, account: { id: accountId }, invoice, sum, fee: 0 }
  const transaction = (movements: Transaction['movements'], merchant: Merchant | null, comment: string | null): Transaction =>
    ({ hold: false, date, movements, merchant, comment })
  // External side of a transfer, in the operation currency when it is known (TRANSFER-001)
  const externalMovement = (account: Movement['account']): Movement =>
    ({ id: null, account, invoice: null, sum: -(invoice ?? { sum }).sum, fee: 0 })
  const operationInstrument = invoice?.instrument ?? instrument

  let result: Transaction
  switch (operation.kind) {
    case 'purchase':
    case 'refund':
      assert(operation.kind === 'purchase' ? sum < 0 : sum > 0, 'Unexpected IBT card operation sign', { operation: operation.kind, sum })
      result = transaction([localMovement], convertCardMerchant(row, operation.city), null)
      break
    case 'cashWithdrawal':
      assert(sum < 0, 'Unexpected IBT cash withdrawal sign', { sum })
      result = transaction(
        [localMovement, externalMovement({ type: AccountType.cash, instrument: operationInstrument, company: null, syncIds: null })],
        convertCardMerchant(row, operation.city),
        null
      )
      break
    case 'cashWithdrawalFee':
      assert(sum < 0, 'Unexpected IBT cash withdrawal fee sign', { sum })
      result = transaction([localMovement], null, operation.comment)
      break
    case 'cardTransferIn':
      assert(sum > 0, 'Unexpected IBT card transfer sign', { sum })
      result = transaction(
        [localMovement, externalMovement({ type: null, instrument: operationInstrument, company: null, syncIds: null })],
        convertCardMerchant(row, operation.city),
        operation.comment
      )
      break
    case 'incomingTransfer':
      assert(sum > 0, 'Unexpected IBT incoming transfer sign', { sum })
      result = transaction(
        [localMovement, externalMovement({ type: null, instrument: operationInstrument, company: null, syncIds: null })],
        operation.sender != null ? namedMerchant(operation.sender) : null,
        operation.comment
      )
      break
    case 'ownAccountTransfer':
      // The current account is outside this synchronization (TRANSFER-001): referenced by its
      // known type and number suffix; the amount is in this account's currency on both sides
      assert((operation.incoming ? sum > 0 : sum < 0) && invoice == null, 'Unexpected IBT own account transfer amounts', { sum })
      result = transaction(
        [localMovement, externalMovement({ type: AccountType.checking, instrument, company: null, syncIds: [operation.accountSuffix] })],
        null,
        operation.comment
      )
      break
    case 'userTransferOut':
      assert(sum < 0, 'Unexpected IBT transfer to another user sign', { sum })
      result = transaction(
        [localMovement, externalMovement({ type: AccountType.ccard, instrument: operationInstrument, company: null, syncIds: [operation.cardSuffix] })],
        null,
        operation.comment
      )
      break
    case 'payment':
      assert(sum < 0, 'Unexpected IBT payment sign', { sum })
      result = transaction([localMovement], namedMerchant(operation.merchant), null)
      break
    case 'cardFee':
      assert(sum < 0, 'Unexpected IBT card fee sign', { sum })
      result = transaction([localMovement], null, row.description)
      break
  }

  return {
    transaction: result,
    accountCents: toCents(sum),
    cardMask: operation.kind === 'cardFee' ? operation.cardMask : null
  }
}

function classifyRow (row: StatementRow): RowOperation {
  const { description, authCode } = row
  const dateTimeRef = `${row.operationDate.slice(0, 6)}${row.operationDate.slice(8)} ${row.operationTime}`

  const layout = CARD_NETWORK_LAYOUTS.find(({ prefix }) => description.startsWith(prefix))
  if (layout != null) {
    const body = description.slice(layout.prefix.length).match(CARD_NETWORK_BODY)
    assert(body != null, 'Unexpected IBT card operation description', { description })
    const [, city, date, time, code, tail] = body
    assert(`${date} ${time}` === dateTimeRef && code === authCode, 'IBT card operation description does not match its row', { description })
    return { kind: layout.kind, id: cardOperationId(layout.kind, tail, row), city, comment: layout.comment }
  }

  const exchangeRecord = description.match(EXCHANGE_RECORD)
  if (exchangeRecord != null) {
    const [, amount, currency] = exchangeRecord
    const accountAmount = row.amounts[1]
    assert(authCode != null && currency === accountAmount.instrument && Number(amount) === -accountAmount.sum, 'Unexpected IBT exchange record amounts', { amounts: row.amounts })
    return { kind: 'exchangeRecord' }
  }

  const ownTransfer = description.match(OWN_ACCOUNT_TRANSFER)
  if (ownTransfer != null) {
    const [, comment, source, destination, id, code] = ownTransfer
    assert(authCode != null && (code === undefined || code === authCode), 'IBT own account transfer does not match its row', { id })
    return { kind: 'ownAccountTransfer', id, comment, ...ownTransferSide(source, destination, id) }
  }

  const userTransfer = description.match(USER_TRANSFER_OUT)
  if (userTransfer != null) {
    // The description holds the sender name and phone: it is not kept
    return { kind: 'userTransferOut', id: authorizationId(row), comment: userTransfer[1], cardSuffix: userTransfer[2] }
  }

  const qrPayment = description.match(QR_PAYMENT)
  if (qrPayment != null) {
    return { kind: 'payment', id: authorizationId(row), merchant: qrPayment[1] }
  }

  const servicePayment = description.match(SERVICE_PAYMENT)
  if (servicePayment != null) {
    assert(authCode != null, 'IBT service payment has no authorization code')
    return { kind: 'payment', id: servicePayment[2], merchant: servicePayment[1] }
  }

  assert(authCode == null, 'Unexpected authorization code in an IBT non-card operation', { label: operationLabel(description) })

  const transfer = description.match(TRANSFER_WITH_OPERATION_ID)
  if (transfer != null) {
    const [, comment, id, senderText] = transfer
    const sender = senderText.match(CLIPPED_SENDER)
    // Sender text may contain a personal name: keep it out of diagnostics
    assert(senderText === '' || sender != null, 'Unexpected IBT transfer sender text', { comment, id })
    return { kind: 'incomingTransfer', id, comment, sender: sender?.[1] ?? null }
  }

  const numberedTransfer = description.match(TRANSFER_WITH_NUMBER)
  if (numberedTransfer != null) {
    const [, comment, id] = numberedTransfer
    return { kind: 'incomingTransfer', id, comment, sender: null }
  }

  const topUp = description.match(BANK_APP_TOP_UP)
  if (topUp != null) {
    const [, comment, tail] = topUp
    // The tail holds the recipient phone number: keep it out of diagnostics
    assert(CLIPPED_TOP_UP_TAIL.test(tail), 'Unexpected IBT top-up recipient text', { comment })
    // The visible operation ID depends on where the cell is clipped; the operation time does not
    return { kind: 'incomingTransfer', id: `${row.operationDate} ${row.operationTime}`, comment, sender: null }
  }

  const fee = description.match(CARD_FEE)
  if (fee != null) {
    return { kind: 'cardFee', cardMask: fee[1], id: `${fee[1]} ${row.operationDate} ${row.operationTime}` }
  }

  // The label and time locate the row in the user's statement
  throw new Error(`Unsupported IBT statement operation: ${operationLabel(description)} (${row.operationDate} ${row.operationTime})`)
}

export function parseAuthorizationConfirmation (tail: string): string | null {
  // Older statements omit the confirmation. The PDF may also clip it before the code.
  if (tail === '' || tail === ' Код' || tail === ' Код авторизации:') return null
  const confirmation = tail.match(AUTHORIZATION_TAIL)
  assert(confirmation != null, 'Unexpected IBT card operation authorization', { tail })
  return confirmation[1]
}

// Refunds and incoming card transfers have their own transaction ID. Other card operations are
// identified by their authorization; a withdrawal fee shares it with the withdrawal.
function cardOperationId (kind: CardNetworkKind, tail: string, row: StatementRow): string {
  if (kind === 'refund' || kind === 'cardTransferIn') {
    const transactionId = tail.match(TRANSACTION_ID_TAIL)
    assert(transactionId != null, 'Unexpected IBT card operation transaction ID', { tail })
    return transactionId[1]
  }
  const confirmation = parseAuthorizationConfirmation(tail)
  assert(confirmation === null || confirmation === row.authCode, 'IBT authorization confirmation does not match the row')
  const id = authorizationId(row)
  return kind === 'cashWithdrawalFee' ? `${id} fee` : id
}

function authorizationId (row: StatementRow): string {
  assert(row.authCode != null, 'IBT operation has no authorization code', { operationDate: row.operationDate, operationTime: row.operationTime })
  return `${row.authCode} ${row.operationDate} ${row.operationTime}`
}

// The first words name the operation; the rest of an unknown description may contain personal data
function operationLabel (description: string): string {
  return description.split(' ').slice(0, 3).join(' ')
}

// "<current account> -- <card>" credits the card, "<card> -- <current account>" debits it
function ownTransferSide (source: string, destination: string, id: string): { accountSuffix: string, incoming: boolean } {
  const sourceAccount = source.match(OWN_CURRENT_ACCOUNT)
  if (sourceAccount != null && OWN_CARD.test(destination)) {
    return { accountSuffix: sourceAccount[1], incoming: true }
  }
  const destinationAccount = destination.match(OWN_CURRENT_ACCOUNT)
  assert(destinationAccount != null && OWN_CARD.test(source), 'Unexpected IBT own account transfer sides', { id })
  return { accountSuffix: destinationAccount[1], incoming: false }
}

// The first amount is in the operation currency, the second in the account currency.
// The monthly card fee row prints them the other way round: the account-currency
// amount first and its national-currency equivalent second (observed: -5,00 USD,
// -46,06 TJS on a USD account; the statement totals include -5,00 USD).
// The cash withdrawal fee row shows the withdrawn amount as the operation amount
// (observed: -497,00 NZD, -4,42 USD): the fee has no operation-currency amount.
function selectAmounts (row: StatementRow, operation: RowOperation, instrument: string): { sum: number, invoice: Amount | null } {
  const [operationAmount, accountAmount] = row.amounts
  if (accountAmount.instrument === instrument) {
    if (operation.kind === 'cashWithdrawalFee') {
      return { sum: accountAmount.sum, invoice: null }
    }
    if (operationAmount.instrument === instrument) {
      assert(operationAmount.sum === accountAmount.sum, 'IBT same-currency amounts differ', { amounts: row.amounts })
      return { sum: accountAmount.sum, invoice: null }
    }
    assert(Math.sign(operationAmount.sum) === Math.sign(accountAmount.sum), 'IBT amounts have different signs', { amounts: row.amounts })
    return { sum: accountAmount.sum, invoice: { ...operationAmount } }
  }
  assert(operation.kind === 'cardFee' && operationAmount.instrument === instrument, 'IBT row has no amount in the account currency', { amounts: row.amounts, instrument })
  return { sum: operationAmount.sum, invoice: null }
}

// The place cell is "<merchant>, <city>," with the city repeated from the description
function convertCardMerchant (row: StatementRow, city: string): Merchant {
  const placeEnd = `, ${city},`
  assert(row.place?.endsWith(placeEnd) === true, 'Unexpected IBT card operation place', { place: row.place, city })
  return {
    ...namedMerchant(row.place.slice(0, -placeEnd.length)),
    city: PHONE_NUMBER.test(city) ? null : city
  }
}

function namedMerchant (title: string): Merchant {
  const cleanTitle = title.replace(/\s+/g, ' ').trim()
  assert(cleanTitle !== '', 'IBT merchant name is empty')
  return { title: cleanTitle, city: null, country: null, mcc: null, location: null }
}

// Opening balance, debits, credits and closing balance are printed in an order that the
// text layer does not preserve. Assign them by reconciling with the converted rows.
function reconcileClosingBalance (statement: ParsedStatement, rowCents: number[]): number {
  const amounts = statement.summaryAmounts.map(amount => toCents(amount.sum))
  assert(amounts.length === 4, 'Unexpected IBT statement summary', { count: amounts.length })
  const credits = rowCents.filter(cents => cents > 0).reduce((total, cents) => total + cents, 0)
  const debits = -rowCents.filter(cents => cents < 0).reduce((total, cents) => total + cents, 0)

  const closings = new Set<number>()
  for (const [opening, debit, credit, closing] of permutations(amounts)) {
    if (debit === debits && credit === credits && opening + credit - debit === closing) {
      closings.add(closing)
    }
  }
  assert(closings.size === 1, 'IBT statement totals do not reconcile with its operations', {
    accountNumber: statement.accountNumber,
    periodEnd: statement.periodEnd,
    debits,
    credits,
    candidates: closings.size
  })
  return [...closings][0]
}

function permutations (values: number[]): number[][] {
  if (values.length <= 1) {
    return [values]
  }
  return values.flatMap((value, i) =>
    permutations([...values.slice(0, i), ...values.slice(i + 1)]).map(rest => [value, ...rest]))
}

function groupByAccount (statements: ParsedStatement[]): Map<string, ParsedStatement[]> {
  const byAccount = new Map<string, ParsedStatement[]>()
  const sorted = [...statements].sort((a, b) => a.accountNumber.localeCompare(b.accountNumber))
  for (const statement of sorted) {
    byAccount.set(statement.accountNumber, [...(byAccount.get(statement.accountNumber) ?? []), statement])
  }
  return byAccount
}

function statementInstrument (statement: ParsedStatement): string {
  const instruments = new Set(statement.summaryAmounts.map(amount => amount.instrument))
  assert(instruments.size === 1, 'IBT statement summary has several currencies', { accountNumber: statement.accountNumber })
  return [...instruments][0]
}

function toCents (sum: number): number {
  return Math.round(sum * 100)
}

// The statement does not state a time zone: keep the printed local date and time
function parseDateTime (date: string, time: string): Date {
  const [day, month, year] = date.split('.').map(Number)
  const [hours, minutes, seconds] = time.split(':').map(Number)
  const result = new Date(year, month - 1, day, hours, minutes, seconds)
  assert(
    result.getFullYear() === year && result.getMonth() === month - 1 && result.getDate() === day &&
    result.getHours() === hours && result.getMinutes() === minutes && result.getSeconds() === seconds,
    'Invalid IBT statement date', { date, time }
  )
  return result
}

function parseDate (date: string): Date {
  return parseDateTime(date, '00:00:00')
}
