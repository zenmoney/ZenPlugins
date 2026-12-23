import { createDateIntervals as commonCreateDateIntervals } from '../../common/dateUtils'
import { generateRandomString } from '../../common/utils'
import { parseXml } from '../../common/xmlUtils'
import { flatMap } from 'lodash'
import { fetchRateLimitedWithRetry as fetch } from './fetch'
import cheerio from 'cheerio'
import xml2js from 'xml2js'

const BASE_URL = 'https://stb24.by/api/sou/admin/xml'

export function generateBoundary () {
  return generateRandomString(8) + '-' + generateRandomString(4) + '-' + generateRandomString(4) + '-' + generateRandomString(4) + '-' + generateRandomString(12)
}

export function terminalTime () {
  const now = new Date()
  return String(now.getFullYear()) + ('0' + (now.getMonth() + 1)).slice(-2) + ('0' + now.getDate()).slice(-2) + ('0' + now.getHours()).slice(-2) + ('0' + now.getMinutes()).slice(-2) + ('0' + now.getSeconds()).slice(-2)
}

async function fetchApi (url, xml, options, predicate = () => true, error = (message) => console.assert(false, message), rawResp = false) {
  const boundary = generateBoundary()
  const boundaryStart = '--' + boundary + '\r\n'
  const boundaryLast = '--' + boundary + '--\r\n'

  options.method = options.method ? options.method : 'POST'
  options.headers = {
    'User-Agent': 'Dalvik/2.1.0 (Linux; U; Android 12; sdk_gphone64_arm64 Build/SPB5.210812.003)',
    'Content-Type': 'multipart/form-data; boundary=' + boundary
  }
  options.body = boundaryStart +
    'Content-Disposition: form-data; name="XML"\r\n' +
    'Content-Transfer-Encoding: binary\r\n' +
    'Content-Type: application/xml; charset=windows-1251\r\n' +
    'Content-Length: ' + xml.length + '\r\n\r\n' +
    xml +
    boundaryLast

  const response = await fetch(url, options)
  if (predicate) {
    validateResponse(response, response => predicate(response), error)
  }
  if (rawResp) {
    return response.body
  }
  const res = parseXml(response.body)
  if (res.BS_Response.Error && res.BS_Response.Error.ErrorLine) {
    // not good code, but in case of 'includes' - we should not use switch
    if (res.BS_Response.Error.ErrorLine === 'Ошибка авторизации: Баланс недоступен') {
      return null
    }
    if (res.BS_Response.Error.ErrorLine === 'Нет данных для отчёта') {
      return null
    }
    const endLimit = res.BS_Response.Error.ErrorLine.match(/^Окончание периода - допустимый диапазон значений \[\s*\.\.\s*(\d{2}\.\d{2}\.\d{4})\]$/)
    if (endLimit) {
      return endLimit[1]
    }
    if (res.BS_Response.Error.ErrorLine.includes('Окончание периода - неверная длина')) {
      return null
    }
    const errorDescription = res.BS_Response.Error.ErrorLine
    const errorMessage = 'Ответ банка: ' + errorDescription
    if (errorDescription.indexOf('Неверный логин') >= 0) { throw new InvalidPreferencesError(errorMessage) }
    throw new Error(errorMessage)
  }
  return res
}

function validateResponse (response, predicate, error = (message) => console.assert(false, message)) {
  if (!predicate || !predicate(response)) {
    error('non-successful response')
  }
}

