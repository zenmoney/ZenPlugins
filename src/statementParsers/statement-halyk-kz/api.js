import _ from 'lodash'

export function parseTransactions (text) {
  const transactionListRegex = /Комиссия\s+No\s+карточки\/счета\s+(?:Выписка\s+по\s+счету:\s+KZ\d+[^\S\r\n]*\d*)?([\s\S]+?)(?:(?:Дата\s+проведения)|(?:Место\s+печати))/g
  const transactionListText = [...text.matchAll(transactionListRegex)].map(match => match[1].trim()).join('\n')
  // An empty final column must not consume the day of the next operation.
  const transactionRegex = /(\d{2}\.\d{2}\.\d{4})\s+(\d{2}\.\d{2}\.\d{4})\s+([\s\S]+?)\s+(-?)\s*([\d\s]+,\d{2})\s+([A-Z]{0,3})\s*(-?)\s*([\d\s]+,\d{2})\s+(-?)\s*([\d\s]+,\d{2})\s+(-?)\s*([\d\s]+,\d{2})(?:\s*(?!\d{2}\.\d{2}\.\d{4})([KZ\d*]+))?/g
  return [...transactionListText.matchAll(transactionRegex)].map(match => {
    return {
      date: match[1],
      description: match[3].replace(/[\n\r]+/g, ' '),
      amount: match[4] + match[5],
      currency: match[6],
      income: match[7] + match[8],
      expense: match[9] + match[10],
      fee: match[11] + match[12],
      accountNumber: match[13] || null
    }
  })
}

export function parseAccounts (text) {
  return /Номер счета \w+: KZ\d{18}/.test(text) ? parseMulticurrencyAccount(text) : parseCardAccount(text)
}

function parseMulticurrencyAccount (statement) {
  const accountRegex = /Номер счета (\w+): (KZ\d{18})/g
  const balanceRegex = /Исходящий остаток: ([\d,.\s]+(?:\w+;[\d,.\s]+)*)/
  const availableRegex = /Доступная сумма с учетом кредитного лимита(?:.|\n)*в валюте: ((?:[\d,.\s]+\s*[A-Z]{3};){3})/
  const statementDateRegex = /Дата формирования выписки: (\d{2}.\d{2}.\d{4})/

  const accounts = []
  let match

  const statementDateMatch = statementDateRegex.exec(statement)
  const statementDate = statementDateMatch ? statementDateMatch[1] : ''

  function parseValues (text) {
    return (text || '').split(';').map(part => part.trim()).reduce((values, str) => {
      const parts = str.split(/\s+/)
      values[parts[parts.length - 1]] = parts.slice(0, parts.length - 1).join(' ')
      return values
    }, {})
  }

  const balanceMatch = balanceRegex.exec(statement)
  const availableMatch = availableRegex.exec(statement)

  const balances = parseValues(balanceMatch ? balanceMatch[1] : '')
  const availableAmounts = parseValues(availableMatch ? availableMatch[1] : '')

  while ((match = accountRegex.exec(statement)) !== null) {
    const currency = match[1]
    const accountNumber = match[2]

    accounts.push({
      accountNumber,
      available: availableAmounts[currency] || '0.00',
      balance: balances[currency] || '0.00',
      currency,
      statementDate
    })
  }

  return accounts
}

export function parseCardAccount (text) {
  const currency = text.match(/Валюта\s+счета:\s+([A-Z]{3})/)?.[1]
  const accountNumber = text.match(/Номер\s+счета:\s+([A-Z\d]+)/)?.[1]
  const statementDate = text.match(/Дата\s+формирования\s+выписки:\s+(\d{2}\.\d{2}\.\d{4})/)?.[1]
  const balanceMatch = text.match(/Исходящий\s+остаток:\s+(-?)\s*([\d\s]+,\d{2})/)
  const availableMatch = text.match(/Доступная\s+сумма\s+с\s+учетом\s+кредитного\s+лимита\s+на\s+дату\s+формирования\s+выписки:\s+(-?)\s*([\d\s]+,\d{2})/)
  const fields = { currency, accountNumber, statementDate, balance: balanceMatch, available: availableMatch }
  const missing = Object.keys(fields).filter(key => fields[key] == null)
  if (missing.length > 0) throw new Error(`Missing Halyk statement fields: ${missing.join(', ')}`)
  return [
    {
      currency,
      accountNumber,
      cardNumber: text.match(/Номер\s+карточки:\s+([\d*]+)/)?.[1],
      balance: balanceMatch[1] + balanceMatch[2],
      available: availableMatch[1] + availableMatch[2],
      statementDate
    }
  ]
}

export function parseStatement (text) {
  return assignTransactions(parseAccounts(text), parseTransactions(text))
}

export function assignTransactions (accounts, transactions) {
  const accountByNumber = _.keyBy(accounts, account => account.accountNumber)
  const accountsByCurrency = _.groupBy(accounts, account => account.currency)
  const transactionsByAccountNumber = _.groupBy(transactions, transaction => {
    // A card fee can lack both the operation currency and a usable card number.
    const sameCurrency = accountsByCurrency[transaction.currency]
    const missingOrMasked = transaction.accountNumber == null || transaction.accountNumber.includes('*')
    const account = accountByNumber[transaction.accountNumber] ||
      (sameCurrency?.length === 1 ? sameCurrency[0] : null) ||
      (missingOrMasked && accounts.length === 1 ? accounts[0] : null)
    if (!account) throw new Error('Cannot identify the Halyk statement account for a transaction')
    return account.accountNumber
  })
  return accounts.map(account => ({
    ...account,
    transactions: transactionsByAccountNumber[account.accountNumber] || []
  }))
}
