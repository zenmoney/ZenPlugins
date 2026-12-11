import cheerio from 'cheerio'
import { flatMap } from 'lodash'
import { createDateIntervals as commonCreateDateIntervals } from '../../common/dateUtils'
import { fetch, fetchJson } from '../../common/network'
import { sanitize } from '../../common/sanitize'
import { generateRandomString } from '../../common/utils'
import { parseXml } from '../../common/xmlUtils'
import { BankMessageError, InvalidLoginOrPasswordError, InvalidPreferencesError, TemporaryError } from '../../errors'

const BASE_URL = 'https://mobapp-frontend.bgpb.by/'
const TERMINAL_ID = 41742962
const APP_VERSION = '1.8.2'
const DEVICE_PLATFORM = 'Android 11'
const PUSH_HISTORY_ENDPOINT = `push-history/api/android_${APP_VERSION}/v2/getHistory`
const HISTORY_BASE_PATH = 'history/client/2/1/'
const HISTORY_CONFIG_ENDPOINT = `${HISTORY_BASE_PATH}getConfig`
const HISTORY_EXT_OPERATIONS_ENDPOINT = `${HISTORY_BASE_PATH}ext-operations`

const SOU_ADMIN_ENDPOINT = 'sou2/xml_online.admin'
const SOU_REQUEST_ENDPOINT = 'sou2/xml_online.request'
const statementAuthorizationQueues = new WeakMap()
const TERMINAL_CAPABILITIES_XML =
  '   <TerminalCapabilities>\r\n' +
  '       <LongParameter>Y</LongParameter>\r\n' +
  '       <ScreenWidth>99</ScreenWidth>\r\n' +
  '       <AnyAmount>Y</AnyAmount>\r\n' +
  '       <BooleanParameter>Y</BooleanParameter>\r\n' +
  '       <CheckWidth>39</CheckWidth>\r\n' +
  '       <InputDataSources>\r\n' +
  '           <InputDataSource>Lookup</InputDataSource>\r\n' +
  '       </InputDataSources>\r\n' +
  '   </TerminalCapabilities>\r\n'

export function generateBoundary () {
  return generateRandomString(8) + '-' + generateRandomString(4) + '-' + generateRandomString(4) + '-' + generateRandomString(4) + '-' + generateRandomString(12)
}

export function terminalTime () {
  const now = new Date()
  return String(now.getFullYear()) + ('0' + (now.getMonth() + 1)).slice(-2) + ('0' + now.getDate()).slice(-2) + ('0' + now.getHours()).slice(-2) + ('0' + now.getMinutes()).slice(-2) + ('0' + now.getSeconds()).slice(-2)
}

function buildTerminalInfoXml () {
  return `   <TerminalId Version="${APP_VERSION}">${TERMINAL_ID}</TerminalId>\r\n` +
    '   <TerminalTime>' + terminalTime() + '</TerminalTime>\r\n'
}

function escapeXmlValue (value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function buildSessionXml (sid, deviceAuthorization = null) {
  if (!deviceAuthorization) {
    return '   <Session IpAddress="10.0.2.15" Prolong="Y" SID="' + escapeXmlValue(sid) + '"/>\r\n'
  }
  return '   <Session IpAddress="10.0.2.15" Prolong="Y" SID="' + escapeXmlValue(sid) + '">\r\n' +
    '      <Parameter Id="DeviceNo">' + escapeXmlValue(deviceAuthorization.deviceNo) + '</Parameter>\r\n' +
    '      <Parameter Id="Password">' + escapeXmlValue(deviceAuthorization.otp) + '</Parameter>\r\n' +
    '   </Session>\r\n'
}

function sanitizeBgpbRequestLogBody (body) {
  if (typeof body === 'string') {
    return body
      .replace(/\bSID="([^"]*)"/gi, (_match, value) => `SID="${sanitize(value, true)}"`)
      .replace(/\b(xfad|ActivationPwd|DerivationOTP|DerivationSign)="([^"]*)"/gi, (_match, name, value) => `${name}="${sanitize(value, true)}"`)
      .replace(/(<Parameter\s+Id="(?:Login|Password)"[^>]*>)([^<]*)(<\/Parameter>)/gi, (_match, openTag, value, closeTag) => {
        return `${openTag}${sanitize(value, true)}${closeTag}`
      })
      .replace(/<Parameter\b[^>]*>/gi, parameter => {
        if (!/\sId\s*=\s*"(?:PhoneInfo|EmailInfo)"/.test(parameter)) {
          return parameter
        }
        return parameter.replace(/(\sHint\s*=\s*")([^"]*)(")/g, (_match, prefix, value, suffix) => {
          return `${prefix}${sanitize(value, true)}${suffix}`
        })
      })
      .replace(/(<(?:xfad|ActivationPwd|DerivationOTP|DerivationSign)>)([^<]*)(<\/(?:xfad|ActivationPwd|DerivationOTP|DerivationSign)>)/gi, (_match, openTag, value, closeTag) => {
        return `${openTag}${sanitize(value, true)}${closeTag}`
      })
  }
  if (Array.isArray(body)) {
    return body.map(sanitizeBgpbRequestLogBody)
  }
  if (body && typeof body === 'object') {
    return Object.fromEntries(Object.entries(body).map(([key, value]) => [
      key,
      /^(sid|sessionId)$/i.test(key) ? sanitize(value, true) : sanitizeBgpbRequestLogBody(value)
    ]))
  }
  return body
}