export async function login (login, password) {
  const res = await fetchApi(BASE_URL,
    '<BS_Request>\r\n' +
    '   <TerminalTime>' + terminalTime() + '</TerminalTime>\r\n' +
    '   <Login Biometric="N" IpAddress="10.0.2.15" Type="PWD">\r\n' +
    '      <Parameter Id="Login">' + login + '</Parameter>\r\n' +
    '      <Parameter Id="Password">' + password + '</Parameter>\r\n' +
    '   </Login>\r\n' +
    '   <RequestType>Login</RequestType>\r\n' +
    '   <Subsystem>ClientAuth</Subsystem>\r\n' +
    '   <TerminalId>stbank.ibank</TerminalId>\r\n' +
    '</BS_Request>\r\n', { sanitizeRequestLog: { body: true } }, response => true, message => new InvalidPreferencesError('Неверный логин или пароль'))
  const result = res.BS_Response?.Login
  // The bank can issue a SID before the user has acknowledged a message.
  console.assert(result?.Action?.Type !== 'ClientMSG', 'Statusbank login requires a client message acknowledgement')
  console.assert(!result?.Action && typeof result?.SID === 'string' && result.SID.length > 0, 'Incomplete Statusbank login')
  return result.SID
}

export async function fetchAccounts (sid) {
  console.log('>>> Загрузка списка счетов...')

  const [cardProducts, accountProducts, productTypes] = await Promise.all([
    fetchProducts(sid, 'MS'),
    fetchProducts(sid, 'ACCOUNT'),
    fetchProductTypes(sid)
  ])
  const productTypeProducts = productTypes.flatMap(productType => productType.Product || [])
  const linkedCardByAccountId = buildLinkedCardByAccountId(productTypeProducts)
  const accounts = []
  if (cardProducts.length > 0) {
    for (const account of cardProducts) {
      const operations = account.Action.find(action => action?.Type?.[0] === 'Group$MS$4')
      const accountOperationsExecutionId = operations.Id[0]
      // Some cards explicitly offer only the statement. A missing or unfamiliar
      // lookup is not evidence that the latest operations source is unavailable.
      const actions = operations.Parameter?.find(parameter => parameter.Id?.[0] === 'SubActionId')?.Lookup?.[0]?.Item
      const statementOnly = actions?.length === 1 && actions[0]._ === '13485'
      const [statementResp, lastTrxResp] = await Promise.all([
        // To receive transactions as statement for days up to last working day
        fetchApi(BASE_URL,
          '<BS_Request>\r\n' +
          '   <TerminalId>stbank.ibank</TerminalId>\r\n' +
          '   <TerminalTime>' + terminalTime() + '</TerminalTime>\r\n' +
          '   <Session SID="' + sid + '" IpAddress="" Prolong="Y"/>\r\n' +
          '   <Subsystem>ClientAuth</Subsystem>\r\n' +
          '   <RequestType>ExecuteAction</RequestType>\r\n' +
          '   <ExecuteAction Id="' + accountOperationsExecutionId + '" Button="Submit" Validate="N">\r\n' +
          '       <Parameter Id="SubActionId"><![CDATA[13485]]></Parameter>\r\n' +
          '   </ExecuteAction>\r\n' +
          '</BS_Request>\r\n', {}, response => true, message => new InvalidPreferencesError('bad request')),
        // To receive latest transactions
        statementOnly
          ? null
          : fetchApi(BASE_URL,
            '<BS_Request>\r\n' +
          '   <TerminalId>stbank.ibank</TerminalId>\r\n' +
          '   <TerminalTime>' + terminalTime() + '</TerminalTime>\r\n' +
          '   <Session SID="' + sid + '" IpAddress="" Prolong="Y"/>\r\n' +
          '   <Subsystem>ClientAuth</Subsystem>\r\n' +
          '   <RequestType>ExecuteAction</RequestType>\r\n' +
          '   <ExecuteAction Id="' + accountOperationsExecutionId + '" Button="Submit" Validate="N">\r\n' +
          '       <Parameter Id="SubActionId"><![CDATA[13486]]></Parameter>\r\n' +
          '   </ExecuteAction>\r\n' +
          '</BS_Request>\r\n', {}, response => true, message => new InvalidPreferencesError('bad request'))
      ])
      accounts.push({
        ...account,
        statementExecutionId: statementResp.BS_Response.ExecuteAction.Action.Id,
        lastTrxExecutionId: statementOnly ? null : lastTrxResp.BS_Response.ExecuteAction.Action.Id
      })
    }
  }
  for (const account of accountProducts) {
    const linkedCardId = linkedCardByAccountId.get(account.Id?.[0]) ||
      (account.LinkedProductType?.[0] === 'MS' ? account.LinkedProductId?.[0] : null)
    const statementAction = account.Action
      ?.filter(action => action !== null)
      .find(action => action.Type?.[0] === 'B735:GetOrdering')
    accounts.push({
      ...account,
      LinkedProductId: linkedCardId ? [linkedCardId] : account.LinkedProductId,
      LinkedProductType: linkedCardId ? ['MS'] : account.LinkedProductType,
      statementExecutionId: statementAction?.Id?.[0] || null,
      lastTrxExecutionId: null
    })
  }
  console.log(`>>> Загружено ${accounts.length} счетов.`)
  return accounts
}

