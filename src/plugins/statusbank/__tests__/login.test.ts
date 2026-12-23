import fetchMock from 'fetch-mock'
import { TemporaryUnavailableError, ZPAPIError } from '../../../errors'
// @ts-expect-error Legacy JavaScript entry point.
import * as plugin from '../index'
// @ts-expect-error Legacy JavaScript API.
import * as api from '../api'

const { scrape } = plugin as { scrape: (options: { preferences: { login: string, password: string }, fromDate: Date }) => Promise<unknown> }
const { login, fetchAccounts } = api as {
  login: (username: string, password: string) => Promise<string>
  fetchAccounts: (session: string) => Promise<unknown>
}
const url = 'https://stb24.by/api/sou/admin/xml'

afterEach(() => {
  fetchMock.restore()
  jest.restoreAllMocks()
})

// mail_inbound 278135. The SID is already present while a ClientMSG is awaiting a response.
// [model] Reduced XML, session and action identifiers replaced.
test('stops before product requests when the bank requires a login action', async () => {
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  fetchMock.post(url, '<BS_Response><Login><SID>secret-sid</SID>' +
    '<Action Id="secret-action" Type="ClientMSG" Name="КРОК уже в СтатусБанке!" FullName="Сообщение:" Options="1">' +
    '<Buttons><Button Name="Продолжить" Default="Y">OK</Button></Buttons></Action></Login></BS_Response>')
  const error: unknown = await scrape({
    preferences: { login: 'secret-login', password: 'secret-password' },
    fromDate: new Date('2026-12-03')
  }).catch((error: unknown) => error)
  expect(error).toBeInstanceOf(Error)
  expect(error).not.toBeInstanceOf(ZPAPIError)
  expect(String(error)).toContain('Statusbank login requires a client message acknowledgement')
  expect(fetchMock.calls(url)).toHaveLength(1)
  expect(JSON.stringify(debug.mock.calls)).not.toContain('secret-')
})

// mail_inbound 278569. Normal login response reduced to the session field.
test('returns the original SID when login is complete', async () => {
  fetchMock.post(url, '<BS_Response><Login><SID>model-session</SID></Login></BS_Response>')
  await expect(login('model-login', 'model-password')).resolves.toBe('model-session')
})

// mail_inbound 278135. Error body reduced to the bank error line.
test('does not convert a failed product request into an empty account list', async () => {
  fetchMock.post(url, '<BS_Response><Error><ErrorLine>Процедура входа не завершена</ErrorLine></Error></BS_Response>')
  await expect(fetchAccounts('model-session')).rejects.toThrow('Unexpected Statusbank product response')
})

// mail_inbound 287078, build 83. Reduced product responses keep the third
// card's complete action list for Group$MS$4. Other products are irrelevant.
// [model] Stop at the statement transport boundary, before any history can be read.
test('requests the card statement without submitting an unavailable latest-operations action', async () => {
  const submitted: string[] = []
  fetchMock.post(url, (_url, options) => {
    const xml = String(options?.body)
    if (xml.includes('<GetProducts ProductType="MS"')) {
      return '<BS_Response><GetProducts><Product>' +
        '<Action Id="10000001-55da50-ms-110001-group-ms-4-1" Type="Group$MS$4">' +
        '<Parameter Id="SubActionId"><Lookup><Item Name="Выписка по карте">13485</Item></Lookup></Parameter>' +
        '</Action></Product></GetProducts></BS_Response>'
    }
    if (xml.includes('<GetProducts ProductType="ACCOUNT"')) return '<BS_Response><GetProducts/></BS_Response>'
    if (xml.includes('<GetProductTypes ')) return '<BS_Response><GetProductTypes/></BS_Response>'
    submitted.push(xml)
    return { throws: new Error('model statement transport failure') }
  })

  await expect(fetchAccounts('model-session')).rejects.toBeInstanceOf(TemporaryUnavailableError)
  expect(submitted.length).toBeGreaterThan(0)
  expect(submitted.every(xml => xml.includes('<![CDATA[13485]]>'))).toBe(true)
})
