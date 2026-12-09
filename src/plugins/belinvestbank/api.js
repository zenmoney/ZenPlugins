import { defaultsDeep, flatMap, pick } from 'lodash'
import { stringify } from 'querystring'
import { createDateIntervals as commonCreateDateIntervals } from '../../common/dateUtils'
import { fetchJson } from '../../common/network'
import { InvalidOtpCodeError, InvalidPreferencesError, TemporaryError } from '../../errors'
import { APP_VERSION, BANK_CERT, getOrCreateDeviceFingerprint, mobileHeaders } from './fingerprint'

const LOGIN_API = 'https://login.belinvestbank.by/app_api'
const IBANK_API = 'https://ibank.belinvestbank.by/app_api'
const MOBILE_API = 'https://ibank.belinvestbank.by/simple/mobile-api/v1'
// cards/history advertises this limit as values.maxPeriodDays.
const HISTORY_PERIOD_DAYS = 90

function extractPhpSessionId (response) {
  if (!response.headers) return null
  const setCookie = response.headers['set-cookie']
  if (!setCookie) return null
  const matches = setCookie.match(/PHPSESSID=([^;,\s]+)/g)
  if (!matches) return null
  for (let i = matches.length - 1; i >= 0; i--) {
    const val = matches[i].replace('PHPSESSID=', '')
    if (val !== 'deleted') return val
  }
  return null
}

function extractAuthTokenCookies (response) {
  if (!response.headers) return ''
  const setCookie = response.headers['set-cookie']
  if (!setCookie) return ''
  const parts = []
  const authMatch = setCookie.match(/auth_token=([^;,\s]+)/)
  if (authMatch && authMatch[1] !== 'deleted') parts.push(`auth_token=${authMatch[1]}`)
  const sessionMatch = setCookie.match(/session_type=([^;,\s]+)/)
  if (sessionMatch && sessionMatch[1] !== 'deleted') parts.push(`session_type=${sessionMatch[1]}`)
  return parts.length ? parts.join('; ') + ';' : ''
}

function buildMobileApiOptions (fp, options) {
  return defaultsDeep(
    options,
    {
      headers: mobileHeaders(fp, options?.headers?.Cookie),
      sanitizeRequestLog: {
        headers: { Cookie: true, 'zp-cookie': true },
        body: { password: true }
      },
      sanitizeResponseLog: { headers: { 'set-cookie': true } },
      stringify
    }
  )
}

async function fetchApiJson (url, options, predicate = () => true, error = (message) => console.assert(false, message)) {
  const fp = getOrCreateDeviceFingerprint()
  options = buildMobileApiOptions(fp, options)

  const response = await fetchJson(url, options)
  if (predicate) {
    validateResponse(response, response => predicate(response), error)
  }

  if (response.body && response.body.status && (response.body.status === 'ER' || response.body.status === 'SE') && response.body.message && !response.body.isNeedConfirmSessionKey) {
    const errorDescription = response.body.message
    const errorMessage = 'Ответ банка: ' + errorDescription
    if (errorDescription.indexOf('введены неверно') >= 0) { throw new InvalidPreferencesError(errorMessage) }
    console.assert(false, 'unexpected response', response)
  }

  return response
}

function logAccountList (body) {
  if (!body?.values || body.status !== 'OK') return body

  const { cards } = body.values
  return {
    ...body,
    values: {
      cards: Array.isArray(cards)
        ? cards.map(card => ({
          ...pick(card, ['id', 'msCardId', 'finalName', 'currency', 'balance', 'freeAmt', 'availableAmt', 'overdraftAmt', 'isCredit', 'isOverdraft']),
          cardSuffix: typeof card?.num === 'string' ? card.num.slice(-4) : undefined
        }))
        : cards
    }
  }
}