async function fetchProducts (sid, productType) {
  const rawResponse = await fetchApi(BASE_URL,
    '<BS_Request>\r\n' +
    '   <TerminalTime>' + terminalTime() + '</TerminalTime>\r\n' +
    '   <GetProducts ProductType="' + productType + '" GetActions="Y" GetBalance="Y"/>\r\n' +
    '   <RequestType>GetProducts</RequestType>\r\n' +
    '   <Session SID="' + sid + '"/>\r\n' +
    '   <Subsystem>ClientAuth</Subsystem>\r\n' +
    '   <TerminalId>stbank.ibank</TerminalId>\r\n' +
    '</BS_Request>\r\n', {}, response => true, message => new InvalidPreferencesError('bad request'), true)
  const response = await xml2js.parseStringPromise(rawResponse, { mergeAttrs: true })
  const result = response?.BS_Response
  console.assert(!result?.Error && result?.GetProducts?.length === 1, 'Unexpected Statusbank product response', { productType })
  return result.GetProducts[0].Product || []
}

async function fetchProductTypes (sid) {
  const rawResponse = await fetchApi(BASE_URL,
    '<BS_Request>\r\n' +
    '   <TerminalTime>' + terminalTime() + '</TerminalTime>\r\n' +
    '   <GetProductTypes GetProducts="Y" GetActions="N" GetBalance="N"/>\r\n' +
    '   <RequestType>GetProductTypes</RequestType>\r\n' +
    '   <Session SID="' + sid + '"/>\r\n' +
    '   <Subsystem>ClientAuth</Subsystem>\r\n' +
    '   <TerminalId>stbank.ibank</TerminalId>\r\n' +
    '</BS_Request>\r\n', {}, response => true, message => new InvalidPreferencesError('bad request'), true)
  const response = await xml2js.parseStringPromise(rawResponse, { mergeAttrs: true })
  const result = response?.BS_Response
  console.assert(!result?.Error && result?.GetProductTypes?.length === 1, 'Unexpected Statusbank product response')
  return result.GetProductTypes[0].ProductType || []
}

function buildLinkedCardByAccountId (products) {
  const linkedCardByAccountId = new Map()
  for (const product of products) {
    if (product.ProductType?.[0] === 'ACCOUNT' && product.LinkedProductType?.[0] === 'MS') {
      const accountId = product.Id?.[0]
      const cardId = product.LinkedProductId?.[0]
      if (accountId && cardId) {
        linkedCardByAccountId.set(accountId, cardId)
      }
    } else if (product.ProductType?.[0] === 'MS' && product.LinkedProductType?.[0] === 'ACCOUNT') {
      const accountId = product.LinkedProductId?.[0]
      const cardId = product.Id?.[0]
      if (accountId && cardId) {
        linkedCardByAccountId.set(accountId, cardId)
      }
    }
  }
  return linkedCardByAccountId
}

