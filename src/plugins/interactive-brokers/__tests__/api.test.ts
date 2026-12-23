import fetchMock from 'fetch-mock'
import { InvalidPreferencesError, TemporaryError, ZPAPIError } from '../../../errors'
import { getString } from '../../../types/get'

jest.mock('../../../common/utils', () => ({
  ...jest.requireActual<object>('../../../common/utils'),
  delay: jest.fn(async () => {})
}))

const { requestFlexXML } = jest.requireActual<typeof import('../api')>('../api')

// mail_inbound 159728, build 16. Both full response bodies; public-safe identity
// replacements and a dummy retrieval reference preserve the recorded formats.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const fixture = require('../__fixtures__/csv-report-159728.json') as { sendRequest: string, statement: string }
const url = 'https://gdcdyn.interactivebrokers.com/Universal/servlet/FlexStatementService'
afterEach(() => { fetchMock.restore(); jest.restoreAllMocks() })

it('explains the recorded CSV query setting and protects request/response logs', async () => {
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  fetchMock.post(`${url}.SendRequest`, { body: fixture.sendRequest, headers: { 'set-cookie': 'JSESSIONID=fixture-cookie' } })
    .post(`${url}.GetStatement`, fixture.statement)
  const error: unknown = await requestFlexXML('fixture-flex-token', '1671304').catch((error: unknown) => error)
  expect(error).toBeInstanceOf(InvalidPreferencesError)
  expect((error as Error).message).toContain('XML')
  const logs = JSON.stringify(debug.mock.calls)
  expect(logs).not.toContain('fixture-flex-token')
  expect(logs).not.toContain('fixture-cookie')
  expect(logs).not.toContain('fixture-reference')
  expect(logs).not.toContain('John Example')
  expect(logs).toContain('Ending Balance')
  expect(logs).toContain('283')
  expect(logs).toContain('CurrencyPrimary')
  const request = debug.mock.calls.find(([event]) => event === 'request')?.[1]
  expect(getString(request, 'body')).toContain('q=1671304')
})

it('[model] leaves an unexpected transport error reportable', async () => {
  // A failed request has no report to interpret and must propagate unchanged.
  const failure = new Error('transport failed')
  fetchMock.post(`${url}.SendRequest`, { throws: failure })
  const error: unknown = await requestFlexXML('fixture-token', '1671304').catch((error: unknown) => error)
  expect(error).toBe(failure)
  expect(error).not.toBeInstanceOf(ZPAPIError)
})

// mail_inbound 285659, build 24. Reduced to the SendRequest rejection.
it('directs the user to replace an expired Flex token before requesting the statement', async () => {
  fetchMock.post(`${url}.SendRequest`, `<FlexStatementResponse>
<Status>Fail</Status>
<ErrorCode>1012</ErrorCode>
<ErrorMessage>Token has expired.</ErrorMessage>
</FlexStatementResponse>`)
  const error: unknown = await requestFlexXML('fixture-token', '1671304').catch((error: unknown) => error)
  expect(error).toBeInstanceOf(InvalidPreferencesError)
  expect(error).toHaveProperty('message', 'Your Flex token has expired. Generate a new Flex Web Service Token in Interactive Brokers and update it in the connection settings.')
  expect(fetchMock.called(`${url}.GetStatement`)).toBe(false)
})

// mail_inbound 285370, build 24. The warning only applies to GetStatement.
const pending = `<FlexStatementResponse>
<Status>Warn</Status>
<ErrorCode>1019</ErrorCode>
<ErrorMessage>Statement generation in progress. Please try again shortly.</ErrorMessage>
</FlexStatementResponse>`

it('polls the same report reference while the broker is preparing it', async () => {
  // Successful GetStatement from 249958, build 23, reduced to the XML envelope.
  const xml = '<FlexQueryResponse></FlexQueryResponse>'
  let attempts = 0
  fetchMock.post(`${url}.SendRequest`, fixture.sendRequest)
    .post(`${url}.GetStatement`, () => ++attempts === 1 ? pending : xml)
  await expect(requestFlexXML('fixture-token', '1671304')).resolves.toBe(xml)
  expect(fetchMock.calls(`${url}.SendRequest`)).toHaveLength(1)
  const requests = fetchMock.calls(`${url}.GetStatement`)
  expect(requests).toHaveLength(2)
  expect(requests[0][1]?.body).toContain('q=fixture-reference')
  expect(requests[1][1]?.body).toEqual(requests[0][1]?.body)
})

it('stops polling an unfinished report and suggests a later sync', async () => {
  fetchMock.post(`${url}.SendRequest`, fixture.sendRequest)
    .post(`${url}.GetStatement`, pending)
  const error: unknown = await requestFlexXML('fixture-token', '1671304').catch((error: unknown) => error)
  expect(error).toBeInstanceOf(TemporaryError)
  expect(error).toHaveProperty('message', 'Interactive Brokers is still preparing your Flex report. Please sync again shortly.')
  expect(fetchMock.calls(`${url}.SendRequest`)).toHaveLength(1)
  expect(fetchMock.calls(`${url}.GetStatement`)).toHaveLength(3)
})
