import fetchMock from 'fetch-mock'
import { BankMessageError, TemporaryError, UserInteractionError } from '../../../errors'
import { Session } from '../models'

jest.mock('../fetchApi', () => ({
  ...jest.requireActual('../fetchApi'),
  callApi: jest.fn(),
  createClientKeys: jest.fn(() => ({ publicKey: 'client-public-key', privateKey: {} })),
  fetchCaptchaImage: jest.fn()
}))
jest.mock('../../../common/ui', () => ({ ui: { readLine: jest.fn(), alert: jest.fn() } }))
const fetchApi: typeof import('../fetchApi') = jest.requireMock('../fetchApi')
const { ui }: typeof import('../../../common/ui') = jest.requireMock('../../../common/ui')
const { fetchAccounts, fetchDebitCardDetails, fetchTransactions, login }: typeof import('../api') = jest.requireActual('../api')

beforeEach(() => { fetchMock.catch(() => { throw new Error('Unexpected network request') }) })
afterEach(() => {
  fetchMock.restore()
  jest.resetAllMocks()
})

const keys = { publicKey: 'client-public-key', privateKey: Object.create(null) }
const session: Session = { user: '0901234567', browserId: 'aB3dE5gH7j0901234567', clientId: '1234567', accessKey: 'Bearer session-jwt' }

/** A decrypted response with the session token of its `Authorization` header, if any. */
function reply (body: unknown, accessKey: string | null = null): { body: unknown, accessKey: string | null } {
  return { body, accessKey }
}