export function createDateIntervals (fromDate, toDate) {
  const firstDate = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate())
  const lastDate = new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate(), 23, 59, 59, 999)
  return commonCreateDateIntervals({
    fromDate: firstDate,
    toDate: lastDate,
    addIntervalToDate: date => {
      const intervalEnd = new Date(date)
      intervalEnd.setDate(intervalEnd.getDate() + 30)
      intervalEnd.setHours(23, 59, 59, 999)
      return intervalEnd
    },
    gapMs: 1
  })
}

function transactionDate (date) {
  return String(('0' + date.getDate()).slice(-2) + '.' + ('0' + (date.getMonth() + 1)).slice(-2) + '.' + String(date.getFullYear()))
}

async function getTransactions (accountId, fromDate, toDate, sid) {
  return await fetchApi(BASE_URL,
    '<BS_Request>\r\n' +
    '   <ExecuteAction Id="' + accountId + '">\r\n' +
    '      <Parameter Id="DateFrom">' + fromDate + '</Parameter>\r\n' +
    '      <Parameter Id="DateTo">' + toDate + '</Parameter>\r\n' +
    '      <Parameter Id="B735$OpenNewWindow">N</Parameter>\r\n' +
    '   </ExecuteAction>\r\n' +
    '   <RequestType>ExecuteAction</RequestType>\r\n' +
    '   <Session SID="' + sid + '"/>\r\n' +
    '   <TerminalId>stbank.ibank</TerminalId>\r\n' +
    '   <TerminalTime>' + terminalTime() + '</TerminalTime>\r\n' +
    '   <Subsystem>ClientAuth</Subsystem>\r\n' +
    '</BS_Request>\r\n', {}, response => true, message => new InvalidPreferencesError('bad request'))
}

export async function fetchFullTransactions (sid, account, fromDate, toDate = new Date()) {
  console.log('>>> Загрузка списка транзакций...')
  toDate = toDate || new Date()
  toDate.setDate(toDate.getDate())

  const dates = createDateIntervals(fromDate, toDate)
  const results = []
  // Fetch sequentially because the bank may reuse the same statement URL
  // for different date ranges. Parallel requests would race for the same
  // file and some intervals would be lost.
  for (const date of dates) {
    let response = await getTransactions(account.transactionsAccId, transactionDate(date[0]), transactionDate(date[1]), sid)
    if (typeof response === 'string') {
      const [day, month, year] = response.split('.').map(Number)
      const lastAvailableDay = new Date(year, month - 1, day)
      console.assert(lastAvailableDay.getFullYear() === year && lastAvailableDay.getMonth() === month - 1 &&
        lastAvailableDay.getDate() === day, 'Invalid statement end date')
      if (lastAvailableDay < date[0]) break
      response = await getTransactions(account.transactionsAccId, transactionDate(date[0]), response, sid)
      console.assert(typeof response !== 'string', 'Bank rejected the adjusted statement interval')
    }
    if (!response) {
      continue
    }
    const { MailId: mailId, URL: url, Message: message } = response.BS_Response.ExecuteAction
    if (message) {
      if (message.includes('в системе не зарегистрировано операций по карточке')) {
        continue
      }
      throw new Error(`Unexpected statement response: ${message}`)
    }
    if (url) {
      const urlResponse = await fetch(url)
      results.push(urlResponse.body)
    } else if (mailId) {
      const mailResponse = await fetchApi(BASE_URL,
        '<BS_Request>\r\n' +
        '   <MailAttachment Id="' + mailId + '" No="0"/>\r\n' +
        '   <RequestType>MailAttachment</RequestType>\r\n' +
        '   <Session SID="' + sid + '"/>\r\n' +
        '   <TerminalId>stbank.ibank</TerminalId>\r\n' +
        '   <TerminalTime>' + terminalTime() + '</TerminalTime>\r\n' +
        '   <Subsystem>ClientAuth</Subsystem>\r\n' +
        '   <TerminalCapabilities>\r\n' +
        '       <LongParameter>Y</LongParameter>\r\n' +
        '       <ScreenWidth>99</ScreenWidth>\r\n' +
        '       <AnyAmount>Y</AnyAmount>\r\n' +
        '       <BooleanParameter>Y</BooleanParameter>\r\n' +
        '       <CheckWidth>39</CheckWidth>\r\n' +
        '       <InputDataSources>\r\n' +
        '           <InputDataSource>Lookup</InputDataSource>\r\n' +
        '       </InputDataSources>\r\n' +
        '   </TerminalCapabilities>\r\n' +
        '</BS_Request>\r\n', {}, response => true, message => new InvalidPreferencesError('bad request'))
      results.push(mailResponse.BS_Response.MailAttachment.Attachment.Body)
    } else {
      throw new Error('Statement response contains neither MailId nor URL')
    }
  }

  return results
}