function mergeSanitizeLogMask (defaults, mask) {
  if (mask === undefined) {
    return defaults
  }
  if (mask === true || typeof mask === 'function') {
    return mask
  }
  if (mask && typeof mask === 'object') {
    const mergedMask = {
      ...defaults,
      ...mask
    }
    if (defaults.headers && mask.headers && typeof mask.headers === 'object') {
      const headerMask = Object.fromEntries(Object.entries(mask.headers).map(([name, value]) => [name.toLowerCase(), value]))
      mergedMask.headers = { ...headerMask, ...defaults.headers }
    }
    return mergedMask
  }
  return mask
}

function withDefaultSanitizeLogMasks (options) {
  const defaults = {
    headers: {
      authorization: true,
      cookie: true,
      'set-cookie': true
    },
    body: sanitizeBgpbRequestLogBody
  }
  return {
    ...options,
    sanitizeRequestLog: mergeSanitizeLogMask(defaults, options.sanitizeRequestLog),
    sanitizeResponseLog: mergeSanitizeLogMask(defaults, options.sanitizeResponseLog)
  }
}

function buildMailAttachmentRequest (sid, mailId) {
  return '<BS_Request>\r\n' +
    '   <MailAttachment Id="' + mailId + '" No="0"/>\r\n' +
    '   <RequestType>MailAttachment</RequestType>\r\n' +
    buildSessionXml(sid) +
    buildTerminalInfoXml() +
    '   <Subsystem>ClientAuth</Subsystem>\r\n' +
    TERMINAL_CAPABILITIES_XML +
    '</BS_Request>\r\n'
}

async function fetchMailAttachment (sid, mailId) {
  return await fetchApi(SOU_ADMIN_ENDPOINT,
    buildMailAttachmentRequest(sid, mailId),
    {},
    response => true,
    createDeviceTokenError)
}

class DeviceAuthorizationRejectedError extends Error {
  constructor () {
    super('BGPB rejected device-token authorization')
    this.name = 'DeviceAuthorizationRejectedError'
  }
}

function createDeviceTokenError (message) {
  if (message === 'Ответ банка: Ошибка проверки пароля') {
    return new DeviceAuthorizationRejectedError()
  }
  return new Error('Unexpected BGPB device-token authorization error')
}

