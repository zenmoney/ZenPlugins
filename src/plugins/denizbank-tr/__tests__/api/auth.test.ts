import { runInNewContext } from 'vm'
import crypto from 'crypto-js'
import fetchMock from 'fetch-mock'
import type { Session } from '../../api'

// The esbuild transform does not hoist jest.mock, and a module registry reset gives new instances of ui and the
// error classes. Every suite therefore loads the API together with the ui and errors of the same registry.
type ApiModule = typeof import('../../api')
type UiModule = typeof import('../../../../common/ui')
type ErrorsModule = typeof import('../../../../errors')
type DenizBankApi = InstanceType<ApiModule['DenizBankApi']>
interface Loaded { api: ApiModule['DenizBankApi'], ui: UiModule['ui'], errors: ErrorsModule }

// Model of the hidden browser used to read window.versionInfo. The application HTTP client is rejected by the
// bank edge filter for that document, so the production path must not fetch it.
class VersionView {
  static failure: Error | undefined
  static version = '20261117.1'
  private policy: ((navigation: { url: string }) => unknown) | null = null
  get navigationPolicy (): ((navigation: { url: string }) => unknown) | null { return this.policy }
  set navigationPolicy (value: ((navigation: { url: string }) => unknown) | null) { this.policy = value }
  async goto (): Promise<void> {
    if (VersionView.failure != null) throw VersionView.failure
  }

  static pageFunction: (() => string) | undefined
  async evaluate (pageFunction: () => string): Promise<string> {
    VersionView.pageFunction = pageFunction
    return VersionView.version
  }

  async close (): Promise<void> {}
}

const load = (): Loaded => {
  const errors = jest.requireActual<ErrorsModule>('../../../../errors')
  const ui = jest.requireActual<UiModule>('../../../../common/ui').ui
  const { DenizBankApi } = jest.requireActual<ApiModule>('../../api')
  return { api: DenizBankApi, ui, errors }
}
const createApi = (loaded: Loaded, encryptionStaticKeyBase64 = '', onSessionUpdate?: (session: Session) => void): DenizBankApi => Reflect.construct(loaded.api, [{ baseUrl: 'https://example.com/', encryptionStaticKeyBase64, onSessionUpdate }])

// These models verify control flow without interpreting bank response formats.
describe('authentication [model]', () => {
  const loaded = load()
  const { ui, errors: { UserInteractionError, ZPAPIError } } = loaded
  const api = createApi(loaded)

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['performance'] })
    jest.setSystemTime(new Date('2026-11-15T00:00:00Z'))
  })

  afterEach(() => {
    VersionView.failure = undefined
    jest.useRealTimers()
    fetchMock.restore()
    jest.restoreAllMocks()
  })

  it('stops background cold login before starting any interaction', async () => {
    fetchMock.mock(/.*/, { throws: new Error('Unexpected network request') })
    const network = jest.spyOn(global, 'fetch')
    const alert = jest.spyOn(ui, 'alert')
    await expect(api.login({ login: 'login', password: 'password' }, true)).rejects.toBeInstanceOf(UserInteractionError)
    expect(network).not.toHaveBeenCalled()
    expect(alert).not.toHaveBeenCalled()
  })

  it('reads the version with a page function that does not depend on the obfuscated plugin bundle', async () => {
    // Observed 2026-12-17: the published build failed with "K3 is not defined", a string helper of the obfuscator.
    // The obfuscator rewrites ordinary functions; a function compiled from a string keeps its source.
    global.ZenMoney = { WebView: VersionView } as unknown as typeof ZenMoney
    const version = await (api as unknown as { getApplicationVersion: () => Promise<string> }).getApplicationVersion()
    expect(version).toBe('JanusIB-20261117.1-')
    const source = String(VersionView.pageFunction)
    expect(source).toMatch(/^function anonymous\(/)
    expect(runInNewContext(`(${source})()`, { versionInfo: '20261117.1' })).toBe('20261117.1')
    expect(runInNewContext(`(${source})()`, {})).toBe('')
  })

  it('preserves a transport failure without starting cold authentication', async () => {
    const error = new Error('Transport failure')
    fetchMock.get('https://example.com/auth/session-extension', { throws: error })
    const network = jest.spyOn(global, 'fetch')
    const session = { clientId: 'client', encryptionKey: 'key', token: 'saved', createdDate: new Date(), timeoutSeconds: 1800 }
    await expect(api.login({ login: 'changed', password: 'changed' }, false, session)).rejects.toBe(error)
    expect(network).toHaveBeenCalledTimes(1)
    expect(session.token).toBe('saved')
  })

  const extensionUrl = 'https://example.com/auth/session-extension'
  const cardsUrl = 'https://example.com/cards?isVirtualDebitCardInclude=true'
  // The bank start page. Interactive login reads its version in a WebView and must not fetch it over HTTP.
  const versionPageUrl = 'https://acikdeniz.denizbank.com/'
  const preferences = { login: 'login', password: 'password' }
  // The session lifetime of two stored reports; the fixed clock of this suite is five minutes after `createdDate`.
  const savedSession = (createdDate: Date): Session => ({ clientId: 'client', encryptionKey: 'key', token: 'saved', createdDate, timeoutSeconds: 570 })

  it('uses and persists the token rotated by the session extension', async () => {
    // Stored syncs of builds 38–58 (Oct 2025 – Aug 2026): inside the session window the bank answered
    // GET auth/session-extension with an empty body and a new X-Token and rejected the request that the plugin of
    // those builds sent with the previous token. The status is masked in the reports; the plugin accepts a 2xx answer.
    // Model invariant: the rotated token is persisted as soon as it is adopted and is the token of the next request.
    const onSessionUpdate = jest.fn()
    const api = createApi(loaded, '', onSessionUpdate)
    fetchMock.get(extensionUrl, { status: 200, headers: { 'x-token': 'rotated' }, body: '' })
    fetchMock.get(cardsUrl, { status: 200, headers: { 'x-token': 'rotated' }, body: {} })
    const alert = jest.spyOn(ui, 'alert')

    const session = await api.login(preferences, true, savedSession(new Date('2026-11-14T23:55:00Z')))

    expect(onSessionUpdate.mock.calls).toEqual([[
      { clientId: 'client', encryptionKey: 'key', token: 'rotated', createdDate: new Date('2026-11-14T23:55:00Z'), timeoutSeconds: 570 }
    ]])
    expect(session).toEqual({ clientId: 'client', encryptionKey: 'key', token: 'rotated', createdDate: new Date('2026-11-15T00:00:00Z'), timeoutSeconds: 570 })
    expect(alert).not.toHaveBeenCalled()
    await api.fetchCards(session)
    expect(fetchMock.lastOptions(cardsUrl)?.headers).toEqual(expect.objectContaining({ 'X-Token': 'rotated' }))
  })

  // Model answer: the session-timeout state of the Janus web interceptor (20261124.5671) is 401 with ErrorType 1 and
  // ResponseType 5. No report shows the status or the response type of a rejected extension.
  const sessionEnded = { status: 401, body: { ErrorType: 1, ResponseType: 5 } }
  // A saved session that cannot be used, with the number of requests its check costs.
  const unusableSessions: Array<[string, Date, number]> = [
    ['the bank reports the saved session as ended during the extension', new Date('2026-11-14T23:55:00Z'), 1],
    ['the saved session has passed its lifetime', new Date('2026-11-14T22:00:00Z'), 0]
  ]

  // Model invariants: the interactive login replaces a saved session that the bank confirmed as ended and one whose
  // lifetime has passed; a session is not extended after its lifetime, and the background starts no interaction.
  describe('[model]', () => {
    it.each(unusableSessions)('starts the interactive login in the foreground when %s', async (_case, createdDate, requests) => {
      // The version page is opened in a WebView and stopped there. An HTTP fetch of that document is a regression.
      const stopped = new Error('Stopped at the application version page')
      VersionView.failure = stopped
      global.ZenMoney = { WebView: VersionView } as unknown as typeof ZenMoney
      fetchMock.get(extensionUrl, sessionEnded)
      fetchMock.mock(versionPageUrl, { throws: new Error('Version page was fetched over HTTP') })
      fetchMock.mock(/.*/, { throws: new Error('Unexpected network request') })

      const failure = await api.login(preferences, false, savedSession(createdDate)).then(() => undefined, (reason: unknown) => reason)

      expect(fetchMock.calls(extensionUrl)).toHaveLength(requests)
      expect(fetchMock.calls(versionPageUrl)).toHaveLength(0)
      expect(failure).toBe(stopped)
    })

    it.each(unusableSessions)('stops with UserInteractionError in the background when %s', async (_case, createdDate, requests) => {
      fetchMock.get(extensionUrl, sessionEnded)
      fetchMock.mock(/.*/, { throws: new Error('Unexpected network request') })
      const network = jest.spyOn(global, 'fetch')
      const alert = jest.spyOn(ui, 'alert')

      await expect(api.login(preferences, true, savedSession(createdDate))).rejects.toBeInstanceOf(UserInteractionError)

      expect(fetchMock.calls(extensionUrl)).toHaveLength(requests)
      expect(network).toHaveBeenCalledTimes(requests)
      expect(alert).not.toHaveBeenCalled()
    })
  })

  it('rejects an HTTP history failure instead of returning missing card history', async () => {
    fetchMock.get(/https:\/\/example\.com\/cards\//, { status: 503, body: {} })
    let error: unknown
    try {
      await api.fetchCardTransactions({ clientId: 'client' }, 'card', new Date('2026-11-01T00:00:00Z'))
    } catch (e) { error = e }
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ZPAPIError)
  })
  it('accepts credentials while the login still awaits push confirmation', async () => {
    // Reduced from the credentials response of build 69 on 22 Nov 2026 (profile fields omitted):
    // the bank accepted the login but returned isSuccess: false with an empty errorMessage before the push step.
    // authenticatorType is observed only as an encrypted <string[44]> in reports; this placeholder encrypts
    // the protocol value "mobileNotification" with the test session key, the way the bank encrypts it.
    fetchMock.patch('https://example.com/auth/token', {
      status: 200,
      body: { currentTime: '2026-11-22T10:13:21.2704009+03:00', sessionTimeout: 570, isSuccess: false, errorMessage: '', authenticatorType: 'CEyyYn8njkuX4Jfmlnt4W2j1FnobkU+91LXTNqaFfHU=' }
    })
    const session = { clientId: 'client', encryptionKey: 'key', token: 'token' }
    const result = await (api as unknown as {
      sendCredentials: (...args: unknown[]) => Promise<{ currentTime: Date, sessionTimeout: number, authenticatorType: string }>
    }).sendCredentials(session, 'login', 'secret', 'captchaId', 'ABCD', 'JanusIB-20261117.1-')
    expect(result).toEqual({
      currentTime: new Date('2026-11-22T10:13:21.2704009+03:00'),
      sessionTimeout: 570,
      authenticatorType: 'CEyyYn8njkuX4Jfmlnt4W2j1FnobkU+91LXTNqaFfHU='
    })
  })

  it('rejects credentials without an authenticatorType', async () => {
    // Model invariant: the second-factor strategy must be known before any second-factor request is made.
    fetchMock.patch('https://example.com/auth/token', {
      status: 200,
      body: { currentTime: '2026-11-22T10:13:21.2704009+03:00', sessionTimeout: 570, isSuccess: false, errorMessage: '' }
    })
    const outcome = (api as unknown as {
      sendCredentials: (...args: unknown[]) => Promise<{ currentTime: Date, sessionTimeout: number }>
    }).sendCredentials({ clientId: 'client', encryptionKey: 'key', token: 'token' }, 'login', 'secret', 'captchaId', 'ABCD', 'JanusIB-20261117.1-')
      .then(() => undefined, (reason: unknown) => reason)
    const failure = await outcome
    expect(failure).toBeInstanceOf(Error)
    expect(failure).not.toBeInstanceOf(ZPAPIError)
  })
})