export function parseTransactions (htmls) {
  const transactions = flatMap(htmls, html => parseFullTransactionsHtml(html))
  console.log(`>>> Загружено ${transactions.length} операций.`)
  return transactions
}

export function parseAccountTransactions (htmls) {
  const transactions = flatMap(htmls, html => parseAccountTransactionsHtml(html))
  console.log(`>>> Загружено ${transactions.length} операций.`)
  return transactions
}

function parseStatementAmount (text) {
  const value = text.trim()
  console.assert(/^[+-]?\d+(?:\s\d{3})*(?:[.,]\d+)?$/.test(value), 'Invalid Statusbank statement amount')
  return Number(value.replace(/\s/g, '').replace(',', '.'))
}

export function parseFullTransactionsHtml (html) {
  const $ = cheerio.load(html)
  const tdObjects = $('div[class="head"]').toArray()
  if (tdObjects.length < 2) {
    return []
  }
  const productNumber = $(tdObjects[0]).text().match(/(?:\d{4,}\*+\d{4}|\d{8,})/)
  const card = productNumber ? productNumber[0] : null
  let counter = 0
  let i = 0
  const data = []
  flatMap($('table[class="table-schet"] tr').toArray().slice(1), tr => {
    if (tr.children.length >= 9) { // Значит это операция, а не просто форматирование
      for (const td of tr.children) {
        if (td.children && td.children[0] && td.children[0].type === 'text') {
          if (counter === 9) {
            counter = 0
            i++
          }
          if (counter === 0) {
            data[i] = {
              cardNum: card,
              date: null,
              description: null,
              type: null,
              amountReal: null,
              currencyReal: null,
              amount: null,
              currency: null,
              place: null,
              authCode: null,
              mcc: null
            }
          }
          switch (counter) {
            case 0:
              data[i].date = td.children[0].data
              break
            case 2:
              data[i].type = td.children[0].data
              break
            case 5: {
              const original = td.children[0].data.trim().match(/^(.+)\s+([A-Z]{3})$/)
              console.assert(original !== null, 'Invalid Statusbank statement amount and currency')
              data[i].amountReal = parseStatementAmount(original[1])
              data[i].currencyReal = original[2]
              break
            }
            case 4:
              data[i].amount = parseStatementAmount(td.children[0].data)
              break
            case 3:
              data[i].currency = td.children[0].data
              break
            case 6:
              data[i].place = td.children[0].data.trim()
              break
            case 7:
              data[i].authCode = td.children[0].data
              break
            case 8:
              data[i].mcc = td.children[0].data?.match(/\d{4}/) ? td.children[0].data : null
              break
          }
          counter++
        }
      }
    }
  })
  return data
}

