import { omit, uniqBy } from 'lodash'
import { ui } from '../../common/ui'
import { InvalidOtpCodeError, InvalidPreferencesError, TemporaryError, UserInteractionError } from '../../errors'
import get, { getArray, getOptArray, getOptString, getString } from '../../types/get'
import {
  fetchCardBalance,
  fetchChargingSessionsPage,
  fetchCodeRequest,
  fetchCodeValidation,
  fetchMalankaProvision,
  fetchOrdersPage,
  fetchPaymentCards,
  isCustomerParameter,
  SessionRejectedError
} from './fetchApi'
import { Auth, MAX_SESSION_DELAY_MS, Preferences, Wallet, WalletHistory } from './models'

const ORDERS_PAGE_SIZE = 50
const SESSIONS_PAGE_SIZE = 100
const MAX_PAGES = 100

export function parseSavedAuth (value: unknown): Auth | undefined {
  const token = getOptString(value, 'token')
  return token !== undefined && token !== '' ? { token } : undefined
}

/** International form of the number; local Belarusian forms `80 29 …` and `29 …` are accepted too. */
export function parsePhone (value: string): string {
  const digits = value.replace(/\D/g, '')
  if (value.trim().startsWith('+')) {
    if (digits.startsWith('375') ? digits.length === 12 : /^\d{8,15}$/.test(digits)) {
      return `+${digits}`
    }
  } else if (/^375\d{9}$/.test(digits)) {
    return `+${digits}`
  } else if (/^\d{9}$/.test(digits)) {
    return `+375${digits}`
  } else if (/^80\d{9}$/.test(digits)) {
    return `+375${digits.slice(2)}`
  }
  throw new InvalidPreferencesError('Проверьте номер телефона в настройках подключения. Пример: +375291234567.')
}

/** The web client treats any truthy value of these response fields as a set flag. */
function isFlagSet (body: unknown, key: string): boolean {
  return Boolean(get(body, key))
}

function getToken (body: unknown): string | undefined {
  const token = getOptString(body, 'token')
  return token === '' ? undefined : token
}

async function readSmsCode (phone: string): Promise<number> {
  const code = (await ui.readLine(`Введите код из SMS, отправленного на номер ${phone}`, { inputType: 'number' }))?.trim() ?? ''
  if (!/^\d{4}$/.test(code)) {
    throw new InvalidOtpCodeError('Нужен код из 4 цифр. Запустите синхронизацию ещё раз, чтобы получить новое SMS.')
  }
  return Number(code)
}

export async function login (preferences: Preferences, isInBackground: boolean): Promise<Auth> {
  const phone = parsePhone(preferences.phone)
  if (isInBackground) {
    // The next request sends an SMS.
    throw new UserInteractionError()
  }

  const challenge = await fetchCodeRequest(phone)
  const challengeToken = getToken(challenge.body)
  console.assert(challenge.ok && isFlagSet(challenge.body, 'isSuccess') && challengeToken !== undefined, 'Belorusneft did not send the SMS code', {
    status: challenge.status,
    isSuccess: get(challenge.body, 'isSuccess'),
    hasToken: challengeToken !== undefined
  })
  // The application registers a new customer when neither flag is set.
  if (get(challenge.body, 'isPhoneReg') !== true && get(challenge.body, 'isEmailReg') !== true) {
    throw new InvalidPreferencesError('Этот номер не зарегистрирован в приложении «АЗС + Malanka». Проверьте номер в настройках подключения.')
  }

  const validation = await fetchCodeValidation(challengeToken as string, phone, await readSmsCode(phone))
  console.assert(validation.ok, 'Belorusneft SMS code validation failed', { status: validation.status })
  if (isFlagSet(validation.body, 'isExpired')) {
    throw new InvalidOtpCodeError('Код из SMS истёк. Запустите синхронизацию ещё раз, чтобы получить новый.')
  }
  if (isFlagSet(validation.body, 'isLimitExceeded')) {
    throw new TemporaryError('Превышен лимит попыток ввода кода. Запустите синхронизацию позже, чтобы получить новое SMS.')
  }
  if (get(validation.body, 'isSuccess') === false) {
    throw new InvalidOtpCodeError('Неверный код из SMS. Запустите синхронизацию ещё раз, чтобы получить новый.')
  }
  const token = getToken(validation.body)
  console.assert(isFlagSet(validation.body, 'isSuccess') && token !== undefined, 'Belorusneft login returned no session token', {
    isSuccess: get(validation.body, 'isSuccess'),
    hasToken: token !== undefined
  })
  return { token: token as string }
}