describe('credentials rejection', () => {
  const credentialsUrl = 'https://example.com/auth/token'
  // Build 71, 2 Dec 2026: answer to PATCH auth/token for a 15-character login and a six-character password, the length
  // at which the Janus web client submits the sign-in. Customer identity, GUID and session fields are omitted.
  const rejectedMessage = 'Lütfen girdiğiniz tüm bilgileri kontrol ederek tekrar deneyin. Parolanız yoksa sayfa içerisinde yer alan “Kullanıcı Oluştur” butonuna tıklayabilir; parolanızı hatırlamıyorsanız “Parolamı Unuttum” butonunu tıklayarak parolanızı yeniden alabilirsiniz.'
  const rejectedCredentials = {
    status: 400,
    body: { ErrorType: 1, ErrorCode: 1912201260, ResponseType: 11, Message: rejectedMessage, Title: 'UYARI' }
  }

  const loaded = load()
  const { errors: { InvalidLoginOrPasswordError, ZPAPIError } } = loaded
  const api = createApi(loaded)

  afterEach(() => {
    fetchMock.restore()
    jest.restoreAllMocks()
  })

  // The error the credentials call ends with, or undefined when the bank accepts them.
  const failureOf = async (): Promise<unknown> => {
    return await (api as unknown as {
      sendCredentials: (...args: unknown[]) => Promise<unknown>
    }).sendCredentials({ clientId: 'client', encryptionKey: 'key', token: 'token' }, 'login', 'secret', 'captchaId', 'ABCD', 'JanusIB-20261117.1-')
      .then(() => undefined, (reason: unknown) => reason)
  }

  it('stops with InvalidLoginOrPasswordError when the bank rejects the credentials', async () => {
    fetchMock.patch(credentialsUrl, rejectedCredentials)

    const failure = await failureOf()
    expect(failure).toBeInstanceOf(InvalidLoginOrPasswordError)
  })

  // Model answers: no report shows these states. Each keeps the observed envelope and replaces one field, so the
  // classification stays bound to the observed code together with the response type. 1912201270 is the blocked-customer
  // code and 11 the captcha-forcing response type in the login() of the Janus web client (20261124.5671); 1 is POPUP
  // in ErrorMessageType of the Android client (3.11.0). CustomerIdentity is an observed field of the rejection answer
  // whose value never reaches a report, so a number stands in.
  const otherAnswers: Array<[string, { ErrorType: number, ErrorCode: number, ResponseType: number, Message: string, Title: string, CustomerIdentity: number }]> = [
    ['the rejection text under the blocked-customer code', { ErrorType: 1, ErrorCode: 1912201270, ResponseType: 11, Message: rejectedMessage, Title: 'UYARI', CustomerIdentity: 12345678 }],
    ['the rejection code without the captcha-forcing response type', { ErrorType: 1, ErrorCode: 1912201260, ResponseType: 1, Message: rejectedMessage, Title: 'UYARI', CustomerIdentity: 12345678 }]
  ]

  describe('[model]', () => {
    it.each(otherAnswers)('keeps %s an ordinary error whose report shows the bank code and masks the customer identity', async (_case, body) => {
      // Model invariant: an answer other than the observed rejection stays reportable; its assertion context keeps the
      // bank code and message and masks the customer identity.
      const assertion = jest.spyOn(console, 'assert')
      fetchMock.patch(credentialsUrl, { status: 400, body })

      const failure = await failureOf()
      expect(failure).toBeInstanceOf(Error)
      expect(failure).not.toBeInstanceOf(ZPAPIError)
      expect(assertion.mock.calls.filter(call => call[0] === false)).toEqual([
        [false, 'Non-successful response', { status: 400, body: { ...body, CustomerIdentity: '<number>' } }]
      ])
    })
  })
})

