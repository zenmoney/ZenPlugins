import fetchMock from 'fetch-mock'
import { ZPAPIError } from '../../../errors'
const { fetchTransactions, getDeviceToken }: { fetchTransactions: (auth: object, product: object) => Promise<unknown>, getDeviceToken: (auth: object) => Promise<unknown> } = jest.requireActual('../api')
const { fetchAccounts }: { fetchAccounts: (auth: object) => Promise<unknown> } = jest.requireActual('../api')
const { installFetchMockDeveloperFriendlyFallback }: { installFetchMockDeveloperFriendlyFallback: (mock: typeof fetchMock) => void } = jest.requireActual('../../../testUtils')

installFetchMockDeveloperFriendlyFallback(fetchMock)
const url = 'https://superapp.sensebank.com.ua/mob/history/card/getall?productId=card-id'
const auth = { accessToken: 'saved-token' }
const product = { productType: 'CARD', productId: 'card-id' }

beforeEach(() => { Object.assign(global, { ZenMoney: { features: {}, device: { manufacturer: 'Test', model: 'Device' } } }) })

describe('Sense API response failures', () => {
  it.each([
    { status: 403, body: '' },
    { status: 503, body: { code: 'fail.general.error' } },
    { status: 200, body: { code: 'unknown.protocol.state' } },
    { status: 200, body: { code: 'access.unauthenticated' } }
  ])('keeps an unexpected history response reportable: %j', async response => {
    fetchMock.getOnce(url, response)
    const error = await fetchTransactions(auth, product).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect(error instanceof Error ? error.message : null).toMatch(/Unexpected Sense API response/)
    expect(error instanceof Error ? error.message : null).toContain(String(response.status))
    expect(auth.accessToken).toBe('saved-token')
  })

  it('preserves the original transport failure', async () => {
    const error = new Error('Connection error')
    fetchMock.getOnce(url, { throws: error })
    await expect(fetchTransactions(auth, product)).rejects.toBe(error)
  })

  it('retries a successful non-JSON loading response and then returns the real token', async () => {
    const tokenUrl = 'https://superapp.sensebank.com.ua/mob/device/token'
    fetchMock.postOnce(tokenUrl, { status: 200, body: '<html>loading</html>' })
    fetchMock.postOnce(tokenUrl, { status: 200, body: { code: 'OK', payload: { deviceToken: 'replacement-token' } } }, { overwriteRoutes: false })
    await expect(getDeviceToken({ device: { fingerPrint: 'test-fingerprint' } })).resolves.toBe('replacement-token')
    expect((fetchMock.calls() as unknown as { matched: unknown[] }).matched).toHaveLength(2)
  })
})

describe('Sense product loading', () => {
  // Build 168, reports 276085 and 275102. Project the list and details onto the
  // product identity consumed at the API boundary, with a replacement card ID.
  const base = 'https://superapp.sensebank.com.ua/mob'
  const lists = ['deposit', 'card', 'cardSME', 'credit', 'account'].map(type => `${base}/shortcuts/${type}`)
  const cards = `${base}/shortcuts/card`
  const details = `${base}/card/product/details?productId=card-id`
  const empty = { code: 'OK', message: 'Success', payload: { shortcuts: [] } }
  const listed = { code: 'OK', message: 'Success', payload: { shortcuts: [{ product }] } }
  const loaded = { code: 'OK', message: 'Success', payload: { product } }

  it('keeps an empty product graph reportable after one complete reload', async () => {
    for (const url of lists) fetchMock.get(url, empty)
    await expect(fetchAccounts(auth)).rejects.toThrow('Sense returned no products')
    for (const url of lists) expect(fetchMock.calls(url)).toHaveLength(2)
    expect(fetchMock.calls(details)).toHaveLength(0)
  })

  it('[model] loads card details when the second listing contains the card', async () => {
    // Combine the empty response and a successful card response from different syncs.
    for (const url of lists) fetchMock.getOnce(url, empty)
    for (const url of lists) fetchMock.getOnce(url, url === cards ? listed : empty, { overwriteRoutes: false })
    fetchMock.get(details, loaded)
    await expect(fetchAccounts(auth)).resolves.toEqual([{ product }])
    for (const url of lists) expect(fetchMock.calls(url)).toHaveLength(2)
    expect(fetchMock.calls(details)).toHaveLength(1)
  })

  // Observed HTTP 200 card detail errors from 274611 and 275989.
  it.each(['error.data.request', 'fail.general.error'])('retries only the failed detail and preserves a repeated %s', async code => {
    for (const url of lists) fetchMock.get(url, url === cards ? listed : empty)
    fetchMock.get(details, { code, message: null, payload: null })
    await expect(fetchAccounts(auth)).rejects.toThrow(code)
    for (const url of lists) expect(fetchMock.calls(url)).toHaveLength(1)
    expect(fetchMock.calls(details)).toHaveLength(2)
  })
})
