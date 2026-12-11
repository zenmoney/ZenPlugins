import fetchMock from 'fetch-mock'

jest.mock('../crypto', () => {
  const actual: typeof import('../crypto') = jest.requireActual('../crypto')
  return { ...actual, encryptBody: jest.fn(actual.encryptBody) }
})
const { encryptBody }: typeof import('../crypto') = jest.requireMock('../crypto')
const { callApi, createClientKeys, endpoints, fetchCaptchaImage, serverPublicKey }: typeof import('../fetchApi') = jest.requireActual('../fetchApi')

function clientPem (publicKey: string): string {
  return `-----BEGIN PUBLIC KEY-----\n${publicKey}\n-----END PUBLIC KEY-----`
}

describe('BIDV SmartBanking transport', () => {
  const keys = createClientKeys()
  const identity = { user: '0901234567', browserId: 'aB3dE5gH7j0901234567', clientId: '1234567', accessKey: 'access-key' }
  const previousHost = Object.getOwnPropertyDescriptor(global, 'ZenMoney')

  afterEach(() => {
    fetchMock.restore()
    jest.restoreAllMocks()
    if (previousHost !== undefined) Object.defineProperty(global, 'ZenMoney', previousHost)
    else Reflect.deleteProperty(global, 'ZenMoney')
  })

  // Headers, body layout and fields follow the interceptor of web client 3.15.12.75 and the request captured
  // on 2026-12-09; the response is the observed logout (mid 9) result. Every observed response carried the renewed
  // session token as `Authorization: Bearer <JWT>`; the token here is a model value.
  it('posts the encrypted payload with web client fields and headers and returns the decrypted response with its token', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.post('https://omnigateway.bidv.com.vn/authensrv/logout-user', {
      headers: { Authorization: 'Bearer renewed-jwt' },
      body: encryptBody(JSON.stringify({ codeFull: 'INFO-00', gzip: false, messages: [], mid: '9', requestId: '', showDes: false, success: false, code: '00', des: 'Successful' }), clientPem(keys.publicKey))
    })

    const result = await callApi(keys, endpoints.logout, {}, identity)

    const options = fetchMock.lastOptions() as { method: string, headers: Record<string, string>, body: string }
    const headers = Object.fromEntries(Object.entries(options.headers).map(([key, value]) => [key.toLowerCase(), value]))
    const body = JSON.parse(options.body)
    // The first call encrypts the mocked response above; the request is the last one.
    const [plainText, key] = jest.mocked(encryptBody).mock.calls[jest.mocked(encryptBody).mock.calls.length - 1]
    expect({
      result,
      method: options.method,
      bodyFields: Object.keys(body).sort(),
      mid: body.mid,
      authorization: headers.authorization,
      channel: headers['x-channel'],
      requestId: /^\d{23}$/.test(headers['x-request-id']),
      plain: JSON.parse(plainText),
      key
    }).toEqual({
      result: {
        body: { codeFull: 'INFO-00', gzip: false, messages: [], mid: '9', requestId: '', showDes: false, success: false, code: '00', des: 'Successful' },
        accessKey: 'Bearer renewed-jwt'
      },
      method: 'POST',
      bodyFields: ['d', 'k', 'mid'],
      mid: 9,
      authorization: 'access-key',
      channel: 'IB',
      requestId: true,
      plain: {
        clientPubKey: keys.publicKey,
        mid: 9,
        DT: 'WINDOWS_WEB',
        PM: 'Chrome',
        OV: '156.0.8078.129',
        appVersion: '3.15.12.75',
        E: 'aB3dE5gH7j0901234567',
        clientId: '1234567',
        lang: 'en',
        user: '0901234567',
        function: '3'
      },
      key: serverPublicKey
    })
  })

  // The web client decrypts error responses too (`HttpErrorResponse.error` with `d` and `k`); the status is a model value.
  it('[model] returns the decrypted body of an encrypted failure response', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.post('https://omnigateway.bidv.com.vn/authensrv/auth/result-cross-login', {
      status: 400,
      body: encryptBody(JSON.stringify({ code: '88', codeFull: 'CROSS-LOGIN-88', des: 'Please wait for login confirmation from SmartBanking', mid: 30, success: false }), clientPem(keys.publicKey))
    })

    expect(await callApi(keys, endpoints.crossLogin, { token: 'login-token' }, { ...identity, accessKey: '' })).toEqual({
      body: { code: '88', codeFull: 'CROSS-LOGIN-88', des: 'Please wait for login confirmation from SmartBanking', mid: 30, success: false },
      accessKey: null
    })
  })

  // Field names follow the observed login request and session response; secret values are model sentinels.
  it('[model] masks credentials, session state and customer identity in actual logs', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.post('https://omnigateway.bidv.com.vn/authensrv/auth/login', {
      headers: { 'Set-Cookie': 'cookie-secret', Authorization: 'Bearer jwt-secret' },
      body: encryptBody(JSON.stringify({
        accessKey: 'access-secret',
        accessToken: 'token-secret',
        address: 'address-secret',
        cif: 'cif-secret',
        clientId: 'client-secret',
        code: '00',
        cusIdnumber: 'id-secret',
        defaultAcc: 'account-secret',
        dob: 'dob-secret',
        email: 'email-secret',
        loginType: '1',
        mid: 1,
        mobileOtp: 'mobile-secret',
        name: 'NAME SECRET',
        sessionId: 'session-secret',
        user: 'user-secret'
      }), clientPem(keys.publicKey))
    })

    await callApi(keys, endpoints.login, { user: 'login-secret', pin: 'pin-secret', captchaToken: '5e15c868-27c7-94ce-9f70-1ffa5fde0268', captchaValue: 'captcha-secret' },
      { user: 'login-secret', browserId: 'browser-secret', clientId: 'stored-client-secret', accessKey: 'header-secret' })

    const logs = JSON.stringify(debug.mock.calls)
    for (const secret of ['cookie-secret', 'jwt-secret', 'access-secret', 'token-secret', 'address-secret', 'cif-secret', 'client-secret', 'id-secret', 'account-secret', 'dob-secret', 'email-secret', 'mobile-secret', 'NAME SECRET', 'session-secret', 'user-secret', 'login-secret', 'pin-secret', 'captcha-secret', 'browser-secret', 'header-secret']) {
      expect(logs).not.toContain(secret)
    }
    for (const visible of ['authensrv/auth/login', '5e15c868-27c7-94ce-9f70-1ffa5fde0268', 'loginType']) {
      expect(logs).toContain(visible)
    }
  })

  // The customer's name, known from the account list, reappears in transfer remarks of the observed history:
  // in both word orders, in mixed case, the given name alone and glued to a prefix. Remarks follow observed layouts.
  it('[model] masks the known customer name inside later transaction remarks', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.post('https://omnigateway.bidv.com.vn/transferinsrv/accounts', {
      body: encryptBody(JSON.stringify({ code: '00', mid: 10, accList: [{ accName: 'TRAN THI SECRET', accNo: '1234567890' }] }), clientPem(keys.publicKey))
    })
    fetchMock.post('https://omnigateway.bidv.com.vn/transferinsrv/accounts/history', {
      body: encryptBody(JSON.stringify({
        code: '00',
        mid: 12,
        moreRecord: 'N',
        txnList: [
          { amount: '7500000', refNo: '0391lAV0-8DeoQVxoQ', txnRemark: '6201000001 TRAN THI SECRET Transfer wife' },
          { amount: '1650000', refNo: '08321wUM-8EAHiVcM7', txnRemark: 'MB-TKThe 9021000000001_SECRET THI TRAN, tai BVBank Timo. ND TRAN THI SECRET Transfer -CTLNHIDO000017727706163' },
          { amount: '500000', refNo: '0831ce9g-8Di0l5jLB', txnRemark: 'TKThe :9021000000001, tai BVBank Timo. Sent by Secret Tran from my Timo -CTLNHIDI000017495923045-1/1-CRE-002' },
          { amount: '1700000', refNo: '0391sarI-8DZmy1QjP', txnRemark: '8819000002 Secret transfers money quickly via Zalo' },
          { amount: '11390000', refNo: '05533k10-8DEx3Hi5Q', txnRemark: 'REM Tfr Ac:1234567890 O@L_039006_212501_0_0_2880215383_SPE1322514865518_SHOPEEPAY HO TRO THU HO SPX COD COLLECTION_@VATRAN THI SECRET Transfer_ Thu ho Airpay' }
        ]
      }), clientPem(keys.publicKey))
    })

    await callApi(keys, endpoints.accounts, { accType: '' }, identity)
    await callApi(keys, endpoints.transactionHistory, { accNo: '1234567890' }, identity)

    const logs = JSON.stringify(debug.mock.calls)
    expect(logs).not.toMatch(/secret|tran[^s]/i)
    for (const visible of [
      '6201000001 <name> Transfer wife',
      '9021000000001_<name>, tai BVBank Timo. ND <name> Transfer',
      'Sent by <name> <name> from my Timo',
      '8819000002 <name> transfers money quickly via Zalo',
      '@VA<name> Transfer',
      '7500000',
      '1234567890'
    ]) {
      expect(logs).toContain(visible)
    }
  })

  // Field names follow the observed card detail (mid 311); values are model sentinels.
  it('[model] masks the card holder and statement address of a card detail', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.post('https://omnigateway.bidv.com.vn/cardbanksrv/card/detail', {
      body: encryptBody(JSON.stringify({
        addrStmt: 'mail-secret',
        cardName: 'HOLDER SECRET',
        cardNoDisplay: '97041873****5678',
        code: '00',
        listAcc: [{ acctNumber: '1234567890', isPrimary: 'Y' }],
        mainCardholderName: 'MAIN SECRET',
        mid: 311
      }), clientPem(keys.publicKey))
    })

    await callApi(keys, endpoints.cardDetail, { cardType: '1', cardNo: '20000001' }, identity)

    const logs = JSON.stringify(debug.mock.calls)
    expect(logs).not.toMatch(/secret/i)
    for (const visible of ['97041873****5678', '1234567890', 'cardbanksrv/card/detail']) {
      expect(logs).toContain(visible)
    }
  })

  // URL format follows the observed captcha `<img>` request; the bytes are a model PNG header.
  it('downloads the captcha image as bytes', async () => {
    Object.defineProperty(global, 'ZenMoney', { value: { features: { binaryResponseBody: true } }, configurable: true })
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.get('https://omnigateway.bidv.com.vn/authensrv/captcha/5e15c868-27c7-94ce-9f70-1ffa5fde0268', {
      headers: { 'Content-Type': 'image/png' },
      body: 'png'
    })
    // The locked fetch-mock uses a legacy Response without arrayBuffer; supply that host capability only.
    const mockedFetch = globalThis.fetch
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, options) => {
      const response = await mockedFetch(input, options)
      Object.defineProperty(response, 'arrayBuffer', { value: async () => new Uint8Array([0x89, 0x50, 0x4E, 0x47]).buffer })
      return response
    })

    expect(Array.from(await fetchCaptchaImage('5e15c868-27c7-94ce-9f70-1ffa5fde0268'))).toEqual([0x89, 0x50, 0x4E, 0x47])
  })
})