export function parseAccountTransactionsHtml (html) {
  const $ = cheerio.load(html)
  return $('table[class="table-schet"] tbody tr').toArray().map(row => {
    const cells = $(row).find('td').toArray().map(cell => $(cell).text().replace(/\s+/g, ' ').trim())
    if (cells.length < 6) {
      return null
    }
    const amount = Number.parseFloat(cells[4].replace(/\s/g, '').replace(',', '.'))
    if (!cells[1] || !cells[2] || !cells[3] || isNaN(amount)) {
      return null
    }
    return {
      cardNum: null,
      date: cells[1],
      reflectedDate: cells[0],
      description: cells[2],
      type: cells[2],
      amountReal: amount,
      currencyReal: cells[3],
      amount,
      currency: cells[3],
      place: cells[2],
      authCode: null,
      mcc: null,
      statementType: 'account'
    }
  }).filter(Boolean)
}

// Экспорт последних операций по карточке

export async function fetchLatestOperations (sid, account) {
  console.log('>>> Загрузка списка операций...')
  const response = await fetchApi(BASE_URL,
    '<BS_Request>\r\n' +
    '   <ExecuteAction Id="' + account.latestTrID + '">\r\n' +
    '     <Parameter Id="WSIG:OpenNewWindow">N</Parameter>\r\n' +
    '   </ExecuteAction>\r\n' +
    '   <RequestType>ExecuteAction</RequestType>\r\n' +
    '   <Session SID="' + sid + '"/>\r\n' +
    '   <TerminalId>stbank.ibank</TerminalId>\r\n' +
    '   <TerminalTime>' + terminalTime() + '</TerminalTime>\r\n' +
    '   <Subsystem>ClientAuth</Subsystem>\r\n' +
    '</BS_Request>\r\n', {}, response => true, message => new InvalidPreferencesError('bad request'))
  if (!response) {
    return null
  }

  const { MailId: mailId, URL: url, Message: message } = response.BS_Response.ExecuteAction
  if (message) {
    throw new Error(`Unexpected latest operations response: ${message}`)
  }
  if (url) {
    const urlResponse = await fetch(url)
    return urlResponse.body
  }
  if (mailId) {
    const mailResponse = await fetchApi(BASE_URL,
      '<BS_Request>\r\n' +
      '   <MailAttachment Id="' + mailId + '" No="0"/>\r\n' +
      '   <RequestType>MailAttachment</RequestType>\r\n' +
      '   <Session SID="' + sid + '"/>\r\n' +
      '   <TerminalId>stbank.ibank</TerminalId>\r\n' +
      '   <TerminalTime>' + terminalTime() + '</TerminalTime>\r\n' +
      '   <Subsystem>ClientAuth</Subsystem>\r\n' +
      '   <TerminalCapabilities>\r\n' +
      '       <LongParameter>Y</LongParameter>\r\n' +
      '       <ScreenWidth>99</ScreenWidth>\r\n' +
      '       <AnyAmount>Y</AnyAmount>\r\n' +
      '       <BooleanParameter>Y</BooleanParameter>\r\n' +
      '       <CheckWidth>39</CheckWidth>\r\n' +
      '       <InputDataSources>\r\n' +
      '           <InputDataSource>Lookup</InputDataSource>\r\n' +
      '       </InputDataSources>\r\n' +
      '   </TerminalCapabilities>\r\n' +
      '</BS_Request>\r\n', {}, response => true, message => new InvalidPreferencesError('bad request'))
    return mailResponse.BS_Response.MailAttachment.Attachment.Body
  }
  throw new Error('Latest operations response contains neither MailId nor URL')
}

export function parseLatestOperations (html, fromDate) {
  const transactions = parseLatestOperationsHtml(html)

  // Для внутренних переводов возможны дублирующиеся записи про перевод:
  // Перевод (списание) или Перевод (зачисление) и просто Перевод.
  const detailedTransfers = new Set(transactions
    .filter(transaction => transaction.type === 'Перевод (списание)' || transaction.type === 'Перевод (зачисление)')
    .map(getLatestTransactionKey))
  const deduplicated = transactions.filter(transaction =>
    transaction.type !== 'Перевод' ||
    !detailedTransfers.has(getLatestTransactionKey(transaction))
  )

  const filtered = deduplicated
    .filter((transaction) => transaction.amountReal !== 0)
    // Rows without an authorization code are unsuccessful attempts
    .filter((transaction) => transaction.authCode !== null)
    .filter((transaction) => {
      const [day, month, year] = transaction.date.match(/(\d{2}).(\d{2}).(\d{4})/).slice(1)
      return (new Date(`${year}-${month}-${day}`) > fromDate)
    })

  console.log(`>>> Загружено ${filtered.length} операций.`)
  return filtered
}

