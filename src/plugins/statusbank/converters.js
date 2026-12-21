import codeToCurrencyLookup from '../../common/codeToCurrencyLookup'

/** @enum {string} */
export const TransactionSource = Object.freeze({
  cardStatement: 'card-statement',
  cardAccountStatement: 'card-account-statement',
  currentAccountStatement: 'current-account-statement',
  latestOperations: 'latest-operations'
})

export function convertAccounts (products) {
  return products.map(product => {
    if (product.ProductType?.[0] === 'MS' && product.Balance?.[0] == null &&
      product.LinkedProductType?.[0] === 'ACCOUNT') {
      const linkedAccounts = products.filter(candidate =>
        candidate.ProductType?.[0] === 'ACCOUNT' && candidate.Id?.[0] === product.LinkedProductId?.[0])
      console.assert(linkedAccounts.length <= 1, 'Ambiguous linked card account', { productId: product.Id?.[0] })
      const linkedAccount = linkedAccounts[0]
      if (linkedAccount != null) {
        console.assert(linkedAccount.Currency?.[0] === product.Currency?.[0],
          'Linked card account currency mismatch', { productId: product.Id?.[0] })
        return convertAccount({ ...product, Balance: linkedAccount.Balance })
      }
    }
    return convertAccount(product)
  }).filter(account => account !== null)
}

function getBalance (product) {
  const value = product.Balance?.[0]
  if (value == null) return null
  const balance = Number(value.replace(/,/g, '.'))
  console.assert(value.trim() !== '' && Number.isFinite(balance), 'Invalid account balance', { productId: product.Id?.[0] })
  return balance
}

export function convertAccount (ob) {
  const productType = ob.ProductType[0]
  if (productType === 'MS' && ob.Enabled && ob.Enabled[0] === 'N') {
    return null
  }
  // Product Id is session-specific; BankId and the natural product number are stable.
  const id = ob.BankId?.[0] || `${productType}:${ob.No[0]}:${ob.Currency[0]}`
  if (ZenMoney.isAccountSkipped(id) || ZenMoney.isAccountSkipped(ob.Id[0].split('-')[0])) {
    return null
  }
  if (productType === 'MS') {
    return {
      id,
      transactionsAccId: ob.statementExecutionId,
      type: 'card',
      title: ob.ProductTypeName[0] + '*' + ob.No[0].slice(-4),
      currencyCode: ob.Currency[0],
      cardNumber: ob.No[0],
      instrument: codeToCurrencyLookup[ob.Currency[0]],
      balance: getBalance(ob),
      syncID: [ob.No[0].slice(-4)],
      productId: ob.Id[0],
      productType: ob.ProductType[0],
      latestTrID: ob.lastTrxExecutionId
    }
  }
  if (productType === 'ACCOUNT' && ob.ProductTypeName[0] === 'Счёт без карты') {
    const accountNumber = ob.No[0].replace(/^договор N\s*/i, '')
    return {
      id,
      transactionsAccId: ob.statementExecutionId,
      type: 'checking',
      title: (ob.CustomName?.[0] || ob.ProductTypeName[0]) + ' ' + accountNumber,
      currencyCode: ob.Currency[0],
      instrument: codeToCurrencyLookup[ob.Currency[0]],
      balance: getBalance(ob),
      syncID: [accountNumber],
      productId: ob.Id[0],
      productType: ob.ProductType[0],
      latestTrID: null
    }
  }
  return null
}

export function convertLinkedAccountSource (ob, accounts) {
  if (ob.ProductType?.[0] !== 'ACCOUNT' ||
    ob.ProductTypeName?.[0] !== 'Счёт с картой' ||
    ob.LinkedProductType?.[0] !== 'MS' ||
    !ob.LinkedProductId?.[0] ||
    !ob.statementExecutionId) {
    return null
  }

  const card = accounts.find(account => account.productId === ob.LinkedProductId[0])
  if (card == null) return null

  return {
    id: card.id,
    transactionsAccId: ob.statementExecutionId,
    type: 'card',
    instrument: codeToCurrencyLookup[ob.Currency[0]],
    productId: ob.Id[0],
    productType: ob.ProductType[0],
    latestTrID: null
  }
}

export function convertTransaction (apiTransaction, account, source = null) {
  if ((apiTransaction.amount && apiTransaction.amount !== 0) || (apiTransaction.amountReal && apiTransaction.amountReal !== 0)) {
    const transaction = {
      date: getDate(apiTransaction.date),
      movements: [getMovement(apiTransaction, account)],
      merchant: null,
      comment: null,
      hold: apiTransaction.hold ?? false
    }

    if (source) {
      transaction._statusbank = {
        source,
        dedupKey: getLinkedAccountDedupKey(apiTransaction, account, source),
        reflectedDate: apiTransaction.reflectedDate,
        dateOnly: !apiTransaction.date.includes(' ') || apiTransaction.date.endsWith(' 00:00:00')
      }
    }

    [
      parseCash,
      parseCurrencyExchange,
      parseInternalTransfer,
      parsePayee
    ].some(parser => parser(transaction, apiTransaction))

    return transaction
  } else {
    return false
  }
}

