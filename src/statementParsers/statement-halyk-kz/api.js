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
  const accounts = [...text.matchAll(/Номер\s+счета\s+([A-Z]{3})\s*:\s*(KZ\d{18})/g)]
  return accounts.length > 0 ? parseMulticurrencyAccount(text, accounts) : parseCardAccount(text)
}

function parseMulticurrencyAccount (statement, accounts) {
  const statementDate = statement.match(/Дата\s+формирования\s+выписки\s*:\s*(\d{2}\.\d{2}\.\d{4})/)?.[1]
  if (!statementDate) throw new Error('Missing Halyk statement date')

  function parseValues (label) {
    const header = label.exec(statement)
    if (!header) throw new Error('Missing Halyk statement balance header')
    // Read only the consecutive balances after this label. Later totals
    // (for example blocked amounts) must never fill a missing currency.
    const value = /\s*(-?\s*\d[\d\s]*[,.]\d{2})\s*([A-Z]{3});/y
    value.lastIndex = header.index + header[0].length
    const values = {}
    let match
    while ((match = value.exec(statement)) !== null) {
      values[match[2]] = match[1].replace(/\s+/g, ' ')
    }
    return values
  }

  const balances = parseValues(/Исходящий\s+остаток\s*:/)
  const availableAmounts = parseValues(/Доступная\s+сумма\s+с\s+учетом\s+кредитного\s+лимита[\s\S]*?в\s+валюте\s*:/)

  return accounts.map(([, currency, accountNumber]) => {
    const balance = balances[currency]
    const available = availableAmounts[currency]
    if (!balance || !available) throw new Error('Missing Halyk statement balance for ' + currency)
    return { accountNumber, available, balance, currency, statementDate }
  })
}

export function parseCardAccount (text) {
  const currency = text.match(/Валюта\s+счета\s*:\s*([A-Z]{3})/)?.[1]
  const accountNumber = text.match(/Номер\s+счета\s*:\s*([A-Z\d]+)/)?.[1]
  const statementDate = text.match(/Дата\s+формирования\s+выписки\s*:\s*(\d{2}\.\d{2}\.\d{4})/)?.[1]
  const balanceMatch = text.match(/Исходящий\s+остаток\s*:\s*(-?)\s*([\d\s]+,\d{2})/)
  const availableMatch = text.match(/Доступная\s+сумма\s+с\s+учетом\s+кредитного\s+лимита\s+на\s+дату\s+формирования\s+выписки\s*:\s*(-?)\s*([\d\s]+,\d{2})/)
  const fields = { currency, accountNumber, statementDate, balance: balanceMatch, available: availableMatch }
  const missing = Object.keys(fields).filter(key => fields[key] == null)
  if (missing.length > 0) throw new Error(`Missing Halyk statement fields: ${missing.join(', ')}`)
  return [
    {
      currency,
      accountNumber,
      cardNumber: text.match(/Номер\s+карточки\s*:\s*([\d*]+)/)?.[1],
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
  // Releases with no financial effect are already excluded by convertTransaction.
  // They need no account assignment. A standalone card fee still needs one.
  const movements = transactions.filter(({ income, expense, fee }) => !(income === '0,00' && expense === '0,00' && fee === '0,00'))
  const transactionsByAccountNumber = _.groupBy(movements, transaction => {
    // A card fee can lack both the operation currency and a usable card number.
    const sameCurrency = accountsByCurrency[transaction.currency]
    const missingOrMasked = transaction.accountNumber == null || transaction.accountNumber.includes('*')
    const account = accountByNumber[transaction.accountNumber] ||
      (sameCurrency?.length === 1 ? sameCurrency[0] : null) ||
      (missingOrMasked && accounts.length === 1 ? accounts[0] : null)
    if (!account) {
      const identifier = transaction.accountNumber == null ? 'missing' : missingOrMasked ? 'masked' : 'unmatched'
      throw new Error('Cannot identify the Halyk statement account for a transaction' +
        ' (accounts: ' + accounts.length + ', currency matches: ' + (sameCurrency?.length ?? 0) +
        ', identifier: ' + identifier + ', has currency: ' + Boolean(transaction.currency) + ')')
    }
    return account.accountNumber
  })
  return accounts.map(account => ({
    ...account,
    transactions: transactionsByAccountNumber[account.accountNumber] || []
  }))
}
