import fetchMock from 'fetch-mock'
import { InvalidLoginOrPasswordError, UserInteractionError } from '../../../errors'
import { Session } from '../models'

jest.mock('../fetchApi', () => ({
  ...jest.requireActual('../fetchApi'),
  callApi: jest.fn(),
  createClientKeys: jest.fn(() => ({ publicKey: 'client-public-key', privateKey: {} })),
  fetchCaptchaImage: jest.fn()
}))
jest.mock('../../../common/ui', () => ({ ui: { readLine: jest.fn() } }))
const fetchApi: typeof import('../fetchApi') = jest.requireMock('../fetchApi')
const { ui }: typeof import('../../../common/ui') = jest.requireMock('../../../common/ui')
const { fetchTransactions, historyWindows, login }: typeof import('../api') = jest.requireActual('../api')

beforeEach(() => { fetchMock.catch(() => { throw new Error('Unexpected network request') }) })
afterEach(() => { fetchMock.restore() })

describe('VCB Digibank login', () => {
  const preferences = { login: '0901234567', password: 'fixture-password' }
  const browserId = '0123456789abcdef0123456789abcdef'

  beforeEach(() => {
    jest.mocked(fetchApi.fetchCaptchaImage).mockResolvedValue(new Uint8Array([0xFF, 0xD8]))
  })
  afterEach(() => jest.resetAllMocks())

  it('requires the user before any request in background', async () => {
    const persist = jest.fn()
    await expect(login(preferences, { browserId }, persist, true)).rejects.toBeInstanceOf(UserInteractionError)
    expect([persist.mock.calls, jest.mocked(fetchApi.fetchCaptchaImage).mock.calls, jest.mocked(fetchApi.callApi).mock.calls]).toEqual([[], [], []])
  })

  // Minimal observed rejection: login (mid 6) code 3005 on 2026-12-09.
  it('persists a new browser identity before logging in and rejects invalid credentials', async () => {
    const persist = jest.fn()
    jest.mocked(ui.readLine).mockResolvedValue(' AB12 ')
    jest.mocked(fetchApi.callApi).mockImplementation(async () => {
      expect(persist).toHaveBeenCalledTimes(1)
      return { mid: 6, code: '3005', des: 'Thông tin tài khoản không hợp lệ.', durationExpire: 5 }
    })

    await expect(login(preferences, undefined, persist, false)).rejects.toBeInstanceOf(InvalidLoginOrPasswordError)

    const persisted = persist.mock.calls[0][0]
    const [, endpoint, fields, username] = jest.mocked(fetchApi.callApi).mock.calls[0]
    expect(persisted.browserId).toMatch(/^[0-9a-f]{32}$/)
    expect(jest.mocked(ui.readLine).mock.calls).toEqual([['Nhập mã kiểm tra trong hình', { image: new Uint8Array([0xFF, 0xD8]) }]])
    expect({ endpoint, fields, username }).toEqual({
      endpoint: { path: '/authen-service/v1/login', mid: 6 },
      fields: { user: '0901234567', password: 'fixture-password', captchaToken: jest.mocked(fetchApi.fetchCaptchaImage).mock.calls[0][0], captchaValue: 'AB12', browserId: persisted.browserId },
      username: '0901234567'
    })
  })

  // Direct login of a saved browser (code 00) observed in the second Bootloader run on 2026-12-09; reduced to consumed fields.
  it('logs in a trusted browser with the captcha only', async () => {
    jest.mocked(ui.readLine).mockResolvedValueOnce('AB12')
    jest.mocked(fetchApi.callApi).mockResolvedValueOnce({
      mid: '6',
      code: '00',
      des: 'success',
      sessionId: 'session-1',
      userInfo: { username: '0901234567', cif: '12345678', clientId: '87654321', mobileId: '11223344' }
    })

    const connection = await login(preferences, { browserId }, jest.fn(), false)

    expect({
      calls: jest.mocked(fetchApi.callApi).mock.calls.map(([, endpoint]) => endpoint.path),
      prompts: jest.mocked(ui.readLine).mock.calls.length,
      session: connection.session
    }).toEqual({
      calls: ['/authen-service/v1/login'],
      prompts: 1,
      session: { browserId, user: '0901234567', cif: '12345678', mobileId: '11223344', clientId: '87654321', sessionId: 'session-1', e: null }
    })
  })

  // Codes and field names follow the 20231, 3008, 3010, 3011 and 3009 exchange observed in the Bootloader run
  // on 2026-12-09; responses are reduced to the consumed fields and secret values are model sentinels.
  it('confirms an untrusted browser by SMS OTP and saves it', async () => {
    jest.mocked(ui.readLine).mockResolvedValueOnce('AB12').mockResolvedValueOnce('123456')
    jest.mocked(fetchApi.callApi)
      .mockResolvedValueOnce({ mid: 6, code: '20231', des: 'trình duyệt chưa xác thực', browserToken: 'browser-token' })
      .mockResolvedValueOnce({ mid: 3008, code: '00', des: 'success', transaction: { tranId: 'tran-1', listMethods: ['1'] } })
      .mockResolvedValueOnce({ mid: 3010, code: '00', des: 'success', otpPhoneNumber: '090***4567' })
      .mockResolvedValueOnce({
        mid: '3011',
        code: '00',
        sessionId: 'session-1',
        allowSave: true,
        userInfo: { username: '0901234567', cif: '12345678', clientId: '87654321', mobileId: '11223344', sessionId: 'session-1' }
      })
      .mockResolvedValueOnce({ mid: 3009, code: '00', des: 'success' })

    const connection = await login(preferences, { browserId }, jest.fn(), false)

    expect(jest.mocked(fetchApi.callApi).mock.calls.slice(1).map(([, endpoint, fields]) => [endpoint.path, fields])).toEqual([
      ['/authen-service/v1/api-3008', { browserToken: 'browser-token', user: '0901234567', browserId, E: null }],
      ['/authen-service/v1/api-3010', { tranId: 'tran-1', type: '1', browserToken: 'browser-token', user: '0901234567', browserId, E: null }],
      ['/authen-service/v1/api-3011', { tranId: 'tran-1', browserToken: 'browser-token', otp: '123456', user: '0901234567', browserId, E: null }],
      ['/authen-service/v1/api-3009', { browserName: 'Chrome 156.0.8078.129', user: '0901234567', cif: '12345678', mobileId: '11223344', clientId: '87654321', browserId, E: null, sessionId: 'session-1' }]
    ])
    expect(jest.mocked(ui.readLine).mock.calls[1]).toEqual(['Nhập mã OTP ngân hàng gửi qua SMS để xác thực trình duyệt mới', { inputType: 'number' }])
    expect(connection.session).toEqual({ browserId, user: '0901234567', cif: '12345678', mobileId: '11223344', clientId: '87654321', sessionId: 'session-1', e: null })
  })
})