export function deduplicateTransactions (transactions, accounts) {
  const accountInstruments = new Map(accounts.map(account => [account.id, account.instrument]))
  const result = []
  const indexByKey = new Map()
  let duplicateCount = 0

  for (const transaction of transactions) {
    const key = getDeduplicationKey(transaction, accountInstruments)
    if (key === null) {
      result.push(transaction)
      continue
    }

    const existingIndex = indexByKey.get(key)
    if (existingIndex === undefined) {
      indexByKey.set(key, result.length)
      result.push(transaction)
    } else {
      duplicateCount++
      if (getTransactionRichness(transaction) > getTransactionRichness(result[existingIndex])) {
        result[existingIndex] = transaction
      }
    }
  }

  const cardTimes = new Map()
  for (const transaction of result) {
    const metadata = transaction._statusbank
    if (![TransactionSource.cardStatement, TransactionSource.latestOperations].includes(metadata?.source) || !metadata?.dedupKey) {
      continue
    }
    const times = cardTimes.get(metadata.dedupKey) || []
    times.push(transaction.date.getTime())
    cardTimes.set(metadata.dedupKey, times)
  }

  const deduplicated = []
  for (const transaction of result) {
    const metadata = transaction._statusbank
    const times = cardTimes.get(metadata?.dedupKey)
    if (metadata?.source === TransactionSource.cardAccountStatement && times?.length) {
      // The registry can report midnight instead of the purchase time. ERIP reports
      // the actual credit time (a few seconds earlier) in the posting column.
      const time = transaction.date.getTime()
      let index = times.indexOf(time)
      if (metadata.dedupKey.startsWith('erip|')) {
        const posted = getDate(metadata.reflectedDate).getTime()
        index = times.findIndex(t => t >= posted && t - posted < 60000)
      } else if (metadata.dateOnly) {
        index = 0
      }
      if (index >= 0) {
        times.splice(index, 1)
        duplicateCount++
        continue
      }
    }
    const cleanedTransaction = { ...transaction }
    delete cleanedTransaction._statusbank
    deduplicated.push(cleanedTransaction)
  }

  if (duplicateCount > 0) {
    console.log(`>>> Удалено ${duplicateCount} дубликатов операций.`)
  }
  return deduplicated
}

function getDeduplicationKey (transaction, accountInstruments) {
  const movement = transaction.movements.find(movement => movement.account.id)
  if (!movement?.id) {
    return null
  }

  const operationAmount = movement.invoice?.sum ?? movement.sum
  const operationInstrument = movement.invoice?.instrument ?? accountInstruments.get(movement.account.id)
  if (typeof operationAmount !== 'number' || !operationInstrument) {
    return null
  }

  return [
    movement.account.id,
    movement.id,
    transaction.date.toISOString(),
    operationInstrument,
    operationAmount
  ].join('|')
}

function getTransactionRichness (transaction) {
  const movement = transaction.movements.find(movement => movement.account.id)
  return (movement.sum !== null ? 4 : 0) +
    (transaction.merchant?.mcc != null ? 2 : 0) +
    (transaction.merchant?.fullTitle || transaction.merchant?.title ? 1 : 0)
}

function getLinkedAccountDedupKey (apiTransaction, account, source) {
  const isCardSource = [TransactionSource.cardStatement, TransactionSource.latestOperations].includes(source)
  const isRegister = source === TransactionSource.cardAccountStatement
  const isCardRegister = isRegister && /^(Списание|Зачисление) согласно реестру карт-чеков №/.test(apiTransaction.description)
  const isEripRegister = isRegister && apiTransaction.reflectedDate && /^Зачисление согласно реестру ЕРИП - онлайн от /.test(apiTransaction.description)
  const isEripCredit = source === TransactionSource.latestOperations && apiTransaction.type === 'ZACHISLENIE NA SCHET' &&
    apiTransaction.place?.endsWith(', EPOS, STATUSBANK ABS')
  if (!isCardSource && !isCardRegister && !isEripRegister) {
    return null
  }
  const useOriginal = isEripCredit && apiTransaction.amount == null && apiTransaction.currencyReal === account.instrument
  const amount = useOriginal ? apiTransaction.amountReal : apiTransaction.amount
  const currency = useOriginal ? apiTransaction.currencyReal : apiTransaction.currency
  if (typeof amount !== 'number' || !currency) {
    return null
  }
  return [isEripCredit || isEripRegister ? 'erip' : 'card', account.id, apiTransaction.date.split(' ')[0], amount, currency].join('|')
}

function getMovement (apiTransaction, account) {
  const hasAccountAmount = typeof apiTransaction.amount === 'number'
  const movement = {
    id: apiTransaction.authCode || null,
    account: { id: account.id },
    invoice: null,
    sum: hasAccountAmount
      ? apiTransaction.amount
      : apiTransaction.currencyReal === account.instrument
        ? apiTransaction.amountReal
        : null,
    fee: 0
  }

  if (apiTransaction.currencyReal !== account.instrument) {
    movement.invoice = {
      sum: apiTransaction.amountReal,
      instrument: apiTransaction.currencyReal
    }
  }

  return movement
}

