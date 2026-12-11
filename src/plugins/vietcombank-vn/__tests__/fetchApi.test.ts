import fetchMock from 'fetch-mock'
import { crc16, decryptBody, encryptBody, sha256Hex } from '../crypto'
import { callApi, createClientKeys, endpoints, fetchCaptchaImage } from '../fetchApi'

function clientPem (publicKey: string): string {
  return `-----BEGIN PUBLIC KEY-----\n${publicKey}\n-----END PUBLIC KEY-----`
}

describe('VCB Digibank transport', () => {
  const keys = createClientKeys()
  const previousHost = Object.getOwnPropertyDescriptor(global, 'ZenMoney')

  afterEach(() => {
    fetchMock.restore()
    jest.restoreAllMocks()
    if (previousHost !== undefined) Object.defineProperty(global, 'ZenMoney', previousHost)
    else Reflect.deleteProperty(global, 'ZenMoney')
  })

  it('[model] computes CRC-16/ARC used by X-Request-ID', () => {
    expect(crc16('123456789')).toBe(0xBB3D)
  })

  it('[model] decrypts a body encrypted for the client key', () => {
    const body = encryptBody('{"des":"Thành công"}', clientPem(keys.publicKey))
    expect(decryptBody(body, keys.privateKey)).toBe('{"des":"Thành công"}')
  })

  // Endpoint, mid and headers follow web client 3.5.20.3; the response is a minimal observed logout result.
  it('posts the encrypted payload with web client headers and returns the decrypted response', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.post('https://digiapp-r46.vietcombank.com.vn/authen-service/v1/logout', {
      body: encryptBody(JSON.stringify({ mid: '7', code: '00', des: 'success' }), clientPem(keys.publicKey))
    })

    const result = await callApi(keys, endpoints.logout, { user: '0901234567' }, '0901234567')

    const options = fetchMock.lastOptions() as { method: string, headers: Record<string, string>, body: string }
    const headers = Object.fromEntries(Object.entries(options.headers).map(([key, value]) => [key.toLowerCase(), value]))
    expect({
      result,
      method: options.method,
      bodyFields: Object.keys(JSON.parse(options.body)).sort(),
      channel: headers['x-channel'],
      limId: headers['x-lim-id'],
      requestIdSuffix: headers['x-request-id'].endsWith(crc16('0901234567').toString(16))
    }).toEqual({
      result: { mid: '7', code: '00', des: 'success' },
      method: 'POST',
      bodyFields: ['d', 'k'],
      channel: 'Web',
      limId: sha256Hex('0901234567' + '6q93-@u9'),
      requestIdSuffix: true
    })
  })

  // Field names follow the observed login, 3010 and 3011 messages; secret values are model sentinels.
  it('[model] masks credentials, session state and customer identity in actual logs', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.post('https://digiapp-r46.vietcombank.com.vn/authen-service/v1/login', {
      headers: { 'Set-Cookie': 'cookie-secret' },
      body: encryptBody(JSON.stringify({
        mid: '6',
        code: '00',
        des: 'success',
        clientIp: 'ip-secret',
        otpPhoneNumber: 'phone-secret',
        sessionId: 'session-secret',
        accessKey: 'access-secret',
        userInfo: { username: 'user-secret', cif: 'cif-secret', customerName: 'name-secret', address: 'address-secret' },
        DDAccounts: [{ accountNo: '1012345678', customerName: 'holder-secret' }]
      }), clientPem(keys.publicKey))
    })

    await callApi(keys, endpoints.login, {
      user: 'login-secret',
      password: 'password-secret',
      captchaToken: 'b1c2d3e4-0000-4000-8000-000000000000',
      captchaValue: 'captcha-secret',
      browserId: 'browser-secret'
    }, 'login-secret')

    const logs = JSON.stringify(debug.mock.calls)
    for (const secret of ['cookie-secret', 'ip-secret', 'phone-secret', 'session-secret', 'access-secret', 'user-secret', 'cif-secret', 'name-secret', 'address-secret', 'holder-secret', 'login-secret', 'password-secret', 'captcha-secret', 'browser-secret']) {
      expect(logs).not.toContain(secret)
    }
    for (const visible of ['/authen-service/v1/login', 'b1c2d3e4-0000-4000-8000-000000000000', '1012345678', 'success']) {
      expect(logs).toContain(visible)
    }
    expect(debug.mock.calls.map(call => call[0])).toEqual(['vcb request', 'request', 'response', 'vcb response'])
  })

  // In the observed Bootloader run the customer's name, known from the account list, reappeared in transfer remarks.
  it('[model] masks the known customer name inside later transaction remarks', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.post('https://digiapp-r46.vietcombank.com.vn/bank-service/v2/get-list-account-via-cif', {
      body: encryptBody(JSON.stringify({ mid: '8', code: '00', DDAccounts: [{ accountNo: '1012345678', customerName: 'TRAN THI SECRET' }] }), clientPem(keys.publicKey))
    })
    fetchMock.post('https://digiapp-r46.vietcombank.com.vn/bank-service/v1/transaction-history', {
      body: encryptBody(JSON.stringify({
        mid: '14',
        code: '00',
        nextIndex: '-1',
        transactions: [{ Description: 'TRAN THI SECRET Transfer#SP#020097048811101727542026a00b000001.5189.30719.172754', Amount: '599,871' }]
      }), clientPem(keys.publicKey))
    })

    await callApi(keys, endpoints.accounts, {}, '0901234567')
    await callApi(keys, endpoints.transactionHistory, { accountNo: '1012345678' }, '0901234567')

    const logs = JSON.stringify(debug.mock.calls)
    expect(logs).not.toContain('SECRET')
    for (const visible of ['<name> Transfer#SP#020097048811101727542026a00b000001.5189.30719.172754', '599,871', '1012345678']) {
      expect(logs).toContain(visible)
    }
  })

  // URL format follows the observed captcha request; the bytes are a model JPEG header.
  it('downloads the captcha image as bytes', async () => {
    Object.defineProperty(global, 'ZenMoney', { value: { features: { binaryResponseBody: true } }, configurable: true })
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.get('https://digiapp-r46.vietcombank.com.vn/utility-service/v2/captcha/MASS/b1c2d3e4-0000-4000-8000-000000000000', {
      headers: { 'Content-Type': 'image/jpeg' },
      body: 'jpeg'
    })
    // The locked fetch-mock uses a legacy Response without arrayBuffer; supply that host capability only.
    const mockedFetch = globalThis.fetch
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, options) => {
      const response = await mockedFetch(input, options)
      Object.defineProperty(response, 'arrayBuffer', { value: async () => new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0]).buffer })
      return response
    })

    expect(Array.from(await fetchCaptchaImage('b1c2d3e4-0000-4000-8000-000000000000'))).toEqual([0xFF, 0xD8, 0xFF, 0xE0])
  })
})