export function parseLatestOperationsHtml (html) {
  const $ = cheerio.load(html)
  const head = $('p[style="margin-right:auto;text-align:center;"]').toArray()[0]
  if (head.children.length < 3) {
    return []
  }
  const info = head.children[1]
  if (info.children.length < 3) {
    return []
  }
  const card = info.children[2].data.split(' ')[2]
  const data = []
  const internetPayments = new Map()
  const arrTrans = $('table.section_1').toArray()[0].children.filter((tableRow) => { return tableRow.name === 'tbody' })
  for (const arrTran of arrTrans) {
    const row = arrTran.children[0]
    const arrTranChildrens = row.children
    if (arrTranChildrens.length >= 7) { // Значит это операция, а не просто форматирование
      const child = $(row).find('td').toArray()
      const cancellation = $(child[1]).text().trim()
      const date = $(child[0]).text().trim()
      const type = $(child[2]).text().trim()
      const isAuthorization = type === 'BLOKIROVKA V INTERNET'
      if (cancellation && !(isAuthorization && cancellation === 'да')) continue
      const amountText = $(child[3]).text().trim()
      const amountRealMatch = amountText.match(/^([-\d\s,]+)\s([A-Z]+)$/)
      if (!amountRealMatch) {
        // authorization or card checks with empty amount and 0 as the currency
        if (/^0,00\s+0$/.test(amountText)) {
          continue
        }
        throw new Error(`unexpected receipt amount: ${amountText}`)
      }
      const amountReal = parseStatementAmount(amountRealMatch[1])
      const currencyReal = amountRealMatch[2]
      const place = $(child[6]).text().trim()
      const authCode = $(child[4]).text().trim() || null
      if (!date || !type || !currencyReal || !place || isNaN(amountReal)) {
        throw new Error('unexpected receipt')
      }
      const dataTran = {
        cardNum: card,
        date,
        description: null,
        type,
        amountReal,
        currencyReal,
        amount: null,
        currency: null,
        place,
        authCode,
        mcc: null
      }
      if (isAuthorization) dataTran.hold = true
      const reference = $(child[5]).text().trim()
      if ((isAuthorization || type === 'RASCHET V INTERNET') && reference && authCode) {
        const key = [reference, authCode, amountReal, currencyReal, place].join('|')
        const group = internetPayments.get(key) || []
        group.push({ row: dataTran, cancelled: Boolean(cancellation) })
        internetPayments.set(key, group)
      }
      if (!cancellation) data.push(dataTran)
    }
  }

  // The RRN links the authorization to its settlement or cancellation even when
  // timestamps differ. A second attempt at the same merchant has its own RRN.
  const excluded = new Set()
  for (const group of internetPayments.values()) {
    if (group.length !== 2) continue
    const authorization = group.find(item => item.row.hold && !item.cancelled)
    const resolution = group.find(item => item.cancelled || item.row.type === 'RASCHET V INTERNET')
    if (!authorization || !resolution) continue
    if (resolution.cancelled) {
      excluded.add(authorization.row)
    } else {
      authorization.row.hold = false
      excluded.add(resolution.row)
    }
  }
  return data.filter(row => !excluded.has(row))
}

function getLatestTransactionKey (transaction) {
  return [
    transaction.date,
    transaction.amountReal,
    transaction.currencyReal,
    transaction.authCode
  ].join('|')
}