describe('push confirmation', () => {
  const otpUrl = 'https://example.com/auth/otp?isMobileNotification=true'
  const pollUrl = 'https://example.com/auth/token?validationType=mobileNotification'
  // Poll spacing of the official web client (PUSH_CHECK_TIME default).
  const pollIntervalSeconds = 5
  const alertText = 'Tamam düğmesine dokunduktan sonra MobilDeniz uygulamasına bir giriş bildirimi gönderilecek. Girişi tamamlamak için bildirimi onaylayın.'

  // Reduced from the auth/otp response of a successful run on 17 Nov 2026 (build 71). The log masks
  // expiresIn and pushSentId and shows only the length of maskedPhoneNumber, so these values are placeholders;
  // expiresIn: 20 is not the bank's value.
  const otpSent = { pushSentId: 'push-request-id', maskedPhoneNumber: '90505***1234', expiresIn: 20 }
  // Seen in reports of build 71 (25 Nov – 2 Dec 2026): poll answer while the notification is neither approved nor expired.
  const pendingPoll = { isSuccess: false, errorMessage: 'MOBILE_NOTIFICATION_ERROR' }
  // A successful run on 17 Nov 2026 (build 71): last poll of the approved sign-in; the session token arrives in the x-token header.
  const approvedPoll = { status: 200, headers: { 'x-token': 'confirmed-token' }, body: { isSuccess: true, errorMessage: '' } }
  // Build 71, 2 Dec 2026: last poll of a sign-in nobody approved. Customer identity, GUID and session fields are omitted.
  const expiredPoll = {
    status: 400,
    body: {
      ErrorType: 1,
      ErrorCode: 0,
      ResponseType: 0,
      Message: 'Mobil bildirim ile giriş isteğiniz zaman aşımına uğramış veya geçerliliğini yitirmiştir. Henüz ulaşan bir bildirim yoksa, uygulamayı açar açmaz bildiriminizin ekranda beklediğini görebilirsiniz.',
      Title: 'UYARI'
    }
  }

  const loaded = load()
  const { ui, errors: { BankMessageError, TemporaryError, ZPAPIError } } = loaded
  const api = createApi(loaded)
  let alert: jest.SpyInstance
  let info: jest.SpyInstance

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['performance', 'setImmediate'] })
    jest.setSystemTime(new Date('2026-11-15T00:00:00Z'))
    alert = jest.spyOn(ui, 'alert').mockResolvedValue(undefined)
    info = jest.spyOn(console, 'info').mockImplementation(() => {})
  })

  afterEach(() => {
    jest.useRealTimers()
    fetchMock.restore()
    jest.restoreAllMocks()
  })

  const confirmWithPush = async (): Promise<string> => await (api as unknown as {
    confirmWithPush: (session: Session, cryptoKey: crypto.lib.WordArray) => Promise<string>
  }).confirmWithPush({ clientId: 'client', encryptionKey: 'key', token: 'token' }, crypto.enc.Utf8.parse('0123456789abcdef'))

  // Lets pending promises run before fake time moves, so a timer is registered before it is advanced over.
  const flush = async (): Promise<void> => {
    await new Promise((resolve) => setImmediate(resolve))
  }

  // Moves fake time one second at a time, letting the request started by a timer finish before the next step.
  async function passSeconds (seconds: number): Promise<void> {
    for (let second = 0; second < seconds; second++) {
      await flush()
      jest.advanceTimersByTime(1000)
      await flush()
    }
  }

  // Model invariants: the notification follows the customer's acknowledgement, polls keep the official spacing until the bank answers,
  // and the wait ends at the bank's countdown. The log keeps the first, last and changed poll states, but not repeated pending states.
  // Transport answers are mocked; only their shape follows observed responses.
  describe('[model]', () => {
    it('sends the notification only after the customer acknowledges the alert', async () => {
      fetchMock.post(otpUrl, otpSent)
      fetchMock.patch(pollUrl, approvedPoll)
      let acknowledge: () => void = () => {}
      const acknowledgement = new Promise<void>((resolve) => { acknowledge = resolve })
      alert.mockReturnValue(acknowledgement)

      const pending = confirmWithPush()
      await flush()
      expect(alert).toHaveBeenCalledTimes(1)
      expect(alert).toHaveBeenCalledWith(alertText)
      expect(fetchMock.calls(otpUrl)).toHaveLength(0)

      acknowledge()
      await flush()
      expect(fetchMock.calls(otpUrl)).toHaveLength(1)
      await passSeconds(pollIntervalSeconds)
      await expect(pending).resolves.toBe('confirmed-token')
    })

    it('polls at the official interval until the sign-in is confirmed', async () => {
      const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
      fetchMock.post(otpUrl, otpSent)
      fetchMock.patchOnce(pollUrl, pendingPoll)
      fetchMock.patch(pollUrl, approvedPoll, { overwriteRoutes: false })

      const pending = confirmWithPush()
      await flush()
      expect(info).toHaveBeenCalledWith('Waiting for sign-in approval in MobilDeniz', { expiresIn: 20 })
      await passSeconds(pollIntervalSeconds - 1)
      expect(fetchMock.calls(pollUrl)).toHaveLength(0)
      await passSeconds(1)
      expect(fetchMock.calls(pollUrl)).toHaveLength(1)
      await passSeconds(pollIntervalSeconds - 1)
      expect(fetchMock.calls(pollUrl)).toHaveLength(1)
      await passSeconds(1)
      await expect(pending).resolves.toBe('confirmed-token')
      expect(fetchMock.calls(pollUrl)).toHaveLength(2)

      const requests = debug.mock.calls.filter(call => call[0] === 'request' && (call[1] as { url?: string }).url === pollUrl)
      const responses = debug.mock.calls.filter(call => call[0] === 'response' && (call[1] as { url?: string }).url === pollUrl)
      const verificationLogs = debug.mock.calls.filter(call => call[0] === 'verifyPush')
      expect(requests).toHaveLength(1)
      expect(responses).toHaveLength(1)
      expect(verificationLogs.map(call => (call[1] as { body: unknown }).body)).toEqual([pendingPoll, approvedPoll.body])
      expect(JSON.stringify(verificationLogs)).toContain('MOBILE_NOTIFICATION_ERROR')
      expect(JSON.stringify(verificationLogs)).not.toContain('confirmed-token')
      expect(debug.mock.calls.filter(call => call[0] === 'request' && (call[1] as { url?: string }).url === otpUrl)).toHaveLength(1)
      expect(debug.mock.calls.filter(call => call[0] === 'response' && (call[1] as { url?: string }).url === otpUrl)).toHaveLength(1)
    })

    it('stops with an instruction when the approval is not given within expiresIn', async () => {
      const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
      fetchMock.post(otpUrl, otpSent)
      fetchMock.patch(pollUrl, pendingPoll)

      const outcome = confirmWithPush().then(() => undefined, (reason: unknown) => reason)
      await flush()
      // One poll per interval up to and including the deadline, none after it.
      await passSeconds(otpSent.expiresIn)
      const failure = await outcome
      expect(failure).toBeInstanceOf(TemporaryError)
      expect(failure).toHaveProperty('message', 'MobilDeniz giriş bildirimi süre içinde onaylanmadı. Senkronizasyonu yeniden başlatın ve gelen bildirimi 20 saniye içinde onaylayın.')
      await passSeconds(pollIntervalSeconds)
      expect(fetchMock.calls(pollUrl)).toHaveLength(otpSent.expiresIn / pollIntervalSeconds)
      expect(debug.mock.calls.filter(call => call[0] === 'request' && (call[1] as { url?: string }).url === pollUrl)).toHaveLength(2)
      expect(debug.mock.calls.filter(call => call[0] === 'response' && (call[1] as { url?: string }).url === pollUrl)).toHaveLength(2)
      expect(debug.mock.calls.filter(call => call[0] === 'verifyPush')).toHaveLength(2)
    })

    it('logs a pending poll that finishes at the deadline', async () => {
      const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
      fetchMock.post(otpUrl, { ...otpSent, expiresIn: 18 })
      fetchMock.patch(pollUrl, async () => {
        await new Promise((resolve) => setTimeout(resolve, 4000))
        return pendingPoll
      })

      const outcome = confirmWithPush().then(() => undefined, (reason: unknown) => reason)
      await flush()
      await passSeconds(18)
      const failure = await outcome
      expect(failure).toBeInstanceOf(TemporaryError)
      expect(fetchMock.calls(pollUrl)).toHaveLength(2)
      expect(debug.mock.calls.filter(call => call[0] === 'verifyPush')).toHaveLength(2)
      expect(debug.mock.calls.filter(call => call[0] === 'request' && (call[1] as { url?: string }).url === pollUrl)).toHaveLength(1)
      expect(debug.mock.calls.filter(call => call[0] === 'response' && (call[1] as { url?: string }).url === pollUrl)).toHaveLength(1)
    })

    it('propagates an unexpected poll failure without polling further', async () => {
      fetchMock.post(otpUrl, otpSent)
      fetchMock.patch(pollUrl, { status: 503, body: {} })

      const outcome = confirmWithPush().then(() => undefined, (reason: unknown) => reason)
      await flush()
      await passSeconds(pollIntervalSeconds * 2)
      const failure = await outcome
      expect(failure).toBeInstanceOf(Error)
      expect(failure).not.toBeInstanceOf(ZPAPIError)
      expect(fetchMock.calls(pollUrl)).toHaveLength(1)
    })

    it('records a transport failure of a poll that is not logged and propagates the original error', async () => {
      // Model invariant: a poll between the first and the last is not logged by the network helper, so its failure is
      // recorded with its elapsed time before the original error propagates; the record holds nothing of the session.
      const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
      fetchMock.post(otpUrl, otpSent)
      fetchMock.patchOnce(pollUrl, pendingPoll)
      fetchMock.patch(pollUrl, { throws: new Error('Transport failure') }, { overwriteRoutes: false })

      const outcome = confirmWithPush().then(() => undefined, (reason: unknown) => reason)
      await flush()
      await passSeconds(pollIntervalSeconds * 2)
      const failure = await outcome
      expect(failure).toBeInstanceOf(Error)
      expect(failure).toHaveProperty('message', 'Transport failure')
      expect(failure).not.toBeInstanceOf(ZPAPIError)
      expect(fetchMock.calls(pollUrl)).toHaveLength(2)
      // The helper logged the first poll only: the failed second poll left neither a request nor a response entry.
      const pollLogs = (kind: string): unknown[][] => debug.mock.calls.filter(call => call[0] === kind && (call[1] as { url?: string }).url === pollUrl)
      expect(pollLogs('request')).toHaveLength(1)
      expect(pollLogs('response')).toHaveLength(1)
      const failureRecords = debug.mock.calls.filter(call => call[0] === 'verifyPush' && call[1] === 'request failed')
      expect(failureRecords.map(call => call[2])).toEqual([{ ms: expect.any(Number) }])
    })

    // Model answers: no report shows a rejection. The codes are the two the Janus web client (20261124.5671) ends the
    // sign-in on, read from the resolved auth/token answer; the envelope follows the observed pending poll.
    const rejectedMessage = 'MobilDeniz uygulamasında giriş bildirimi reddedildi veya iptal edildi. Senkronizasyonu yeniden başlatın ve gelen bildirimi onaylayın.'
    const rejectedPolls: Array<[string, { isSuccess: boolean, errorMessage: string }]> = [
      ['MOBILE_NOTIFICATION_CANCEL', { isSuccess: false, errorMessage: 'MOBILE_NOTIFICATION_CANCEL' }],
      ['MOBILE_SIGNATURE_CANCEL', { isSuccess: false, errorMessage: 'MOBILE_SIGNATURE_CANCEL' }]
    ]

    it.each(rejectedPolls)('stops with an instruction when the sign-in is rejected in MobilDeniz (%s)', async (_code, rejectedPoll) => {
      const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
      fetchMock.post(otpUrl, otpSent)
      fetchMock.patchOnce(pollUrl, pendingPoll)
      fetchMock.patch(pollUrl, rejectedPoll, { overwriteRoutes: false })

      const outcome = confirmWithPush().then(() => undefined, (reason: unknown) => reason)
      await flush()
      await passSeconds(pollIntervalSeconds * 2)
      // One pending answer, then the rejection; nothing follows for the rest of the countdown.
      expect(fetchMock.calls(pollUrl)).toHaveLength(2)
      await passSeconds(otpSent.expiresIn)
      expect(fetchMock.calls(pollUrl)).toHaveLength(2)
      const failure = await outcome
      expect(failure).toBeInstanceOf(TemporaryError)
      expect(failure).toHaveProperty('message', rejectedMessage)
      const verificationLogs = debug.mock.calls.filter(call => call[0] === 'verifyPush')
      expect(verificationLogs.map(call => (call[1] as { body: unknown }).body)).toEqual([pendingPoll, rejectedPoll])
      expect(JSON.stringify(verificationLogs)).toContain(rejectedPoll.errorMessage)
      expect(debug.mock.calls.filter(call => call[0] === 'request' && (call[1] as { url?: string }).url === pollUrl)).toHaveLength(1)
      expect(debug.mock.calls.filter(call => call[0] === 'response' && (call[1] as { url?: string }).url === pollUrl)).toHaveLength(1)
    })

    // Model answers for a non-success state that neither the official client nor a report names. The credentials step
    // legitimately answers isSuccess: false with an empty errorMessage, so that shape must not read as "not yet".
    const unrecognisedPolls: Array<[string, { isSuccess: boolean, errorMessage: string }]> = [
      ['an empty errorMessage', { isSuccess: false, errorMessage: '' }],
      ['an unnamed code', { isSuccess: false, errorMessage: 'MOBILE_NOTIFICATION_UNKNOWN' }]
    ]

    it.each(unrecognisedPolls)('fails as an ordinary error on a non-success answer with %s instead of polling on', async (_case, unrecognisedPoll) => {
      // Model invariant: an unrecognised state stops the wait at once, and the assertion names the state and nothing else.
      const assertion = jest.spyOn(console, 'assert')
      fetchMock.post(otpUrl, otpSent)
      fetchMock.patch(pollUrl, unrecognisedPoll)

      const outcome = confirmWithPush().then(() => undefined, (reason: unknown) => reason)
      await flush()
      await passSeconds(pollIntervalSeconds * 2)
      expect(fetchMock.calls(pollUrl)).toHaveLength(1)
      const failure = await outcome
      expect(failure).toBeInstanceOf(Error)
      expect(failure).not.toBeInstanceOf(ZPAPIError)
      expect(assertion.mock.calls.filter(call => call[0] === false)).toEqual([
        [false, 'Unexpected push verification state', { errorMessage: unrecognisedPoll.errorMessage }]
      ])
    })
  })

  it("shows the bank's message when the sign-in request expires unapproved", async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.post(otpUrl, otpSent)
    fetchMock.patchOnce(pollUrl, pendingPoll)
    fetchMock.patch(pollUrl, expiredPoll, { overwriteRoutes: false })

    const outcome = confirmWithPush().then(() => undefined, (reason: unknown) => reason)
    await flush()
    await passSeconds(pollIntervalSeconds * 2)
    const failure = await outcome
    expect(failure).toBeInstanceOf(BankMessageError)
    expect((failure as { bankMessage?: string }).bankMessage).toBe(expiredPoll.body.Message)
    await passSeconds(pollIntervalSeconds)
    expect(fetchMock.calls(pollUrl)).toHaveLength(2)
    const verificationLogs = debug.mock.calls.filter(call => call[0] === 'verifyPush')
    expect(verificationLogs.map(call => (call[1] as { body: unknown }).body)).toEqual([pendingPoll, expiredPoll.body])
    expect(JSON.stringify(verificationLogs)).toContain(expiredPoll.body.Message)
    expect(debug.mock.calls.filter(call => call[0] === 'request' && (call[1] as { url?: string }).url === pollUrl)).toHaveLength(1)
    expect(debug.mock.calls.filter(call => call[0] === 'response' && (call[1] as { url?: string }).url === pollUrl)).toHaveLength(1)
  })
})

