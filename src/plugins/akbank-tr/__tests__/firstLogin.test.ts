import fetchMock from 'fetch-mock'
import { ZPAPIError } from '../../../errors'
import { AkbankApi } from '../api'
import { AkbankFetchApi } from '../fetchApi'
import { AuthSession, DeviceIdentity, Preferences } from '../types'

const SAFETY_NET = { status: 503, body: { MessageList: [{ Code: 'UNSTUBBED-REQUEST' }] } }
const ENTRY_POINT = 'https://akbankmobil.akbank.com.tr/EntryPointServiceNative/EntryPointService/EntryPointJson'
const identity: DeviceIdentity = { clientUid: '0011223344556677', model: 'Pixel 8' }

// Local state of a registered device; not bank data.
const session: AuthSession = {
  version: 1,
  ...identity,
  deviceClientId: 'registered-device-id',
  tripleDesKey: '00112233445566778899AABBCCDDEEFF0011223344556677',
  tokenSessionId: 'stored-session-token'
}
const preferences: Preferences = { login: '10000000146', password: '123456' }

// Observed reply to Mobile/MobileDirektAuthentication/DirektAuthentication1: production logs
// 233430 (build 45, 2026-11-24) and 216215 (build 44, 2026-11-14), identical in both.
// EntryPointJsonResult was masked in the logs; the parsed body carried no inner keys.
const bankMessage = 'Eksik veya hatalı bilgi girdiğini fark ettik. Kontrol edip tekrar deneyebilirsin. '
const observedBlocker = {
  status: 200,
  body: {
    EntryPointJsonResult: '{}',
    MessageList: [{ Type: 0, Code: 'COR-94458', Message: bankMessage }],
    DialogBoxes: [{
      Type: 'Blocker',
      Layout: 'Warning',
      Title: 'Uyarı',
      Message: bankMessage,
      WaitForAction: false,
      Buttons: [{ Text: 'Tamam', EventType: 'None', EventAction: null, EventParameters: null, NextLine: false }]
    }]
  }
}

interface SentRequest {
  url: string
  headers: Record<string, string>
  body: Record<string, unknown>
  input: Record<string, unknown>
}

function sentRequest (index: number): SentRequest {
  const call = fetchMock.calls(ENTRY_POINT)[index]
  if (call === undefined || call[1] === undefined) throw new Error(`Expected request ${index} to the entry point`)
  const [url, options] = call
  const body = JSON.parse(String(options.body)) as Record<string, unknown>
  return { url, headers: options.headers as Record<string, string>, body, input: JSON.parse(String(body.input)) as Record<string, unknown> }
}

function getLog (debug: jest.SpyInstance, label: string): Record<string, unknown> {
  const call = debug.mock.calls.find(([entry]) => entry === label)
  if (call === undefined || call[1] === null || typeof call[1] !== 'object') throw new Error(`Expected ${label} log`)
  return call[1] as Record<string, unknown>
}

// Safety net: armed before every test, so a request without a stub is answered locally and never
// leaves the machine (fetch-mock 5.x replaces global.fetch until restore()).
beforeEach(() => {
  fetchMock.catch(SAFETY_NET)
  global.ZenMoney = { locale: 'tr', device: { manufacturer: 'Google', model: 'Pixel 8' } } as unknown as typeof ZenMoney
})

afterEach(() => {
  fetchMock.restore()
  jest.restoreAllMocks()
})