async function fetchApi (url, xml, options, predicate = () => true, errorFactory = message => new BankMessageError(message)) {
  const boundary = generateBoundary()
  const boundaryStart = '--' + boundary + '\r\n'
  const boundaryLast = '--' + boundary + '--\r\n'

  options = withDefaultSanitizeLogMasks(options)
  options.method = options.method ? options.method : 'POST'
  options.headers = {
    'User-Agent': `DailyFin/${APP_VERSION} (Android; unknownAndroidSDKbuiltforx86; ${DEVICE_PLATFORM})`,
    'Content-Type': 'multipart/form-data; boundary=' + boundary
  }
  options.body = boundaryStart +
    'Content-Disposition: form-data; name="XML"\r\n' +
    'Content-Transfer-Encoding: binary\r\n' +
    'Content-Type: application/xml; charset=UTF-8\r\n' +
    'Content-Length: ' + xml.length + '\r\n\r\n' +
    xml +
    boundaryLast

  const response = await fetch(BASE_URL + url, options)
  if (predicate) {
    validateResponse(response, response => predicate(response), errorFactory)
  }
  const res = parseXml(response.body)

  if (!res || !res.BS_Response) {
    throw new TemporaryError('Ответ банка: получен некорректный ответ сервера')
  }

  const errorDescription = res.BS_Response.Error?.ErrorLine
  if (errorDescription) {
    if (normalizeItems(errorDescription).join(' ') === 'Установленная версия мобильного приложения больше не поддерживается. Для корректной работы необходимо обновить приложение.') {
      throw new Error(`BGPB rejected DailyFin app version ${APP_VERSION} as unsupported`)
    }
    if (errorDescription === 'Ошибка авторизации: Баланс недоступен') {
      return null
    }
    const errorMessage = 'Ответ банка: ' + errorDescription
    throw errorFactory(errorMessage)
  }
  return res
}

async function fetchApiJson (url, options, predicate = () => true, error = (message) => console.assert(false, message)) {
  options = withDefaultSanitizeLogMasks(options)
  const response = await fetchJson(BASE_URL + url, options)
  if (predicate) {
    validateResponse(response, response => predicate(response), error)
  }

  if (response.body.errorCode !== 0) {
    throw new TemporaryError('Ответ банка: ' + response.body)
  }

  return response
}

function validateResponse (response, predicate, error) {
  if (!predicate || !predicate(response)) {
    error('non-successful response')
  }
}

function normalizeItems (item) {
  if (!item) {
    return []
  }
  return Array.isArray(item) ? item.filter(Boolean) : [item]
}

function normalizeProductsResponse (response) {
  if (!response || !response.BS_Response || !response.BS_Response.GetProducts) {
    return []
  }
  return normalizeItems(response.BS_Response.GetProducts.Product)
}

function getAttachmentHtml (attachment) {
  if (!attachment) {
    return ''
  }
  if (typeof attachment === 'string') {
    return attachment
  }
  if (typeof attachment.Body === 'string') {
    return attachment.Body
  }
  const $ = cheerio.load(attachment)
  const root = $().children()[0]
  const body = root && root.children && root.children[0] && root.children[0].Body
  return typeof body === 'string' ? body : ''
}

function parseAmount (amount) {
  if (amount === null || amount === undefined || amount === '') {
    return null
  }
  const normalized = Number.parseFloat(String(amount).replace(',', '.').replace(/\s/g, ''))
  return isNaN(normalized) ? null : normalized
}

function isStatementAction (action) {
  return /operationtxt/i.test(action.Type || '') || /statement/i.test(action.Type || '') || action.Name === 'Выписка'
}

function isConditionsAction (action) {
  return /conditions/i.test(action.Type || '') || action.Name === 'Условия обслуживания'
}

async function fetchProducts (sid, {
  productType,
  getActions = 'N',
  getBalance = 'N',
  includeHidden = 'N',
  getGroupedActions = 'N',
  sortByGroups = 'N'
}) {
  return await fetchApi(SOU_ADMIN_ENDPOINT,
    '<BS_Request>\r\n' +
    `   <GetProducts ProductType="${productType}" GetActions="${getActions}" GetBalance="${getBalance}" IncludeHidden="${includeHidden}" GetGroupedActions="${getGroupedActions}" SortByGroups="${sortByGroups}"/>\r\n` +
    '   <RequestType>GetProducts</RequestType>\r\n' +
    buildSessionXml(sid) +
    buildTerminalInfoXml() +
    '   <Subsystem>ClientAuth</Subsystem>\r\n' +
    '</BS_Request>\r\n', {}, response => true, message => new InvalidPreferencesError(message))
}