function logHistory (body) {
  if (!body?.values || body.status !== 'OK') return body

  const { cards } = body.values
  return {
    ...body,
    values: {
      ...pick(body.values, ['cardId', 'dateFrom', 'dateTo', 'maxPeriodDays', 'history', 'summaryData']),
      cards: Array.isArray(cards) ? cards.map(card => pick(card, ['msCardId'])) : cards
    }
  }
}

function validateResponse (response, predicate, error) {
  if (!predicate || !predicate(response)) {
    error('non-successful response')
  }
}

async function tryBindDevice (fp, sessionCookies) {
  try {
    const statusRes = await fetchJson(MOBILE_API + '/mobile/checkDeviceStatus', {
      method: 'GET',
      headers: mobileHeaders(fp, sessionCookies),
      sanitizeResponseLog: { headers: { 'set-cookie': true } }
    })
    if (statusRes.body?.objects?.deviceStatus === 1) return // Already bound

    // Request binding — triggers SMS
    await fetchJson(MOBILE_API + '/mobile/setDevice', {
      method: 'POST',
      headers: mobileHeaders(fp, sessionCookies),
      body: { deviceId: fp.deviceId },
      stringify,
      sanitizeResponseLog: { headers: { 'set-cookie': true } }
    })

    const bindCode = await ZenMoney.readLine(
      'Введите код из СМС для привязки устройства (для входа без SMS в будущем)',
      {
        time: 120000,
        inputType: 'number'
      }
    )
    if (!bindCode || !bindCode.trim()) return

    await fetchJson(MOBILE_API + '/mobile/setDevice', {
      method: 'POST',
      headers: mobileHeaders(fp, sessionCookies),
      body: {
        deviceId: fp.deviceId,
        code: bindCode.trim()
      },
      stringify,
      sanitizeResponseLog: { headers: { 'set-cookie': true } }
    })
    ZenMoney.setData('deviceBound', true)
    ZenMoney.saveData()
  } catch (e) {
    console.log('Device binding skipped:', e.message)
  }
}