// Each placeholder encrypts a protocol value with the session key 0123456789abcdef, the way the bank encrypts
// authenticatorType. Observed reports of builds 69 and 71 (17–23 Nov 2026) show this field only as an encrypted <string[44]>.
const authenticatorTypes = {
  mobileNotification: 'CEyyYn8njkuX4Jfmlnt4W2j1FnobkU+91LXTNqaFfHU=',
  sms: 'raecuxO/X3AQbbVK7L8brA==',
  hardToken: '1mVTww/KWMX+U7873vb4vw==',
  QR: '+vpirH6j3pb+eGZJWnaq9w==',
  mobileSignature: 'BML6Ne/W56t1vzVnepGbAA=='
}

describe('second-factor dispatch [model]', () => {
  const loaded = load()
  const { errors: { ZPAPIError } } = loaded
  const api = createApi(loaded)
  const cryptoKey = crypto.enc.Utf8.parse('0123456789abcdef')

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['performance', 'setImmediate'] })
  })

  afterEach(() => {
    jest.useRealTimers()
    fetchMock.restore()
    jest.restoreAllMocks()
  })

  // Model invariants: the decrypted protocol value selects the strategy, a known one is logged under a non-sensitive
  // key, and an unknown or undecryptable value fails as an ordinary error before any second-factor request.
  const parseAuthenticatorType = (authenticatorType: string): string => (api as unknown as {
    parseAuthenticatorType: (authenticatorType: string, cryptoKey: crypto.lib.WordArray) => string
  }).parseAuthenticatorType(authenticatorType, cryptoKey)

  // The error a call throws, or undefined when it returns.
  const failureOf = (authenticatorType: string): unknown => {
    try {
      parseAuthenticatorType(authenticatorType)
      return undefined
    } catch (error) {
      return error
    }
  }

  it('recognizes the strategies of the official client', () => {
    expect(parseAuthenticatorType(authenticatorTypes.mobileNotification)).toBe('mobileNotification')
    expect(parseAuthenticatorType(authenticatorTypes.sms)).toBe('sms')
  })

  it('fails as an ordinary error for an unsupported strategy without leaking the value', () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    for (const value of [authenticatorTypes.hardToken, authenticatorTypes.QR, authenticatorTypes.mobileSignature]) {
      const failure = failureOf(value)
      expect(failure).toBeInstanceOf(Error)
      expect(failure).not.toBeInstanceOf(ZPAPIError)
    }
    expect(debug).not.toHaveBeenCalled()
  })

  it('reports the unsupported strategy by name for the log', () => {
    // Model invariant: the decrypted protocol value is safe to log (it is a strategy name, not customer data),
    // so the report names the strategy the plugin does not implement.
    const failure = failureOf(authenticatorTypes.hardToken)
    expect(failure).toBeInstanceOf(Error)
    expect(String((failure as Error).message)).toContain('Unsupported second-factor authentication type')
    expect(String((failure as Error).message)).toContain('hardToken')
  })

  it('does not log undecryptable authenticatorType bytes', () => {
    // Model invariant: a value that is not a strategy name is never written to the log, since it may be anything.
    const message = String((failureOf(authenticatorTypes.mobileNotification.slice(0, -4) + 'AAAA') as Error).message)
    expect(message).toContain('<unreadable>')
    expect(message).not.toContain('AAAA')
  })

  it('fails as an ordinary error when authenticatorType cannot be decrypted', () => {
    for (const value of ['', 'not-a-ciphertext', authenticatorTypes.mobileNotification.slice(0, -4) + 'AAAA']) {
      const failure = failureOf(value)
      expect(failure).toBeInstanceOf(Error)
      expect(failure).not.toBeInstanceOf(ZPAPIError)
    }
  })

  it('reports a cipher failure as an unreadable strategy', () => {
    // Model invariant: crypto-js throws on plaintext it cannot decode; the report then names the unreadable
    // strategy instead of the cipher's internal error.
    const cipherFailure = new Error('Malformed UTF-8 data')
    jest.spyOn(crypto.AES, 'decrypt').mockReturnValue({ toString: () => { throw cipherFailure } } as unknown as crypto.lib.WordArray)
    const failure = failureOf(authenticatorTypes.sms)
    expect(failure).toBeInstanceOf(Error)
    expect(failure).not.toBe(cipherFailure)
    expect(failure).not.toBeInstanceOf(ZPAPIError)
    expect(String((failure as Error).message)).toContain('<unreadable>')
  })

  it('throws for an unsupported strategy even where console.assert does not throw', () => {
    // Model invariant: the strategy check never depends on the runtime's assert, so no unreadable or unknown value
    // can fall back to the push flow.
    jest.spyOn(console, 'assert').mockImplementation(() => {})
    const failure = failureOf(authenticatorTypes.hardToken)
    expect(failure).toBeInstanceOf(Error)
    expect(failure).not.toBeInstanceOf(ZPAPIError)
    expect(String((failure as Error).message)).toContain('Unsupported second-factor authentication type')
  })
})