describe('BIDV SmartBanking login', () => {
  const preferences = { login: '0901234567', password: 'fixture-password' }

  beforeEach(() => {
    jest.mocked(fetchApi.fetchCaptchaImage).mockResolvedValue(new Uint8Array([0x89, 0x50]))
  })

  it('requires the user before any request in background', async () => {
    const persist = jest.fn()
    await expect(login(preferences, { browserId: 'aB3dE5gH7j0901234567', clientId: '1234567' }, persist, true)).rejects.toBeInstanceOf(UserInteractionError)
    expect([persist.mock.calls, jest.mocked(fetchApi.fetchCaptchaImage).mock.calls, jest.mocked(fetchApi.callApi).mock.calls]).toEqual([[], [], []])
  })

  // The first login of 2026-12-09: login (mid 1) answered loginType 15 with a token, and result-cross-login (mid 30)
  // answered 88 until the customer confirmed the login in the app. Both results carried an `Authorization` header;
  // the session token is that header, not the `accessKey` body field. Responses are reduced to consumed fields.
  it('confirms a new browser in the app, persisting its identity before the first poll', async () => {
    const persist = jest.fn()
    jest.mocked(ui.readLine).mockResolvedValueOnce(' Ab12c ')
    jest.mocked(fetchApi.callApi)
      .mockResolvedValueOnce(reply({ code: '00', codeFull: 'INFO-00', crossLoginExpire: '120', loginType: '15', mid: 1, token: 'login-token' }, 'Bearer login-jwt'))
      .mockImplementationOnce(async () => {
        expect(persist).toHaveBeenCalledTimes(1)
        return reply({ code: '88', codeFull: 'CROSS-LOGIN-88', des: 'Please wait for login confirmation from SmartBanking', mid: 30, success: false })
      })
      .mockResolvedValueOnce(reply({ accessKey: 'body-access-key', clientId: '1234567', code: '00', codeFull: 'INFO-00', mid: 30 }, 'Bearer session-jwt'))

    const connection = await login(preferences, undefined, persist, false)

    const browserId = persist.mock.calls[0][0].browserId
    const captchaToken = jest.mocked(fetchApi.fetchCaptchaImage).mock.calls[0][0]
    expect(browserId).toMatch(/^[0-9A-Za-z]{10}0901234567$/)
    expect(captchaToken).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect({
      calls: jest.mocked(fetchApi.callApi).mock.calls.map(([, endpoint, fields, identity]) => [endpoint.path, fields, identity]),
      prompts: jest.mocked(ui.readLine).mock.calls,
      alerts: jest.mocked(ui.alert).mock.calls.length,
      persisted: persist.mock.calls,
      session: connection.session
    }).toEqual({
      calls: [
        ['authensrv/auth/login', { user: '0901234567', pin: 'fixture-password', captchaToken, captchaValue: 'Ab12c' }, { user: '0901234567', browserId: '', clientId: '', accessKey: '' }],
        ['authensrv/auth/result-cross-login', { user: '0901234567', token: 'login-token' }, { user: '0901234567', browserId, clientId: '', accessKey: 'Bearer login-jwt' }],
        ['authensrv/auth/result-cross-login', { user: '0901234567', token: 'login-token' }, { user: '0901234567', browserId, clientId: '', accessKey: 'Bearer login-jwt' }]
      ],
      prompts: [['Nhập mã kiểm tra trong hình', { image: new Uint8Array([0x89, 0x50]) }]],
      alerts: 1,
      persisted: [[{ browserId, clientId: '' }], [{ browserId, clientId: '1234567' }]],
      session: { user: '0901234567', browserId, clientId: '1234567', accessKey: 'Bearer session-jwt' }
    })
  })

  // The repeat login of 2026-12-09 with the stored identity: login (mid 1) answered loginType 1 with the session.
  it('logs in a confirmed browser with the captcha only', async () => {
    const persist = jest.fn()
    jest.mocked(ui.readLine).mockResolvedValueOnce('Ab12c')
    // As observed, the response of a trusted browser has no clientId.
    jest.mocked(fetchApi.callApi).mockResolvedValueOnce(reply({ accessKey: 'body-access-key', code: '00', codeFull: 'INFO-00', loginType: '1', mid: 1 }, 'Bearer session-jwt'))

    const connection = await login(preferences, { browserId: 'aB3dE5gH7j0901234567', clientId: '1234567' }, persist, false)

    expect({
      identity: jest.mocked(fetchApi.callApi).mock.calls.map(([, , , identity]) => identity),
      alerts: jest.mocked(ui.alert).mock.calls.length,
      persisted: persist.mock.calls,
      session: connection.session
    }).toEqual({
      identity: [{ user: '0901234567', browserId: 'aB3dE5gH7j0901234567', clientId: '1234567', accessKey: '' }],
      alerts: 0,
      persisted: [[{ browserId: 'aB3dE5gH7j0901234567', clientId: '1234567' }]],
      session
    })
  })

  it('does not send the identity stored for another phone number', async () => {
    jest.mocked(ui.readLine).mockResolvedValueOnce('Ab12c')
    jest.mocked(fetchApi.callApi).mockResolvedValueOnce(reply({ code: '00', crossLoginExpire: '120', loginType: '15', mid: 1, token: 'login-token' }, 'Bearer login-jwt'))
      .mockResolvedValueOnce(reply({ clientId: '7654321', code: '00', mid: 30 }, 'Bearer session-jwt'))

    await login(preferences, { browserId: 'aB3dE5gH7j0907654321', clientId: '7654321' }, jest.fn(), false)

    expect(jest.mocked(fetchApi.callApi).mock.calls[0][3]).toEqual({ user: '0901234567', browserId: '', clientId: '', accessKey: '' })
  })

  // Codes as observed; a zero expiry stands in for the 120 seconds the customer has to confirm.
  it('[model] stops waiting for the app confirmation when it expires', async () => {
    jest.mocked(ui.readLine).mockResolvedValueOnce('Ab12c')
    jest.mocked(fetchApi.callApi)
      .mockResolvedValueOnce(reply({ code: '00', crossLoginExpire: '0', loginType: '15', mid: 1, token: 'login-token' }, 'Bearer login-jwt'))
      .mockResolvedValue(reply({ code: '88', codeFull: 'CROSS-LOGIN-88', des: 'Please wait for login confirmation from SmartBanking', mid: 30 }))

    await expect(login(preferences, undefined, jest.fn(), false)).rejects.toBeInstanceOf(TemporaryError)
    expect(jest.mocked(fetchApi.callApi).mock.calls.length).toBe(2)
  })
})

describe('BIDV SmartBanking session', () => {
  // Observed on 2026-12-09 when the customer opened the BIDV app during a web session.
  it('reports a session taken over by the app', async () => {
    jest.mocked(fetchApi.callApi).mockResolvedValueOnce(reply({
      code: '98',
      codeFull: 'SESSION-98',
      des: 'Session expired or your account has been logged in another device. Please login again.',
      gzip: false,
      messages: [],
      mid: '0',
      showDes: false,
      success: false
    }))

    await expect(fetchAccounts({ keys, session })).rejects.toBeInstanceOf(BankMessageError)
  })

  // The bank renewed the token in the `Authorization` header of every observed response; the web client sends the
  // latest one. Bodies are reduced to the code.
  it('sends the token renewed by the previous response', async () => {
    const connection = { keys, session: { ...session } }
    jest.mocked(fetchApi.callApi)
      .mockResolvedValueOnce(reply({ code: '00', mid: 10, accList: [] }, 'Bearer renewed-jwt'))
      .mockResolvedValueOnce(reply({ code: '00', mid: 10, accList: [] }))

    await fetchAccounts(connection)
    await fetchAccounts(connection)

    expect(jest.mocked(fetchApi.callApi).mock.calls.map(([, , , identity]) => identity.accessKey)).toEqual(['Bearer session-jwt', 'Bearer renewed-jwt'])
  })
})

