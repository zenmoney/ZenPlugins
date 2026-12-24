export function convertAccount (json) {
  if (json.transAmount !== '0.00' && json.cardAccounts && json.cardAccounts.length > 0) { // only loading card accounts
    const account = {
      id: json.accountId,
      type: 'card',
      title: json.description,
      instrument: (json.cards && json.cards.length > 0) ? json.cards[0].cardCurr : json.cardAccounts[0].currencyCode,
      balance: Math.round((Number.parseFloat(json.avlBalance) - Number.parseFloat(json.over)) * 100) / 100,
      syncID: [],
      productType: json.productType,
      creditLimit: Number.parseFloat(json.over !== null ? json.over : 0)
    }

    for (const el of json.cardAccounts) {
      account.syncID.push(el.accountId)
      account.syncID.push(el.accountId + 'M')
    }
    if (json.cards && json.cards.length > 0) {
      for (const el of json.cards) {
        account.syncID.push(el.pan.slice(-4))
      }
    }
    if (json.over === null) {
      account.balance = Number.parseFloat(json.avlBalance)
    }

    if (!account.title) {
      account.title = '*' + account.syncID[0]
    }

    return account
  } else {
    return null
  }
}

export function convertTransaction (json, accounts) {
  if (json.amount === '' || json.transAmount === '0.00' ||
    json.amount === null || json.transAmount === null) { // skip frozen and verification operations
    return null
  }
  const account = accounts.find(account => {
    return account.syncID.indexOf(json.accountId) !== -1
  })

  const transaction = {
    date: json.transDate ? getDate(json.transDate) : getDate(`${json.operationDate} 00:00:00`),
    movements: [getMovement(json, account)],
    merchant: null,
    comment: null,
    hold: json.status !== 'T'
  };

  [
    parseOwnTransfer,
    parseCash,
    parseComment,
    parsePayee
  ].some(parser => parser(transaction, json))

  return transaction
}

function getMovement (json, account) {
  const movement = {
    id: json.transactionId,
    account: { id: account.id },
    invoice: null,
    sum: getSumAmount(json.debitFlag, json.transAmount),
    fee: 0
  }

  if (json.curr !== account.instrument) {
    movement.invoice = {
      sum: getSumAmount(json.debitFlag, json.amount),
      instrument: json.curr
    }
  }

  return movement
}

function parseOwnTransfer (transaction, json) {
  const { sum, invoice } = transaction.movements[0]
  if (transaction.hold || invoice || !json.transDate || json.place !== 'MTB MOBILE BANK') return false
  const direction = sum > 0 ? 'Пополнение' : 'Списание'
  if (!json.description?.startsWith(`${direction} при переводе в Интернет-банке в рамках одного клиента `)) return false

  // The two posted sides have different IDs and RRNs. Match exact times first,
  // then the observed one or two second credit lag. Equal concurrent transfers can collide.
  const key = `own:${json.curr}:${Math.abs(sum)}:${json.operationDate}`
  const time = transaction.date.getTime()
  transaction.groupKeys = [0, 1000, 2000].map(lag => `${key}:${sum > 0 ? time - lag : time}`)
  return true
}

function parseCash (transaction, json) {
  if ((json.mcc === '6011' && (json.description === null || json.description.indexOf('Комиссия') === -1)) ||
    json.description.indexOf('нятие наличных в АТМ') > 0 ||
    json.description.indexOf('нятие наличных в ПВН') > 0 ||
    json.description.indexOf('ополнение нал') > 0 ||
    json.description === 'Внесение наличных' ||
    json.description === 'Выдача наличных') {
    // добавим вторую часть перевода
    transaction.movements.push({
      id: null,
      account: {
        company: null,
        type: 'cash',
        instrument: json.curr,
        syncIds: null
      },
      invoice: null,
      sum: -getSumAmount(json.debitFlag, json.amount),
      fee: 0
    })
    return true
  }
}

function parsePayee (transaction, json) {
  // интернет-платежи отображаем без получателя
  if (!json.place || json.place.indexOf('MTB INTERNET POS') >= 0) {
    return false
  }

  transaction.merchant = {
    mcc: json.mcc ? Number.parseInt(json.mcc) : null,
    location: null
  }
  if (json.city) {
    transaction.merchant.country = json.country
    transaction.merchant.city = json.city
    transaction.merchant.title = json.place
  } else {
    transaction.merchant.fullTitle = json.place
  }
}

function parseComment (transaction, apiTransaction) {
  if (!apiTransaction.description) { return false }

  // переводы между счетами полезной информации не несут, гасим сразу
  if (apiTransaction.description.indexOf('Пополнение при переводе между картами в Интернет-банке в рамках одного клиента') >= 0 ||
    apiTransaction.description.indexOf('Списание при переводе в Интернет-банке в рамках одного клиента') >= 0 ||
    apiTransaction.description.indexOf('Перевод с БПК МТБ в системе Р2Р') >= 0 ||
    apiTransaction.description.indexOf('Перевод на БПК МТБ в системе Р2Р') >= 0 ||
    apiTransaction.description.indexOf('Списание при переводе в Интернет-банке, произвольном платеже, оплате кредита') >= 0 ||
    apiTransaction.description.indexOf('Перевод между своими картами') >= 0) {
    return true
  }
  // в покупках комментарии не оставляем
  if (apiTransaction.description.indexOf('Оплата товаров и услуг') >= 0 ||
    apiTransaction.description.indexOf('Оплата товаров и услуг в сети МТБанка') >= 0 ||
    apiTransaction.description.indexOf('Покупка с карты банка в устройстве партнера') >= 0 ||
    apiTransaction.description.indexOf('Покупка с карты банка в чужом устройстве') >= 0 ||
    apiTransaction.description.indexOf('Оплата в Интернет-банке') >= 0) {
    return false
  }
  // сохраняем комментарий и гасим дальнейшую оработку
  if (apiTransaction.description.indexOf('Перевод на карту другого клиента') >= 0) {
    transaction.comment = apiTransaction.description
    return true
  }
  transaction.comment = apiTransaction.description
  return false
}

function getSumAmount (debitFlag, strAmount) {
  const amount = Number.parseFloat(strAmount)
  return debitFlag === '1' ? amount : -amount
}

export function getDate (str) {
  const [year, month, day, hour, minute, second] = str.match(/(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})/).slice(1)
  return new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}+03:00`)
}

export function filterDuplicates (transactions) {
  const transactionIds = {}
  const filtered = []
  for (const transaction of transactions) {
    const { id, sum } = transaction.movements[0]
    // Separate commissions can have identical amounts and no bank reference.
    if (id == null) {
      filtered.push(transaction)
      continue
    }
    const key = id + '_' + Math.abs(sum)
    const index = transactionIds[key]
    if (index === undefined) {
      transactionIds[key] = filtered.length
      filtered.push(transaction)
    } else if (filtered[index].hold && !transaction.hold) {
      filtered[index] = transaction
    }
  }
  return filtered
}