// Model invariants: the decrypted strategy selects the second-factor requests, a known strategy is logged under a
// non-sensitive key, and an unsupported one stops before any second-factor request. login() is driven past the captcha
// to the strategy selection. The encryptionKey placeholder is the session key 0123456789abcdef encrypted with the
// production static key, so the test uses the plugin's real cipher path.
describe('second-factor selection in login [model]', () => {
  const encryptionKey = 'p3z6y3woFeX3OoqHdy4rJzJYGqdOive82Xj+bxyhk6E='
  const pushOtpUrl = 'https://example.com/auth/otp?isMobileNotification=true'
  const smsOtpUrl = 'https://example.com/auth/otp'
  const pushPollUrl = 'https://example.com/auth/token?validationType=mobileNotification'
  const smsVerifyUrl = 'https://example.com/auth/token?validationType=sms'
  const pushSent = { pushSentId: 'push-request-id', maskedPhoneNumber: '90505***1234', expiresIn: 20 }
  const smsSent = { maskedPhoneNumber: '90505***1234', expiresIn: 180 }
  const approvedPush = { status: 200, headers: { 'x-token': 'confirmed-token' }, body: { isSuccess: true } }
  const approvedSms = { status: 200, headers: { 'x-token': 'confirmed-token' }, body: { isSuccess: true } }
  const credentials = (authenticatorType: string): Record<string, unknown> => ({
    status: 200,
    body: { currentTime: '2026-11-22T10:13:21.2704009+03:00', sessionTimeout: 570, isSuccess: false, errorMessage: '', authenticatorType }
  })

  let api: DenizBankApi
  let alert: jest.SpyInstance
  let readLine: jest.SpyInstance
  let info: jest.SpyInstance
  // From the fresh module registry that the API under test belongs to.
  let ZPAPIError: ErrorsModule['ZPAPIError']

  const login = async (): Promise<Session> => {
    return await api.login({ login: 'login', password: 'password' }, false)
  }

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['performance', 'setImmediate'] })
    jest.setSystemTime(new Date('2026-11-15T00:00:00Z'))
    // The captcha needs a WebView. Its replacement is registered before the API is required, because the
    // esbuild transform does not hoist jest.mock; resetModules drops the api module cached by earlier suites.
    jest.doMock('../../captcha', () => ({ solveCaptcha: jest.fn(async () => ({ id: 'captcha-id', code: 'ABCD' })) }))
    jest.resetModules()
    const loaded = load()
    ZPAPIError = loaded.errors.ZPAPIError
    api = createApi(loaded, 'U0tob0FBeWRTWWltQ1NpSw==')
    alert = jest.spyOn(loaded.ui, 'alert').mockResolvedValue(undefined)
    readLine = jest.spyOn(loaded.ui, 'readLine').mockResolvedValue('123456')
    info = jest.spyOn(console, 'info').mockImplementation(() => {})
    VersionView.failure = undefined
    VersionView.version = '20261117.1'
    global.ZenMoney = { WebView: VersionView } as unknown as typeof ZenMoney
    fetchMock.get('https://acikdeniz.denizbank.com/', { throws: new Error('Version page was fetched over HTTP') })
    fetchMock.post('https://example.com/auth/token', { token: 'initial-token', encryptionKey })
    fetchMock.patch(pushPollUrl, approvedPush)
    fetchMock.patch(smsVerifyUrl, approvedSms)
  })

  afterEach(() => {
    jest.useRealTimers()
    fetchMock.restore()
    jest.restoreAllMocks()
    jest.dontMock('../../captcha')
  })

  it('logs the decrypted strategy and completes the push flow for mobileNotification', async () => {
    fetchMock.patch('https://example.com/auth/token', credentials(authenticatorTypes.mobileNotification), { overwriteRoutes: false })
    fetchMock.post(pushOtpUrl, pushSent)

    const pending = login()
    await new Promise((resolve) => setImmediate(resolve))
    expect(info).toHaveBeenCalledWith('Second-factor authentication type', { secondFactor: 'mobileNotification' })
    const credentialsBody = fetchMock.lastOptions('https://example.com/auth/token')?.body
    const applicationVersion = (typeof credentialsBody === 'string' ? JSON.parse(credentialsBody) : credentialsBody).applicationVersion
    expect(applicationVersion).toBe('JanusIB-20261117.1-initial-token')
    expect(fetchMock.calls('https://acikdeniz.denizbank.com/')).toHaveLength(0)
    expect(fetchMock.calls(pushOtpUrl)).toHaveLength(1)
    expect(fetchMock.calls(smsOtpUrl)).toHaveLength(0)
    expect(readLine).not.toHaveBeenCalled()
    for (let second = 0; second < 5; second++) {
      await new Promise((resolve) => setImmediate(resolve))
      jest.advanceTimersByTime(1000)
      await new Promise((resolve) => setImmediate(resolve))
    }
    await expect(pending).resolves.toEqual({
      clientId: expect.any(String),
      encryptionKey,
      token: 'confirmed-token',
      // Five seconds of polling precede the confirmation.
      createdDate: new Date('2026-11-15T00:00:05Z'),
      timeoutSeconds: 570
    })
  })

  it('logs the decrypted strategy and completes the SMS flow for sms', async () => {
    fetchMock.patch('https://example.com/auth/token', credentials(authenticatorTypes.sms), { overwriteRoutes: false })
    fetchMock.post(smsOtpUrl, smsSent)

    await expect(login()).resolves.toMatchObject({ token: 'confirmed-token', timeoutSeconds: 570 })
    expect(info).toHaveBeenCalledWith('Second-factor authentication type', { secondFactor: 'sms' })
    expect(fetchMock.calls(smsOtpUrl)).toHaveLength(1)
    expect(fetchMock.calls(pushOtpUrl)).toHaveLength(0)
    expect(alert).not.toHaveBeenCalled()
    expect(readLine).toHaveBeenCalledTimes(1)
  })

  it('stops before any second-factor request for an unsupported strategy', async () => {
    fetchMock.patch('https://example.com/auth/token', credentials(authenticatorTypes.hardToken), { overwriteRoutes: false })
    fetchMock.post(pushOtpUrl, pushSent)
    fetchMock.post(smsOtpUrl, smsSent)

    const failure = await login().then(() => undefined, (reason: unknown) => reason)
    expect(failure).toBeInstanceOf(Error)
    expect(failure).not.toBeInstanceOf(ZPAPIError)
    expect(fetchMock.calls(pushOtpUrl)).toHaveLength(0)
    expect(fetchMock.calls(smsOtpUrl)).toHaveLength(0)
    expect(alert).not.toHaveBeenCalled()
    expect(readLine).not.toHaveBeenCalled()
  })

  it('masks secrets and keeps diagnostics in the emitted credentials and SMS logs', async () => {
    // Sanitization of the emitted request/response diagnostics for the changed logging path. Model values stand in
    // for the secrets; the masked phone and the strategy name follow observed report shapes (build 71).
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.patch('https://example.com/auth/token', credentials(authenticatorTypes.sms), { overwriteRoutes: false })
    fetchMock.post(smsOtpUrl, { ...smsSent, encPhoneNumber: 'encrypted-phone-blob', sessionName: 'web-session' })
    await login()

    // Every emitted diagnostic is inspected: the network helper's request/response entries and the per-method
    // entries such as sendSmsOtp, since either path can leak.
    const emitted = debug.mock.calls.map(call => JSON.stringify(call.slice(1))).join('\n')
    const responsesFrom = (url: string): Array<{ body: unknown, headers: unknown }> => debug.mock.calls
      .filter(call => call[0] === 'response' && String((call[1] as { url?: string }).url).startsWith(url))
      .map(call => call[1] as { body: unknown, headers: unknown })

    // Secrets never reach the log in clear.
    for (const secret of ['0123456789abcdef', 'raecuxO/X3AQbbVK7L8brA==', 'encrypted-phone-blob', 'confirmed-token', 'initial-token', '123456', 'login', 'password']) {
      expect(emitted).not.toContain(secret)
    }
    // The encrypted strategy and the OTP code are masked, the masked phone and countdown stay diagnosable.
    const credentialsBody = responsesFrom('https://example.com/auth/token')[1].body as Record<string, unknown>
    expect(credentialsBody.authenticatorType).toMatch(/^<string\[\d+\]>$/)
    const otpBody = responsesFrom('https://example.com/auth/otp')[0].body as Record<string, unknown>
    expect(otpBody).toMatchObject({ maskedPhoneNumber: '90505***1234', expiresIn: 180 })
    expect(JSON.stringify(otpBody)).not.toContain('encrypted-phone-blob')
    const sendSmsOtpEntry = debug.mock.calls.find(call => call[0] === 'sendSmsOtp')?.[1] as Record<string, unknown>
    expect(sendSmsOtpEntry).toMatchObject({ maskedPhoneNumber: '90505***1234', expiresIn: 180 })
    expect(JSON.stringify(sendSmsOtpEntry)).not.toContain('encrypted-phone-blob')
    expect(emitted).toContain('validationType=sms')
    const verifyRequest = debug.mock.calls
      .filter(call => call[0] === 'request' && String((call[1] as { url?: string }).url).includes('validationType=sms'))
      .map(call => (call[1] as { body: { code: unknown } }).body.code)
    expect(verifyRequest).toEqual(['<string[24]>'])
  })
})

