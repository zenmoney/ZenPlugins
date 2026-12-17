import fetchMock from 'fetch-mock'
import { ZPAPIError } from '../../../errors'

const { fetchTransactions }: {
  fetchTransactions: (auth: { accessToken: string }, product: { id: string }, from: Date) => Promise<unknown[]>
} = jest.requireActual('../api')

// Reports 262520 (build 195) and 262521 contain the same GET for the same account.
// Keep the error envelope and the successful items only. Replace the public account identifier.
const url = 'https://developerhub.alfabank.by:8273/individual/1.0.0/accounts/statement?pageNo=1&pageRowCount=50&dateFrom=2026-11-25T21%3A00%3A00&objectId=30143000AA0210270'
const failure = { status: 500, body: { category: 'API_ERROR', code: 0, message: 'Ошибка вызова метода API' } }
const load = async (): Promise<unknown[]> => await fetchTransactions({ accessToken: 'private-token' }, { id: '30143000AA0210270' }, new Date('2026-11-25T21:00:00Z'))

afterEach(() => {
  fetchMock.restore()
  jest.restoreAllMocks()
})

it('retries the same statement page once without exposing authorization', async () => {
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  fetchMock.getOnce(url, failure)
  fetchMock.getOnce(url, { body: { items: [] } }, { overwriteRoutes: false })
  await expect(load()).resolves.toEqual([])
  expect(fetchMock.calls(url)).toHaveLength(2)
  const logs = JSON.stringify(debug.mock.calls)
  expect(logs).toContain('API_ERROR')
  expect(logs).not.toContain('private-token')
})

it('keeps a persistent statement error reportable', async () => {
  fetchMock.get(url, failure)
  const error = await load().catch((error: unknown) => error)
  expect(error).toBeInstanceOf(Error)
  expect(error).not.toBeInstanceOf(ZPAPIError)
  expect(fetchMock.calls(url)).toHaveLength(2)
})