/**
 * Run `work` with the saved token, or log in when there is none. A saved token rejected with
 * HTTP 401 is replaced once by a new login; every new token is persisted before `work` runs.
 */
export async function withSession<T> (
  { preferences, savedAuth, isInBackground, persistAuth }: {
    preferences: Preferences
    savedAuth: Auth | undefined
    isInBackground: boolean
    persistAuth: (auth: Auth) => void
  },
  work: (auth: Auth) => Promise<T>
): Promise<T> {
  if (savedAuth !== undefined) {
    try {
      return await work(savedAuth)
    } catch (error) {
      if (!(error instanceof SessionRejectedError)) {
        throw error
      }
    }
    console.log('Belorusneft rejected the saved token, logging in again')
  }
  const auth = await login(preferences, isInBackground)
  persistAuth(auth)
  // The application ignores a failure here too; a missing link shows up when sessions are loaded.
  const provision = await fetchMalankaProvision(auth.token)
  if (!provision.ok) {
    console.log('Malanka did not confirm the user link', { status: provision.status })
  }
  return await work(auth)
}

export async function fetchWallet ({ token }: Auth): Promise<Wallet> {
  const cards = await fetchPaymentCards(token)
  console.assert(Array.isArray(cards), 'Belorusneft payment cards must be an array', { type: typeof cards })
  const types = (cards as unknown[]).map(card => getOptString(card, 'type'))
  console.assert(types.filter(type => type === 'Balance').length === 1, 'Belorusneft customer must have exactly one wallet', { types })
  const card = (cards as unknown[])[types.indexOf('Balance')]
  return { card, balance: await fetchCardBalance(token, getString(card, 'id')) }
}

function getOrderTime (order: unknown): number {
  const time = new Date(getString(order, 'dateTime')).getTime()
  console.assert(!Number.isNaN(time), 'Invalid Belorusneft order time', { id: get(order, 'id') })
  return time
}

/** Conversion does not need the customer's personal data, and its assertions may log a whole record. */
function withoutCustomerData (order: unknown): object {
  return {
    ...omit(order as object, ['accountFirstName', 'accountLastName', 'paymentCardTokenId', 'car']),
    parameters: (getOptArray(order, 'parameters') ?? []).filter(parameter => !isCustomerParameter(parameter))
  }
}

async function fetchOrders (token: string, fromDate: Date, toDate: Date | undefined): Promise<unknown[]> {
  const orders: unknown[] = []
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const content = getArray(await fetchOrdersPage(token, page, ORDERS_PAGE_SIZE), 'data').map(withoutCustomerData)
    orders.push(...content)
    if (content.length < ORDERS_PAGE_SIZE || getOrderTime(content[content.length - 1]) < fromDate.getTime()) {
      // An order created between two requests shifts the pages and repeats a record.
      return uniqBy(orders, 'id').filter(order => {
        const time = getOrderTime(order)
        return time >= fromDate.getTime() && (toDate === undefined || time <= toDate.getTime())
      })
    }
  }
  throw new Error(`Belorusneft orders exceeded ${MAX_PAGES} pages`)
}

async function fetchSessions (token: string, fromDate: Date, toDate: Date): Promise<unknown[]> {
  const sessions: unknown[] = []
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const content = await fetchChargingSessionsPage(token, page, SESSIONS_PAGE_SIZE, fromDate, toDate)
    console.assert(Array.isArray(content), 'Malanka charging sessions must be an array', { type: typeof content })
    sessions.push(...content as unknown[])
    if ((content as unknown[]).length < SESSIONS_PAGE_SIZE) {
      return sessions
    }
  }
  throw new Error(`Malanka charging sessions exceeded ${MAX_PAGES} pages`)
}

export async function fetchWalletHistory ({ token }: Auth, fromDate: Date, toDate?: Date): Promise<WalletHistory> {
  const orders = await fetchOrders(token, fromDate, toDate)
  // Only the charging service knows the stations; customers who never charge may be unknown to it.
  const hasCharging = orders.some(order => get(order, 'processType') === 'GoodsEvc')
  if (!hasCharging) {
    return { orders, chargingSessions: [] }
  }
  // The sessions request needs an explicit end, and a session starts later than its order.
  const lastStart = toDate === undefined ? Date.now() : Math.min(Date.now(), toDate.getTime() + MAX_SESSION_DELAY_MS)
  return { orders, chargingSessions: await fetchSessions(token, fromDate, new Date(lastStart)) }
}
