import { getArray, getNumber, getOptNumber, getOptString } from '../../types/get'
import {
  fetchAccountHistoryPage,
  fetchChargingSessionsPage,
  fetchPaymentMethods,
  GrantRejectedError,
  SessionRejectedError
} from './fetchApi'
import { Auth } from './models'
import { authorize, isAccessTokenFresh, refreshAuth } from './oauth'

const MAX_PAGES = 100
// The history is requested in 30-day intervals; the web client limits its own filter to 93 days.
const HISTORY_RANGE_MS = 30 * 24 * 60 * 60 * 1000

async function refreshOrAuthorize (auth: Auth, now: () => number): Promise<Auth> {
  try {
    return await refreshAuth(auth, now())
  } catch (error) {
    if (!(error instanceof GrantRejectedError)) {
      throw error
    }
  }
  console.log('BatteryFly rejected the refresh token, starting the interactive login')
  return await authorize(now)
}

/**
 * Run `work` with a valid access token: the saved one, a refreshed one or a new interactive
 * login. Every new token is persisted before `work` runs. A saved access token rejected with
 * HTTP 401 before its expiry is refreshed once.
 */
export async function withAuth<T> (
  savedAuth: Auth | undefined,
  persistAuth: (auth: Auth) => void,
  work: (auth: Auth) => Promise<T>,
  now: () => number = Date.now
): Promise<T> {
  let auth: Auth
  let isSaved = false
  if (savedAuth === undefined) {
    auth = await authorize(now)
    persistAuth(auth)
  } else if (isAccessTokenFresh(savedAuth, now())) {
    auth = savedAuth
    isSaved = true
  } else {
    auth = await refreshOrAuthorize(savedAuth, now)
    persistAuth(auth)
  }

  try {
    return await work(auth)
  } catch (error) {
    if (!(error instanceof SessionRejectedError) || !isSaved) {
      throw error
    }
  }
  console.log('BatteryFly rejected the saved access token before its expiry, refreshing it')
  auth = await refreshOrAuthorize(auth, now)
  persistAuth(auth)
  return await work(auth)
}

export async function fetchWallets (auth: Auth): Promise<unknown> {
  return await fetchPaymentMethods(auth.accessToken)
}

function getDateRanges (fromDate: Date, toDate: Date): Array<{ fromDate: Date, toDate: Date }> {
  const ranges: Array<{ fromDate: Date, toDate: Date }> = []
  for (let start = fromDate.getTime(); start <= toDate.getTime(); start += HISTORY_RANGE_MS) {
    // Records have microseconds, so adjacent ranges share a boundary; repeated items are dropped by id.
    ranges.push({ fromDate: new Date(start), toDate: new Date(Math.min(start + HISTORY_RANGE_MS, toDate.getTime())) })
  }
  return ranges
}

function getItemId (item: unknown): string | undefined {
  return getOptString(item, 'id') ?? getOptNumber(item, 'id')?.toString()
}

/** Load every page of every 30-day range; pages are complete when `totalElements` items arrived, as in the web client. */
async function fetchAllPages (
  fromDate: Date,
  toDate: Date,
  name: string,
  fetchPage: (fromDate: Date, toDate: Date, page: number) => Promise<unknown>
): Promise<unknown[]> {
  const items: unknown[] = []
  const seenIds = new Set<string>()
  for (const range of getDateRanges(fromDate, toDate)) {
    let loaded = 0
    for (let page = 0; ; page += 1) {
      console.assert(page < MAX_PAGES, `BatteryFly ${name} exceeded ${MAX_PAGES} pages`)
      const response = await fetchPage(range.fromDate, range.toDate, page)
      const content = getArray(response, 'content')
      const total = getNumber(response, 'totalElements')
      loaded += content.length
      for (const item of content) {
        const id = getItemId(item)
        console.assert(id !== undefined, `BatteryFly ${name} item has no id`, item)
        if (!seenIds.has(id as string)) {
          seenIds.add(id as string)
          items.push(item)
        }
      }
      if (loaded >= total) {
        break
      }
      console.assert(content.length > 0, `BatteryFly ${name} ended before totalElements`, { page, total, loaded })
    }
  }
  return items
}

export async function fetchPayments (auth: Auth, fromDate: Date, toDate: Date): Promise<unknown[]> {
  return await fetchAllPages(fromDate, toDate, 'account history', async (from, to, page) => await fetchAccountHistoryPage(auth.accessToken, from, to, page))
}

export async function fetchChargingSessions (auth: Auth, fromDate: Date, toDate: Date): Promise<unknown[]> {
  return await fetchAllPages(fromDate, toDate, 'charging sessions', async (from, to, page) => await fetchChargingSessionsPage(auth.accessToken, from, to, page))
}