export function parseFullTransactionsMail (html) {
  const body = getAttachmentHtml(html)
  const $ = cheerio.load(body)
  const tdObjects = $('table tr td[style="border: none;width:17cm;"]').toArray()
  if (tdObjects.length < 3) {
    return []
  }
  const card = tdObjects[tdObjects.length - 1].children[0].data.split(' ')[7]

  let counter = 0
  let i = 0
  const data = []
  flatMap($('table[class="section_3"] tr').toArray().slice(1), tr => {
    if (tr.children.length >= 12) { // Значит это операция, а не просто форматирование
      for (const td of tr.children) {
        if (td.children && td.children[0] && td.children[0].type === 'text') {
          if (counter === 12) {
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
              data[i].description = td.children[0].data
              break
            case 3:
              data[i].type = td.children[0].data
              break
            case 4:
              data[i].amountReal = td.children[0].data
              break
            case 5:
              data[i].currencyReal = td.children[0].data
              break
            case 6:
              data[i].amount = td.children[0].data
              break
            case 7:
              data[i].currency = td.children[0].data
              break
            case 8:
              data[i].place = td.children[0].data.trim()
              break
            case 9:
              data[i].authCode = td.children[0].data
              break
            case 10:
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

export function parseFullTransactionsMailCardLimit (html) {
  const body = getAttachmentHtml(html)
  const $ = cheerio.load(body)

  let isLimit = false
  let overdraft = null
  flatMap($('table[class="section_1"] tr').toArray().slice(1), tr => {
    if (tr.children.length >= 0) { // Значит это строка, а не просто форматирование
      for (const td of tr.children) {
        if (td.children && td.children[0] && td.children[0].type === 'text') {
          if (isLimit) {
            overdraft = td.children[0].data
            isLimit = false
          }
          if (td.children[0].data === 'Лимит овердрафта:') {
            isLimit = true
          }
        }
      }
    }
  })
  return overdraft
}

export function parseConditionsMail (html) {
  const body = getAttachmentHtml(html)
  const $ = cheerio.load(body)

  let isNumber = false
  let accountNumber = null
  flatMap($('table[class="mytd"] tr').toArray().slice(1), tr => {
    if (tr.children.length >= 0) { // Значит это строка, а не просто форматирование
      for (const td of tr.children) {
        if (td.children && td.children[0] && td.children[0].type === 'text') {
          if (isNumber) {
            accountNumber = td.children[0].data
            isNumber = false
          }
          if (td.children[0].data === 'Номер счета') {
            isNumber = true
          }
        }
      }
    }
  })
  return accountNumber
}

export function parseDepositTransactionsMail (html) {
  const body = getAttachmentHtml(html)
  const $ = cheerio.load(body)
  const table = $('table').toArray().find(node => {
    const headers = $(node).find('tr').first().find('td,th').toArray().map(cell => $(cell).text().replace(/\s+/g, ' ').trim())
    return ['Дата', 'Операция', 'Приход', 'Расход', 'Остаток', 'Валюта'].every(header => headers.includes(header))
  })

  if (!table) {
    return []
  }

  return $(table).find('tr').toArray().slice(1).map(row => {
    const cells = $(row).find('td').toArray().map(cell => $(cell).text().replace(/\s+/g, ' ').trim())
    if (cells.length !== 6) {
      return null
    }

    const [date, description, income, outcome, balance, currency] = cells
    if (!/\d{2}\.\d{2}\.\d{4}/.test(date) ||
      /Входящий остаток|Обороты за период|Исходящий остаток/i.test(description)) {
      return null
    }

    return {
      statementType: 'deposit',
      date,
      description,
      income,
      outcome,
      balance,
      currency
    }
  }).filter(Boolean)
}

export async function login (login, password) {
  const res = await fetchApi(SOU_ADMIN_ENDPOINT,
    '<BS_Request>\r\n' +
    '   <Login Biometric="N" IpAddress="10.0.2.15" Type="PWD">\r\n' +
    '      <Parameter Id="Login">' + login + '</Parameter>\r\n' +
    '      <Parameter Id="Password">' + password + '</Parameter>\r\n' +
    '      <Parameter Id="DevicePlatform">' + DEVICE_PLATFORM + '</Parameter>\r\n' +
    '      <Parameter Id="AppVersion">' + APP_VERSION + '</Parameter>\r\n' +
    '   </Login>\r\n' +
    '   <RequestType>Login</RequestType>\r\n' +
    buildTerminalInfoXml() +
    '   <Subsystem>ClientAuth</Subsystem>\r\n' +
    '</BS_Request>\r\n', { sanitizeRequestLog: { body: true } }, response => true, message => new InvalidLoginOrPasswordError('Неверный логин или пароль'))
  if (res.BS_Response.Login && res.BS_Response.Login.SID) {
    return res.BS_Response.Login.SID
  }

  return null
}

/**
 * Opens the device-bound DailyFin session used by protected account actions.
 */
export async function loginDeviceToken (deviceNo, otp) {
  const res = await fetchApi(SOU_ADMIN_ENDPOINT,
    '<BS_Request>\r\n' +
    '   <Login Biometric="N" IpAddress="10.0.2.15" Type="BS_TOKEN_EMBEDDED">\r\n' +
    '      <Parameter Id="Password">' + escapeXmlValue(otp) + '</Parameter>\r\n' +
    '      <Parameter Id="DeviceNo">' + escapeXmlValue(deviceNo) + '</Parameter>\r\n' +
    '      <Parameter Id="DevicePlatform">' + DEVICE_PLATFORM + '</Parameter>\r\n' +
    '      <Parameter Id="AppVersion">' + APP_VERSION + '</Parameter>\r\n' +
    '   </Login>\r\n' +
    '   <RequestType>Login</RequestType>\r\n' +
    buildTerminalInfoXml() +
    '   <Subsystem>ClientAuth</Subsystem>\r\n' +
    '</BS_Request>\r\n', { sanitizeRequestLog: { body: true } }, response => true, createDeviceTokenError)
  const sid = res.BS_Response.Login?.SID
  console.assert(typeof sid === 'string' && sid.length > 0, 'BGPB device-token login did not return a session')
  return sid
}

/**
 * Closes the password session before the app switches to device-token login.
 */
export async function logoff (sid) {
  await fetchApi(SOU_ADMIN_ENDPOINT,
    '<BS_Request>\r\n' +
    '   <Logoff>' + escapeXmlValue(sid) + '</Logoff>\r\n' +
    '   <RequestType>Logoff</RequestType>\r\n' +
    buildSessionXml(sid) +
    buildTerminalInfoXml() +
    '   <Subsystem>ClientAuth</Subsystem>\r\n' +
    '</BS_Request>\r\n', { sanitizeRequestLog: { body: true } }, response => true, message => new TemporaryError(message))
}

/**
 * Registers a DailyFin-compatible device and returns the server activation payload.
 */
export async function registerDeviceToken (sid, identity, nonce) {
  const response = await fetchApi(SOU_ADMIN_ENDPOINT,
    '<BS_Request>\r\n' +
    buildTerminalInfoXml() +
    '   <RequestType>Registration</RequestType>\r\n' +
    buildSessionXml(sid) +
    '   <Subsystem>BSToken</Subsystem>\r\n' +
    '   <Registration>\r\n' +
    '      <Nonce>' + escapeXmlValue(nonce) + '</Nonce>\r\n' +
    '      <Model>' + escapeXmlValue(identity.registrationModel) + '</Model>\r\n' +
    '      <Platform>Android</Platform>\r\n' +
    '      <Version>' + APP_VERSION + '</Version>\r\n' +
    '      <DeviceId>' + escapeXmlValue(identity.registrationDeviceId) + '</DeviceId>\r\n' +
    '   </Registration>\r\n' +
    '</BS_Request>\r\n', {}, response => true, message => new TemporaryError(message))

  const registration = response?.BS_Response?.Registration
  const deviceNo = registration?.Id ?? registration?.id
  const xfad = registration?.xfad ?? registration?.Xfad
  const activationPassword = registration?.ActivationPwd ?? registration?.activationPwd ?? ''
  if (deviceNo === null || deviceNo === undefined || !/^\d+$/.test(String(deviceNo)) || typeof xfad !== 'string') {
    throw new TemporaryError('Ответ банка: не получены данные регистрации устройства')
  }
  return {
    deviceNo: String(deviceNo),
    xfad,
    activationPassword: String(activationPassword || '')
  }
}

/**
 * Completes DailyFin-compatible device activation with the locally derived code.
 */
export async function activateDeviceToken (sid, deviceNo, derivationOtp) {
  await fetchApi(SOU_ADMIN_ENDPOINT,
    '<BS_Request>\r\n' +
    buildTerminalInfoXml() +
    '   <RequestType>Activation</RequestType>\r\n' +
    buildSessionXml(sid) +
    '   <Subsystem>BSToken</Subsystem>\r\n' +
    '   <Activation>\r\n' +
    '      <Id>' + escapeXmlValue(deviceNo) + '</Id>\r\n' +
    '      <DerivationOTP>' + escapeXmlValue(derivationOtp) + '</DerivationOTP>\r\n' +
    '   </Activation>\r\n' +
    '</BS_Request>\r\n', {}, response => true, message => new TemporaryError(message))
}

export async function fetchAccounts (sid) {
  console.log('>>> Загрузка списка счетов...')
  const [cards, deposits] = await Promise.all([
    fetchProducts(sid, {
      productType: 'MS',
      getActions: 'Y',
      getGroupedActions: 'Y',
      sortByGroups: 'Y'
    }),
    fetchProducts(sid, {
      productType: 'DEPOSIT',
      getActions: 'Y',
      getBalance: 'Y',
      getGroupedActions: 'Y',
      sortByGroups: 'Y'
    })
  ])

  return normalizeProductsResponse(cards).concat(normalizeProductsResponse(deposits))
}

export async function fetchBalance (sid, account) {
  console.log('>>> Загрузка баланса для ' + account.title)

  if (account.productType === 'DEPOSIT') {
    return parseAmount(account.balance) || 0
  }

  const res = await fetchApi(SOU_REQUEST_ENDPOINT,
    '<BS_Request>\r\n' +
    '   <Balance Currency="' + account.currencyCode + '"/>\r\n' +
    '   <RequestType>Balance</RequestType>\r\n' +
    buildSessionXml(sid) +
    buildTerminalInfoXml() +
    '   <ClientId IdType="' + account.productType + '">' + account.cardNumber + '</ClientId>\r\n' +
    TERMINAL_CAPABILITIES_XML +
    '</BS_Request>\r\n', {}, response => true, message => new InvalidPreferencesError('bad request'))
  if (res === null) {
    return null
  }
  if (res.BS_Response.Balance && res.BS_Response.Balance.Amount) {
    return Number.parseFloat(res.BS_Response.Balance.Amount.replace(/,/g, '.'))
  }
  return 0
}

export async function fetchTransactionsAccId (sid, account) {
  console.log('>>> Загрузка id аккаунта для транзакций для ' + account.title)

  if (account.transactionsAccId || account.conditionsAccId) {
    return {
      transactionsAccId: account.transactionsAccId || null,
      conditionsAccId: account.conditionsAccId || null
    }
  }

  const res = await fetchApi(SOU_ADMIN_ENDPOINT,
    '<BS_Request>\r\n' +
    '   <GetActions ProductId="' + account.productId + '"/>\r\n' +
    '   <RequestType>GetActions</RequestType>\r\n' +
    buildSessionXml(sid) +
    buildTerminalInfoXml() +
    '   <Subsystem>ClientAuth</Subsystem>\r\n' +
    '</BS_Request>\r\n', {}, response => true, message => new InvalidPreferencesError('bad request'))
  if (res.BS_Response.GetActions && res.BS_Response.GetActions.Action) {
    const actions = normalizeItems(res.BS_Response.GetActions.Action)
    const resp = {
      transactionsAccId: null,
      conditionsAccId: null
    }
    for (let i = 0; i < actions.length; i++) {
      if (!resp.transactionsAccId && isStatementAction(actions[i])) {
        resp.transactionsAccId = actions[i].Id
      } else if (!resp.conditionsAccId && isConditionsAction(actions[i])) {
        resp.conditionsAccId = actions[i].Id
      }
    }
    return resp
  }
  return null
}

export async function fetchAccountConditions (sid, account) {
  console.log('>>> Загрузка условий обслуживания для ' + account.title)

  const response = await fetchApi(SOU_ADMIN_ENDPOINT,
    '<BS_Request>\r\n' +
    '<ExecuteAction Id="' + account.conditionsAccId + '"/>\r\n' +
    '<RequestType>ExecuteAction</RequestType>\r\n' +
    buildSessionXml(sid) +
    buildTerminalInfoXml() +
    '<Subsystem>ClientAuth</Subsystem>\r\n' +
    '</BS_Request>', {}, response => true, message => new InvalidPreferencesError('bad request'))
  const mailID = response.BS_Response.ExecuteAction.MailId

  const mail = await fetchMailAttachment(sid, mailID)
  const data = mail.BS_Response.MailAttachment.Attachment
  return parseConditionsMail(data)
}

export function createDateIntervals (fromDate, toDate) {
  const interval = 31 * 24 * 60 * 60 * 1000 // 31 days interval for fetching data
  const gapMs = 1
  return commonCreateDateIntervals({
    fromDate,
    toDate,
    addIntervalToDate: date => new Date(date.getTime() + interval - gapMs),
    gapMs
  })
}

function transactionDate (date) {
  return String(date.getDate() + '.' + ('0' + (date.getMonth() + 1)).slice(-2) + '.' + String(date.getFullYear()))
}

function padNumber (value) {
  return String(value).padStart(2, '0')
}

function formatHistoryDate (date, endOfDay = false) {
  const historyDate = new Date(date)
  if (endOfDay) {
    historyDate.setHours(23, 59, 59, 0)
  } else {
    historyDate.setHours(0, 0, 0, 0)
  }
  return `${historyDate.getFullYear()}-${padNumber(historyDate.getMonth() + 1)}-${padNumber(historyDate.getDate())}T${padNumber(historyDate.getHours())}:${padNumber(historyDate.getMinutes())}:${padNumber(historyDate.getSeconds())}+0300`
}

function parseHistoryConfigDate (value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null
  }
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

function clampHistoryFromDate (fromDate, toDate, historyConfig) {
  const effectiveToDate = new Date(toDate)
  const clampedDates = [new Date(fromDate)]
  const minDate = parseHistoryConfigDate(historyConfig?.minDate)
  if (minDate) {
    clampedDates.push(minDate)
  }
  const extOperationsHistoryInDays = Number(historyConfig?.extOperationsHistoryInDays)
  if (Number.isFinite(extOperationsHistoryInDays) && extOperationsHistoryInDays > 0) {
    const extHistoryStartDate = new Date(effectiveToDate)
    extHistoryStartDate.setDate(extHistoryStartDate.getDate() - (extOperationsHistoryInDays - 1))
    clampedDates.push(extHistoryStartDate)
  }
  return new Date(Math.max(...clampedDates.map(date => date.getTime())))
}

async function fetchHistoryConfig () {
  return (await fetchApiJson(HISTORY_CONFIG_ENDPOINT, {
    method: 'GET'
  }, response => response.body && response.body.errorCode === 0 && response.body.config, message => new TemporaryError(message))).body.config
}

async function fetchCardLastTransactions (sid, account, fromDate, toDate, historyConfig) {
  if (!account.bankId) {
    return []
  }
  const effectiveToDate = toDate || new Date()
  const effectiveFromDate = clampHistoryFromDate(fromDate, effectiveToDate, historyConfig)
  if (effectiveFromDate.getTime() > effectiveToDate.getTime()) {
    return []
  }

  const response = await fetchApiJson(HISTORY_EXT_OPERATIONS_ENDPOINT, {
    method: 'POST',
    body: {
      filter: {
        startDate: formatHistoryDate(effectiveFromDate),
        endDate: formatHistoryDate(effectiveToDate, true),
        bankId: String(account.bankId)
      },
      session: {
        sessionId: sid
      },
      page: {
        count: Math.max(Number(historyConfig?.pageSize) || 20, 100)
      }
    }
  }, response => response.body && response.body.errorCode === 0 && response.body.result && Array.isArray(response.body.result.items), message => new TemporaryError(message))

  return response.body.result.items.map(transaction => ({
    ...transaction,
    bankId: String(account.bankId)
  }))
}

async function executeWithStatementAuthorization (getDeviceAuthorization, execute) {
  if (!getDeviceAuthorization) {
    return await execute(null)
  }

  const previous = statementAuthorizationQueues.get(getDeviceAuthorization) || Promise.resolve()
  const result = previous.then(async () => {
    const authorization = await getDeviceAuthorization()
    try {
      return await execute(authorization)
    } catch (error) {
      if (!(error instanceof DeviceAuthorizationRejectedError)) {
        throw error
      }
      const nextAuthorization = await getDeviceAuthorization({ afterOtp: authorization.otp })
      console.assert(nextAuthorization.otp !== authorization.otp, 'BGPB statement retry requires a different device authorization code')
      return await execute(nextAuthorization)
    }
  })
  const completed = result.then(() => {}, () => {})
  statementAuthorizationQueues.set(getDeviceAuthorization, completed)
  try {
    return await result
  } finally {
    if (statementAuthorizationQueues.get(getDeviceAuthorization) === completed) {
      statementAuthorizationQueues.delete(getDeviceAuthorization)
    }
  }
}

export async function fetchFullTransactions (sid, account, fromDate, toDate = new Date(), getDeviceAuthorization = null) {
  console.log('>>> Загрузка списка транзакций...')

  toDate = toDate || new Date()

  const dates = createDateIntervals(fromDate, toDate)
  const mailIDs = []

  for (const date of dates) {
    const response = await executeWithStatementAuthorization(getDeviceAuthorization, async deviceAuthorization => await fetchApi(SOU_ADMIN_ENDPOINT,
      '<BS_Request>\r\n' +
      '   <ExecuteAction Id="' + account.transactionsAccId + '" Button="OK">\r\n' +
      '      <Parameter Id="DateFrom">' + transactionDate(date[0]) + '</Parameter>\r\n' +
      '      <Parameter Id="DateTill">' + transactionDate(date[1]) + '</Parameter>\r\n' +
      '   </ExecuteAction>\r\n' +
      '   <RequestType>ExecuteAction</RequestType>\r\n' +
      buildSessionXml(sid, deviceAuthorization) +
      buildTerminalInfoXml() +
      '   <Subsystem>ClientAuth</Subsystem>\r\n' +
      '</BS_Request>\r\n', {}, response => true, createDeviceTokenError))

    const mailId = response?.BS_Response?.ExecuteAction?.MailId
    if (mailId) {
      mailIDs.push(mailId)
    }
  }

  const mails = []
  for (const mailId of mailIDs) {
    mails.push(await fetchMailAttachment(sid, mailId))
  }

  return mails
}

export function parseTransactionsAndOverdraft (mails, account = null) {
  let overdraft = null
  const transactions = flatMap(mails, mail => {
    const mailObj = typeof mail === 'string' ? parseXml(mail) : mail
    const data = mailObj.BS_Response.MailAttachment.Attachment
    if (account && account.type === 'deposit') {
      return parseDepositTransactionsMail(data)
    }
    overdraft = parseFullTransactionsMailCardLimit(data) || overdraft
    return parseFullTransactionsMail(data)
  })
  console.log(`>>> Загружено ${transactions.length} операций.`)
  return {
    overdraft,
    transactions
  }
}

async function fetchPushHistoryTransactions (sid) {
  return (await fetchApiJson(PUSH_HISTORY_ENDPOINT, {
    method: 'POST',
    body: {
      eventTypes: [
        4,
        8
      ],
      limit: 40,
      offset: 0,
      sessionId: sid
    }
  }, response => response.body && response.body.errorCode === 0 && Array.isArray(response.body.historyRecords), message => new TemporaryError(message))).body.historyRecords
}

export async function fetchLastTransactions (sid, accounts = [], fromDate = new Date(), toDate = new Date()) {
  console.log('>>> Загрузка списка последних транзакций...')
  const cardAccounts = accounts.filter(account => account.type === 'card' && account.bankId)
  if (cardAccounts.length === 0) {
    const transactions = await fetchPushHistoryTransactions(sid)
    console.log(`>>> Загружено ${transactions.length} последних операций.`)
    return transactions
  }

  const historyConfig = await fetchHistoryConfig()
  const transactions = flatMap(await Promise.all(cardAccounts.map(async account => {
    return await fetchCardLastTransactions(sid, account, fromDate, toDate, historyConfig)
  })), item => item)
  console.log(`>>> Загружено ${transactions.length} последних операций через HistoryApi.`)
  return transactions
}