describe('VCB Digibank history', () => {
  afterEach(() => jest.resetAllMocks())

  // The web client limits a query to 31 days and one year back; 26/10–25/11 was an accepted query.
  // Purchases are posted 1–2 days after their purchase day, so the request starts a week earlier.
  it('[model] splits the interval into 31-day Vietnam posting-day windows covering the posting lag', () => {
    expect(historyWindows(new Date('2026-10-26T17:00:00Z'), null, new Date('2026-12-09T05:00:00Z'))).toEqual([
      { fromDate: '19/10/2026', toDate: '18/11/2026' },
      { fromDate: '19/11/2026', toDate: '09/12/2026' }
    ])
  })

  it('[model] extends a bounded interval by the posting lag but not past the current day', () => {
    expect(historyWindows(new Date('2026-11-09T17:00:00Z'), new Date('2026-11-20T16:59:59Z'), new Date('2026-12-09T05:00:00Z'))).toEqual([
      { fromDate: '02/11/2026', toDate: '28/11/2026' }
    ])
    expect(historyWindows(new Date('2026-11-30T17:00:00Z'), new Date('2026-12-05T16:59:59Z'), new Date('2026-12-09T05:00:00Z'))).toEqual([
      { fromDate: '23/11/2026', toDate: '09/12/2026' }
    ])
  })

  // Minimal observed request and empty last page of transaction-history (mid 14) on 2026-12-09.
  it('requests each window with the session fields', async () => {
    const session: Session = { browserId: '0123456789abcdef0123456789abcdef', user: '0901234567', cif: '12345678', mobileId: '11223344', clientId: '87654321', sessionId: 'session-1', e: null }
    jest.mocked(fetchApi.callApi).mockResolvedValue({ code: '00', des: 'success', mid: '14', nextIndex: '-1', transactions: [] })

    const transactions = await fetchTransactions({ keys: { publicKey: 'client-public-key', privateKey: Object.create(null) }, session }, { accountNo: '1012345678', accountType: 'D' }, new Date('2026-12-02T00:00:00+07:00'), null, new Date('2026-12-09T12:00:00+07:00'))

    expect(transactions).toEqual([])
    expect(jest.mocked(fetchApi.callApi).mock.calls.map(([, endpoint, fields, username]) => [endpoint.path, fields, username])).toEqual([
      ['/bank-service/v1/transaction-history', {
        accountNo: '1012345678',
        accountType: 'D',
        fromDate: '24/11/2026',
        toDate: '09/12/2026',
        pageIndex: 0,
        lengthInPage: 10,
        user: '0901234567',
        cif: '12345678',
        mobileId: '11223344',
        clientId: '87654321',
        browserId: '0123456789abcdef0123456789abcdef',
        E: null,
        sessionId: 'session-1'
      }, '0901234567']
    ])
  })
})