describe('Akbank session id in requests', () => {
  it('sends a generated session id in the header and the body of a request without a stored session', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    await new AkbankFetchApi({ identity }).request('Mobile/Probe', {})
    const { headers, body, input } = sentRequest(0)
    const sessionId = headers['X-Akbank-Session-Id']
    expect(sessionId).toMatch(/^[0-9A-F]{8}5[0-9A-F]{4}5[0-9A-F]{4}5[0-9A-F]{4}5[0-9A-F]{12}$/)
    expect(sessionId).toHaveLength(36)
    expect(body.tokenSessionId).toBe(sessionId)
    expect(input.tokenSessionId).toBe(sessionId)
    expect(body.language).toBe('tr-TR')
  })

  // [model] Invariant: a stored bank token takes the place of the generated session id.
  it('[model] uses the stored token instead of a generated session id', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    await new AkbankFetchApi({ identity, session }).request('Mobile/Probe', {})
    const { headers, body } = sentRequest(0)
    expect(headers['X-Akbank-Session-Id']).toBe('stored-session-token')
    expect(body.tokenSessionId).toBe('stored-session-token')
  })

  // Invariant: a token sent by the bank replaces the generated session id for later requests.
  // The reply is written for the test; no successful reply has ever been observed.
  it('replaces the generated session id with the token returned by the bank', async () => {
    fetchMock.once(ENTRY_POINT, { status: 200, body: { tokenSessionID: 'bank-issued-token' } }, { method: 'POST' })
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    const api = new AkbankFetchApi({ identity })
    await api.request('Mobile/First', {})
    await api.request('Mobile/Second', {})
    expect(sentRequest(0).headers['X-Akbank-Session-Id']).toMatch(/^[0-9A-F]{8}5[0-9A-F]{4}5[0-9A-F]{4}5[0-9A-F]{4}5[0-9A-F]{12}$/)
    expect(sentRequest(1).headers['X-Akbank-Session-Id']).toBe('bank-issued-token')
    expect(sentRequest(1).body.tokenSessionId).toBe('bank-issued-token')
    expect(api.getTokenSessionId()).toBe('bank-issued-token')
  })
})

describe('Akbank first login request', () => {
  it('sends the first login with an Android WebView user agent', async () => {
    // The empty reply fails later, at the SMS state; the request is what is inspected here.
    fetchMock.once(ENTRY_POINT, { status: 200, body: {} }, { method: 'POST' })
    await new AkbankApi({ identity }).beginColdAuth(preferences).catch(() => {})
    expect(sentRequest(0).body.userAgent).toBe('Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.0.0 Mobile Safari/537.36')
  })

  it('keeps the observed COR-94458 blocker an ordinary reportable error', async () => {
    fetchMock.once(ENTRY_POINT, observedBlocker, { method: 'POST' })
    const error: unknown = await new AkbankApi({ identity }).beginColdAuth(preferences).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
    expect((error as Error).message).toContain("messageCodes: [ 'COR-94458' ]")
  })
})

describe('Akbank network log sanitization', () => {
  it('masks the session id and credentials of the first login request and keeps bank diagnostics visible', async () => {
    fetchMock.once(ENTRY_POINT, observedBlocker, { method: 'POST' })
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    await expect(new AkbankApi({ identity }).beginColdAuth(preferences)).rejects.toThrow(/COR-94458/)
    const request = getLog(debug, 'request')
    const headers = request.headers as Record<string, string>
    const body = request.body as Record<string, unknown>
    expect(headers['X-Akbank-Session-Id']).toBe('<string[36]>')
    expect(headers.DeviceID).toBe('<string[16]>')
    expect(headers.crystalKyberEncryptionKey).toBe('<string[64]>')
    expect(headers.login_header).toBe('""')
    expect(body.tokenSessionId).toBe('<string[36]>')
    expect(body.igsEnc).toBe('<string[16]>')
    expect(body.tckn).toBe('<string[11]>')
    expect(body.deviceOs).toMatch(/^<string\[\d+\]>$/)
    expect(body.input).toMatch(/^<string\[\d+\]>$/)
    expect(body.language).toBe('tr-TR')
    expect(body.NextTransactionUrl).toBe('Mobile/MobileDirektAuthentication/DirektAuthentication1')
    expect(body.userAgent).toBe(sentRequest(0).body.userAgent)
    const response = getLog(debug, 'response') as unknown as { body: { MessageList: Array<{ Code: string, Message: string }>, DialogBoxes: Array<{ Type: string }> } }
    expect(response.body.MessageList[0].Code).toBe('COR-94458')
    expect(response.body.MessageList[0].Message).toBe(bankMessage)
    expect(response.body.DialogBoxes[0].Type).toBe('Blocker')
  })
})