export async function loginAndFetchAccounts (login, password) {
  if (ZenMoney.trustCertificates) {
    ZenMoney.trustCertificates([BANK_CERT])
  }

  const fp = getOrCreateDeviceFingerprint()
  let recoveredIbankSessionId = null

  // Try reusing saved session
  const savedCookies = ZenMoney.getData('sessionCookies', null)
  if (savedCookies) {
    let response
    try {
      response = await requestAccounts(fp, savedCookies)
    } catch (_error) {
      // Reauthenticate when the saved session cannot be reused.
    }
    if (response) {
      recoveredIbankSessionId = extractPhpSessionId(response)
      if (response.ok && response.body?.status === 'OK') {
        return { sessionCookies: savedCookies, cards: readCards(response) }
      }
    }
    ZenMoney.setData('sessionCookies', null)
  }

  // Step 1: Pre-login to ibank — establish PHPSESSID
  const preLoginRes = await fetchApiJson(IBANK_API, {
    method: 'POST',
    body: {
      section: 'info',
      method: 'isApprovedVersionApp',
      versionApp: APP_VERSION
    }
  }, () => true, () => null)
  const ibankSessionId = extractPhpSessionId(preLoginRes) || recoveredIbankSessionId
  if (!ibankSessionId) throw new TemporaryError('Не удалось получить сессию ibank')

  // Step 2: Sign in via mobile API
  const signinRes = await fetchJson(LOGIN_API, {
    method: 'POST',
    headers: mobileHeaders(fp),
    body: {
      section: 'account',
      method: 'signin',
      login,
      password,
      deviceId: fp.deviceId,
      versionApp: APP_VERSION,
      deviceName: fp.deviceName,
      os: 'Android',
      AndroidVersion: fp.androidVersion,
      device_token: fp.fcmToken,
      device_token_type: 'ANDROID',
      typeSessionKey: '0'
    },
    stringify,
    sanitizeRequestLog: {
      headers: { Cookie: true },
      body: {
        password: true,
        login: true
      }
    },
    sanitizeResponseLog: { headers: { 'set-cookie': true } }
  })

  let loginSessionId = extractPhpSessionId(signinRes)
  let authCode = null
  let loginCompleted = false
  let authTokenStr = extractAuthTokenCookies(signinRes)
  let needSms = false

  if (signinRes.body.status === 'OK') {
    authCode = signinRes.body.values?.authCode
    loginCompleted = signinRes.body.values?.loginCompleted === true
    if (!loginCompleted || !authCode) needSms = true
  } else if (signinRes.body.status === 'ER' || signinRes.body.status === 'SE') {
    if (signinRes.body.isNeedConfirmSessionKey === '1') {
      // Session conflict — close old session and retry
      const closeRes = await fetchJson(LOGIN_API, {
        method: 'POST',
        headers: mobileHeaders(fp, loginSessionId ? `PHPSESSID=${loginSessionId};` : undefined),
        body: {
          section: 'account',
          method: 'confirmationCloseSession'
        },
        stringify,
        sanitizeRequestLog: { headers: { Cookie: true } },
        sanitizeResponseLog: { headers: { 'set-cookie': true } }
      })
      loginSessionId = extractPhpSessionId(closeRes) || loginSessionId
      authCode = closeRes.body?.values?.authCode
      loginCompleted = closeRes.body?.values?.loginCompleted === true
      authTokenStr = extractAuthTokenCookies(closeRes) || authTokenStr
      if (!loginCompleted || !authCode) needSms = true
    } else {
      const msg = signinRes.body.message || 'Ошибка входа'
      if (msg.indexOf('введены неверно') >= 0) throw new InvalidPreferencesError('Ответ банка: ' + msg)
      throw new TemporaryError('Ответ банка: ' + msg)
    }
  }

  // Step 3: SMS verification (only if device is NOT bound)
  if (needSms) {
    const otpCode = await ZenMoney.readLine('Введите код из СМС для входа в Белинвестбанк', {
      time: 120000,
      inputType: 'number'
    })
    if (!otpCode || !otpCode.trim()) throw new InvalidOtpCodeError()

    const signin2Res = await fetchJson(LOGIN_API, {
      method: 'POST',
      headers: mobileHeaders(fp, loginSessionId ? `PHPSESSID=${loginSessionId};` : undefined),
      body: {
        section: 'account',
        method: 'signin2',
        action: '1',
        key: otpCode.trim(),
        device_token: fp.fcmToken,
        device_token_type: 'ANDROID'
      },
      stringify,
      sanitizeRequestLog: {
        headers: { Cookie: true },
        body: { key: true }
      },
      sanitizeResponseLog: { headers: { 'set-cookie': true } }
    })

    if (signin2Res.body.status !== 'OK') {
      throw new InvalidOtpCodeError()
    }
    authCode = signin2Res.body.values?.authCode
    authTokenStr = extractAuthTokenCookies(signin2Res) || authTokenStr
  }

  if (!authCode) throw new TemporaryError('Не удалось получить код авторизации')

  // Step 4: Auth callback on ibank — bridge login → ibank session
  let ibankCookies = `PHPSESSID=${ibankSessionId};`
  if (authTokenStr) ibankCookies += ' ' + authTokenStr

  const authCallbackRes = await fetchApiJson(IBANK_API, {
    method: 'POST',
    headers: { Cookie: ibankCookies },
    body: {
      section: 'account',
      method: 'authCallback',
      auth_code: authCode
    }
  }, response => response.body?.status === 'OK',
  () => { throw new TemporaryError('Ошибка авторизации через authCallback') })

  const finalSessionId = extractPhpSessionId(authCallbackRes) || ibankSessionId
  const sessionCookies = `PHPSESSID=${finalSessionId};`
  ZenMoney.setData('sessionCookies', sessionCookies)
  ZenMoney.saveData()

  // Step 5: Bind device for future SMS-free logins (only on first SMS login)
  if (needSms && !ZenMoney.getData('deviceBound')) {
    await tryBindDevice(fp, sessionCookies)
  }

  return { sessionCookies, cards: readCards(await requestAccounts(fp, sessionCookies)) }
}