function parseCash (transaction, apiTransaction) {
  const cashTypes = [
    'Снятие наличных',
    'Снятие наличных денег',
    'Получение наличных денег'
  ]
  if (apiTransaction.place?.includes('POPOLNENIYE') ||
    cashTypes.includes(apiTransaction.type)) {
    const cashAmount = apiTransaction.amountReal ?? apiTransaction.amount
    const cashInstrument = apiTransaction.currencyReal ?? apiTransaction.currency

    // добавим вторую часть перевода
    transaction.movements.push({
      id: null,
      account: {
        company: null,
        type: 'cash',
        instrument: cashInstrument,
        syncIds: null
      },
      invoice: null,
      sum: -cashAmount,
      fee: 0
    })
    transaction.comment = apiTransaction.place || null
    return true
  }
}

function parseInternalTransfer (transaction, apiTransaction) {
  const isLatestOpsP2P = apiTransaction.place?.includes('STATUSBANK SDBO P2P') &&
    ['Перевод (зачисление)', 'Перевод (списание)'].includes(apiTransaction.type)

  const isStatementP2P = ['Перевод/зачисление средств', 'Перевод/списание средств'].includes(apiTransaction.type) &&
    (apiTransaction.place?.startsWith('PEREVOD NA ') || apiTransaction.place?.startsWith('PEREVOD S '))

  const isAccountTransfer = apiTransaction.statementType === 'account' &&
    apiTransaction.description?.startsWith('Перевод денежных средств со счета')

  if (!isLatestOpsP2P && !isStatementP2P && !isAccountTransfer) {
    return false
  }

  if (isAccountTransfer) {
    const sourceAccount = apiTransaction.description.match(/№\s*([^\s.]+)/i)?.[1] || ''
    transaction.groupKeys = [[
      'statusbank-account-transfer',
      apiTransaction.reflectedDate || apiTransaction.date,
      Math.abs(apiTransaction.amount || apiTransaction.amountReal),
      apiTransaction.currency || apiTransaction.currencyReal,
      sourceAccount
    ].join('|')]
    return true
  }

  transaction.groupKeys = [[
    'statusbank-p2p',
    apiTransaction.date,
    Math.abs(apiTransaction.amount || apiTransaction.amountReal),
    apiTransaction.currency || apiTransaction.currencyReal
  ].join('|')]
  return true
}

function parseCurrencyExchange (transaction, apiTransaction) {
  if (apiTransaction.statementType !== 'account' ||
    !apiTransaction.description?.startsWith('Продажа валюты банком с текущего счета')) {
    return false
  }

  transaction.groupKeys = [[
    'statusbank-fx',
    apiTransaction.date,
    apiTransaction.description.replace(/\s+/g, ' ').trim()
  ].join('|')]
  return true
}

function parsePayee (transaction, apiTransaction) {
  if (apiTransaction.statementType === 'account') {
    transaction.comment = apiTransaction.description?.replace(/\s+/g, ' ').trim() || null
    return true
  }
  if (!apiTransaction.place && !apiTransaction.payeeLastTransaction) {
    return false
  }
  const mcc = Number(apiTransaction.mcc)
  transaction.merchant = {
    mcc: isNaN(mcc) || mcc === 0 ? null : mcc,
    location: null
  }
  if (apiTransaction.payeeLastTransaction) {
    const merchant = apiTransaction.payeeLastTransaction.split(',')
    if (merchant.length === 1) {
      transaction.merchant.fullTitle = apiTransaction.payeeLastTransaction
    } else if (merchant[0] === '') {
      transaction.merchant = null
    } else if (merchant.length > 1) {
      transaction.merchant.title = merchant[0]
      transaction.merchant.city = merchant[1] !== '' ? merchant[1] : null
      transaction.merchant.country = merchant[2] !== '' ? merchant[2] : null
    } else {
      throw new Error('Ошибка обработки транзакции с получателем: ' + apiTransaction.place)
    }
    return
  }

  const merchant = apiTransaction.place.split(', ')
  if (merchant.length === 1) {
    transaction.merchant.fullTitle = apiTransaction.place
  } else if (merchant.length === 3) {
    transaction.merchant.fullTitle = apiTransaction.place.split(', ')[2]
  } else if (merchant.length > 1) {
    const match = apiTransaction.place.match(/^([a-zA-Z]{2}) (.*), (.*)$/)
    if (match) {
      transaction.merchant.title = match[2]
      transaction.merchant.city = match[3]
      transaction.merchant.country = match[1]
    } else {
      transaction.merchant.fullTitle = apiTransaction.place
    }
  } else {
    throw new Error('Ошибка обработки транзакции с получателем: ' + apiTransaction.place)
  }
}

function getDate (str) {
  const match = str.match(/^(\d{2})\.(\d{2})\.(\d{4})(?: (\d{2}:\d{2}:\d{2}))?$/)
  console.assert(match !== null, 'Invalid Statusbank operation date', { date: str })
  const [, day, month, year, time] = match
  return new Date(`${year}-${month}-${day}T${time || '00:00:00'}`)
}