// Model invariants: the SMS code follows the input rules of the official clients (six digits, entered within the
// bank's countdown) and every outcome stops with the class the shared error policy assigns to it. Endpoints follow the
// official web client; no SMS customer has been observed in a report, so every transport answer below is a model.
describe('SMS confirmation [model]', () => {
  const otpUrl = 'https://example.com/auth/otp'
  const verifyUrl = 'https://example.com/auth/token?validationType=sms'
  const smsSent = { maskedPhoneNumber: '90505***1234', expiresIn: 180 }
  const approved = { status: 200, headers: { 'x-token': 'confirmed-token' }, body: { isSuccess: true } }
  const smsFormatPrompt = 'Doğrulama kodu 6 haneli olmalıdır. Cep telefonunuza gelen SMS şifresini girin'
  const expiredMessage = 'SMS doğrulama kodunun süresi doldu. Senkronizasyonu yeniden başlatarak yeni kod isteyin.'
  const rejectedMessage = 'Girdiğiniz SMS doğrulama kodu hatalı. Senkronizasyonu yeniden başlatarak yeni kod isteyin.'
  // Envelope of Janus error answers as observed in reports (ErrorType, ErrorCode, Message). Each case supplies its
  // own code; the HTTP status and the message text are model values.
  const rejectedWith = (errorCode: number): { status: number, body: Record<string, unknown> } => ({
    status: 400,
    body: { ErrorType: 1, ErrorCode: errorCode, Message: 'Model bank message' }
  })

  let api: DenizBankApi
  let readLine: jest.SpyInstance
  let info: jest.SpyInstance
  let InvalidOtpCodeError: ErrorsModule['InvalidOtpCodeError']
  let ZPAPIError: ErrorsModule['ZPAPIError']

  // The preceding suite resets the module registry, so the API is loaded together with its own ui and errors.
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['performance', 'setImmediate'] })
    jest.setSystemTime(new Date('2026-11-15T00:00:00Z'))
    const loaded = load()
    ;({ InvalidOtpCodeError, ZPAPIError } = loaded.errors)
    api = createApi(loaded)
    readLine = jest.spyOn(loaded.ui, 'readLine').mockResolvedValue('123456')
    info = jest.spyOn(console, 'info').mockImplementation(() => {})
  })

  afterEach(() => {
    jest.useRealTimers()
    fetchMock.restore()
    jest.restoreAllMocks()
  })

  // Lets the SMS request finish and the prompt open before fake time moves.
  const flush = async (): Promise<void> => {
    await new Promise((resolve) => setImmediate(resolve))
  }

  const confirmWithSms = async (): Promise<string> => await (api as unknown as {
    confirmWithSms: (session: Session, cryptoKey: crypto.lib.WordArray) => Promise<string>
  }).confirmWithSms({ clientId: 'client', encryptionKey: 'key', token: 'token' }, crypto.enc.Utf8.parse('0123456789abcdef'))

  it('sends the code to the official SMS endpoints and returns the rotated token', async () => {
    fetchMock.post(otpUrl, smsSent)
    fetchMock.patch(verifyUrl, approved)

    await expect(confirmWithSms()).resolves.toBe('confirmed-token')
    expect(fetchMock.calls(otpUrl)).toHaveLength(1)
    expect(fetchMock.calls(verifyUrl)).toHaveLength(1)
    expect(readLine).toHaveBeenCalledWith('Cep telefonunuza (90505***1234) SMS ile gönderilen doğrulama kodunu girin', { inputType: 'number' })
    // Plugin-authored diagnostics are English; the bank's countdown reaches the log.
    expect(info).toHaveBeenCalledWith('Waiting for SMS code entry', { expiresIn: 180 })
  })

  it('omits the phone hint when the bank does not report one', async () => {
    fetchMock.post(otpUrl, { expiresIn: 180 })
    fetchMock.patch(verifyUrl, approved)

    await expect(confirmWithSms()).resolves.toBe('confirmed-token')
    // The prompt follows the wording of the official client ("Cep telefonunuza gelen şifreyi giriniz.") and
    // the repo's Turkish SMS prompts; plugin-authored user text is Turkish, matching ZenMoney.locale = 'tr'.
    expect(readLine).toHaveBeenCalledWith('Cep telefonunuza SMS ile gönderilen doğrulama kodunu girin', { inputType: 'number' })
  })

  it('stops with InvalidOtpCodeError when no code is entered', async () => {
    fetchMock.post(otpUrl, smsSent)
    readLine.mockResolvedValue(null)
    const failure = await confirmWithSms().then(() => undefined, (reason: unknown) => reason)
    expect(failure).toBeInstanceOf(InvalidOtpCodeError)
    expect(fetchMock.calls(verifyUrl)).toHaveLength(0)
  })

  it('stops with InvalidOtpCodeError when the entered code is blank', async () => {
    fetchMock.post(otpUrl, smsSent)
    readLine.mockResolvedValue('   ')
    const failure = await confirmWithSms().then(() => undefined, (reason: unknown) => reason)
    expect(failure).toBeInstanceOf(InvalidOtpCodeError)
    expect(fetchMock.calls(verifyUrl)).toHaveLength(0)
  })

  it('propagates an unexpected SMS server failure without prompting or verifying', async () => {
    fetchMock.post(otpUrl, { status: 500, body: {} })
    const failure = await confirmWithSms().then(() => undefined, (reason: unknown) => reason)
    expect(failure).toBeInstanceOf(Error)
    expect(failure).not.toBeInstanceOf(ZPAPIError)
    expect(readLine).toHaveBeenCalledTimes(0)
  })

  it("stops with InvalidOtpCodeError on the bank's invalid-OTP code", async () => {
    // 1716 is the invalid SMS OTP code of both official clients (web smsotp module, callLoginService; Android 3.11.0
    // ErrorCodeType.INVALID_SMS_OTP). Only the code is evidence-based: no report shows this answer yet.
    fetchMock.post(otpUrl, smsSent)
    fetchMock.patch(verifyUrl, rejectedWith(1716))

    const failure = await confirmWithSms().then(() => undefined, (reason: unknown) => reason)
    expect(failure).toBeInstanceOf(InvalidOtpCodeError)
    expect(failure).toHaveProperty('message', rejectedMessage)
    expect(fetchMock.calls(verifyUrl)).toHaveLength(1)
  })

  it('fails as an ordinary error on a bank code without a classified meaning', async () => {
    // 232323 is MAX_WRONG_SMS_OTP_ATTEMPT of the Android client. No report shows its answer, so it stays reportable.
    fetchMock.post(otpUrl, smsSent)
    fetchMock.patch(verifyUrl, rejectedWith(232323))

    const failure = await confirmWithSms().then(() => undefined, (reason: unknown) => reason)
    expect(failure).toBeInstanceOf(Error)
    expect(failure).not.toBeInstanceOf(ZPAPIError)
  })

  it('keeps the invalid-OTP code an ordinary error on the SMS request', async () => {
    // Model invariant: the invalid-OTP classification is bound to the verification call; a failure of the SMS request
    // itself has no classified meaning yet.
    fetchMock.post(otpUrl, rejectedWith(1716))

    const failure = await confirmWithSms().then(() => undefined, (reason: unknown) => reason)
    expect(failure).toBeInstanceOf(Error)
    expect(failure).not.toBeInstanceOf(ZPAPIError)
    expect(readLine).toHaveBeenCalledTimes(0)
  })

  it('fails as an ordinary error when the verified response carries no token', async () => {
    fetchMock.post(otpUrl, smsSent)
    fetchMock.patch(verifyUrl, { status: 200, body: { isSuccess: true } })
    const failure = await confirmWithSms().then(() => undefined, (reason: unknown) => reason)
    expect(failure).toBeInstanceOf(Error)
    expect(failure).not.toBeInstanceOf(ZPAPIError)
  })

  it('fails as an ordinary error when the bank answers isSuccess false', async () => {
    fetchMock.post(otpUrl, smsSent)
    fetchMock.patch(verifyUrl, { status: 200, body: { isSuccess: false, errorMessage: 'X' } })
    const failure = await confirmWithSms().then(() => undefined, (reason: unknown) => reason)
    expect(failure).toBeInstanceOf(Error)
    expect(failure).not.toBeInstanceOf(ZPAPIError)
  })

  it('accepts the empty success body of the official clients', async () => {
    // Both official clients treat any resolved answer as success: the Android app declares an empty response body for
    // validateSmsOtp and the web client sets isSuccess itself for the SMS flow. The session token arrives in x-token.
    fetchMock.post(otpUrl, smsSent)
    fetchMock.patch(verifyUrl, { status: 200, headers: { 'x-token': 'confirmed-token' }, body: '' })

    await expect(confirmWithSms()).resolves.toBe('confirmed-token')
    expect(fetchMock.calls(verifyUrl)).toHaveLength(1)
  })

  it('prompts again for an entry that is not six digits and verifies only the six-digit entry', async () => {
    // Both official clients submit exactly six digits (web maxLength 6 with a disabled button below it; Android
    // length() == 6).
    fetchMock.post(otpUrl, smsSent)
    fetchMock.patch(verifyUrl, approved)
    readLine.mockResolvedValueOnce('12345').mockResolvedValueOnce('123456')

    await expect(confirmWithSms()).resolves.toBe('confirmed-token')
    expect(readLine).toHaveBeenCalledTimes(2)
    expect(readLine.mock.calls[1][0]).toBe(smsFormatPrompt)
    expect(fetchMock.calls(verifyUrl)).toHaveLength(1)
  })

  it('sends the third entry as typed when its format is still wrong', async () => {
    // Model invariant: the format correction is bounded, so a wrong format cannot trap the customer in prompts.
    fetchMock.post(otpUrl, smsSent)
    fetchMock.patch(verifyUrl, approved)
    readLine.mockResolvedValueOnce('12345').mockResolvedValueOnce('1234').mockResolvedValueOnce('1234567')

    await expect(confirmWithSms()).resolves.toBe('confirmed-token')
    expect(readLine).toHaveBeenCalledTimes(3)
    expect(fetchMock.calls(verifyUrl)).toHaveLength(1)
  })

  it('stops with InvalidOtpCodeError when the code is entered after the countdown', async () => {
    // The web client disables the code field when the expiresIn timer ends and offers a new SMS instead. The bank's
    // answer to a stale code is not observed, so nothing is sent.
    fetchMock.post(otpUrl, smsSent)
    let enter: (code: string) => void = () => {}
    readLine.mockReturnValue(new Promise<string | null>((resolve) => { enter = resolve }))

    const outcome = confirmWithSms().then(() => undefined, (reason: unknown) => reason)
    await flush()
    expect(readLine).toHaveBeenCalledTimes(1)
    jest.setSystemTime(new Date('2026-11-15T00:03:01Z'))
    enter('123456')

    const failure = await outcome
    expect(failure).toBeInstanceOf(InvalidOtpCodeError)
    expect(failure).toHaveProperty('message', expiredMessage)
    expect(fetchMock.calls(verifyUrl)).toHaveLength(0)
  })
})
