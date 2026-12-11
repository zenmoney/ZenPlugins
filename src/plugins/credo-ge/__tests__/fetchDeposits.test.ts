import fetchMock from 'fetch-mock'
import { TemporaryError, ZPAPIError } from '../../../errors'
import { fetchDeposits } from '../fetchApi'

const url = 'https://mobileapp.mycredo.ge/graphql'
const session = { auth: { accessToken: 'model-token' } }

afterEach(() => { fetchMock.restore() })

it('reports the wait specified by the gateway when the deposit query times out', async () => {
  // Gateway classification fields from report 250475, build 65, for the deposits query.
  fetchMock.post(url, { status: 504, body: { error_name: 'origin_gateway_timeout', retryable: true, retry_after: 120 } })
  const failure: unknown = await fetchDeposits(session).catch(error => error)
  expect(failure).toBeInstanceOf(TemporaryError)
  expect((failure as Error).message).toContain('120 seconds')
})

it('keeps an unclassified HTTP failure reportable [model]', async () => {
  // Inject an HTTP failure with an empty JSON object at the transport boundary.
  fetchMock.post(url, { status: 504, body: {} })
  const failure: unknown = await fetchDeposits(session).catch(error => error)
  expect(failure).toBeInstanceOf(Error)
  expect(failure).not.toBeInstanceOf(ZPAPIError)
  expect((failure as Error).message).toContain('504')
})