async function requestAccounts (fp, sessionCookies) {
  return await fetchJson(IBANK_API, buildMobileApiOptions(fp, {
    method: 'POST',
    headers: { Cookie: sessionCookies },
    body: {
      section: 'payments',
      method: 'index'
    },
    sanitizeResponseLog: { body: logAccountList }
  }))
}

function readCards (response) {
  const cards = response.body?.values?.cards
  if (!response.ok || response.body?.status !== 'OK' || !Array.isArray(cards)) {
    throw new Error('Unexpected Belinvestbank card list response')
  }
  return cards
}

function formatDate (date) {
  return ('0' + date.getDate()).slice(-2) + '.' + ('0' + (date.getMonth() + 1)).slice(-2) + '.' + date.getFullYear()
}

function getStartOfDay (date) {
  const normalizedDate = new Date(date)
  normalizedDate.setHours(0, 0, 0, 0)
  return normalizedDate
}

function getEndOfDay (date) {
  const normalizedDate = getStartOfDay(date)
  normalizedDate.setDate(normalizedDate.getDate() + 1)
  normalizedDate.setMilliseconds(-1)
  return normalizedDate
}

export function createDateIntervals (fromDate, toDate) {
  const firstDay = getStartOfDay(fromDate)
  const lastDay = getEndOfDay(toDate)
  const gapMs = 1
  return commonCreateDateIntervals({
    fromDate: firstDay,
    toDate: lastDay,
    addIntervalToDate: date => getEndOfDay(new Date(date.getFullYear(), date.getMonth(), date.getDate() + HISTORY_PERIOD_DAYS - 1)),
    gapMs
  })
}

export async function fetchTransactions (sessionCookies, account, fromDate, toDate = new Date()) {
  toDate = toDate || new Date()

  const dates = createDateIntervals(fromDate, toDate)
  const operations = []
  let summaryData = null
  let msCardId = null
  for (const [dateFrom, dateTo] of dates) {
    const startDate = formatDate(dateFrom)
    const endDate = formatDate(dateTo)
    const response = await fetchApiJson(IBANK_API, {
      method: 'POST',
      headers: { Cookie: sessionCookies },
      body: {
        section: 'cards',
        method: 'history',
        cardId: account.id,
        dateFrom: startDate,
        dateTo: endDate
      },
      sanitizeResponseLog: { body: logHistory }
    }, response => response.ok && response.body?.status === 'OK' && response.body.values,
    () => { throw new Error('Unexpected Belinvestbank card history response') })
    const values = response.body.values
    if ((values.dateFrom != null && values.dateFrom !== startDate) || (values.dateTo != null && values.dateTo !== endDate)) {
      throw new Error('Belinvestbank returned card history for a different date range')
    }
    const { history } = values
    if (values.summaryData) summaryData = values.summaryData
    if (!msCardId) {
      const { cards } = values
      if (cards && cards.length > 0 && cards[0].msCardId) msCardId = cards[0].msCardId
    }
    if (history) operations.push(...flatMap(history, op => op))
  }
  return {
    history: operations,
    summaryData,
    msCardId
  }
}

export async function fetchCardBalance (sessionCookies, msCardId) {
  const ibankUrl = 'https://ibank.belinvestbank.by/cards/balance-by-card'
  const response = await fetchApiJson(ibankUrl, {
    method: 'POST',
    headers: { Cookie: sessionCookies },
    body: { msCardId }
  }, () => true, () => null).catch(() => null)
  if (response?.body?.status === 'OK' && response.body.balance != null) {
    return response.body.balance
  }
  return null
}