describe('BIDV SmartBanking cards', () => {
  // Card list (mid 310) as observed, reduced to consumed fields; the credit card is a model entry for a type
  // whose details have not been observed. Details are reduced to their identity.
  it('requests details of debit cards only', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    jest.mocked(fetchApi.callApi)
      .mockResolvedValueOnce(reply({
        code: '00',
        mid: 310,
        lst: [
          { cardNo: '20000001', cardNoDisplay: '97041873****5678', cardType: '1' },
          { cardNo: '10000001', cardNoDisplay: '51745300****1234', cardType: '2' },
          { cardNo: '30000001', cardNoDisplay: '41111100****9999', cardType: '3' }
        ]
      }))
      .mockResolvedValueOnce(reply({ code: '00', mid: 311, cardNo: '20000001' }))
      .mockResolvedValueOnce(reply({ code: '00', mid: 311, cardNo: '10000001' }))

    expect({
      details: await fetchDebitCardDetails({ keys, session }),
      requests: jest.mocked(fetchApi.callApi).mock.calls.map(([, endpoint, fields]) => [endpoint.path, fields]),
      warnings: warn.mock.calls
    }).toEqual({
      details: [{ code: '00', mid: 311, cardNo: '20000001' }, { code: '00', mid: 311, cardNo: '10000001' }],
      requests: [
        ['cardbanksrv/card/list', { cardType: '1,2,3,4,7,5,6' }],
        ['cardbanksrv/card/detail', { cardType: '1', cardNo: '20000001' }],
        ['cardbanksrv/card/detail', { cardType: '2', cardNo: '10000001' }]
      ],
      warnings: [['BIDV card type is not supported and skipped', { cardType: '3' }]]
    })
  })
})

describe('BIDV SmartBanking history', () => {
  // Observed paging of 2026-12-09: the next request repeats the last row's balance, posting date and posting order.
  // Rows are reduced to the fields that drive paging.
  it('chains pages by the last row until rows are older than the start date and the posting lag', async () => {
    jest.mocked(fetchApi.callApi)
      .mockResolvedValueOnce(reply({
        code: '00',
        mid: 12,
        moreRecord: 'Y',
        txnList: [{ balance: '26702150', postingDate: '281126', postingOrder: 'IFX|22|MDAxNzU2NDMyODY3OTEzNjYwNDcwMA==', refNo: '0831srte-8DxDHDlah', txnDate: '28/11/2026' }]
      }))
      .mockResolvedValueOnce(reply({
        code: '00',
        mid: 12,
        moreRecord: 'Y',
        txnList: [{ balance: '2946000', postingDate: '161126', postingOrder: 'IFX|22|MDAyMzk4NzI3NDY3OTEzNjYwNjUwMA==', refNo: '083171Lk-8DeCVdZp0', txnDate: '16/11/2026' }]
      }))

    const rows = await fetchTransactions({ keys, session }, { accNo: '1234567890', accType: 'D' }, new Date('2026-11-25T00:00:00+07:00'), new Date('2026-12-09T18:20:00+07:00'))

    expect({
      refNos: rows.map(row => (row as { refNo: string }).refNo),
      requests: jest.mocked(fetchApi.callApi).mock.calls.map(([, endpoint, fields]) => [endpoint.path, fields])
    }).toEqual({
      refNos: ['0831srte-8DxDHDlah', '083171Lk-8DeCVdZp0'],
      requests: [
        ['transferinsrv/accounts/history', { accNo: '1234567890', toDate: '20261209', fromDate: '', moreRecord: 'N', nextRunbal: '', postingDate: '', postingOrder: '', accType: 'D' }],
        ['transferinsrv/accounts/history', { accNo: '1234567890', toDate: '20261209', fromDate: '', moreRecord: 'Y', nextRunbal: '26702150', postingDate: '281126', postingOrder: 'IFX|22|MDAxNzU2NDMyODY3OTEzNjYwNDcwMA==', accType: 'D' }]
      ]
    })
  })
})
