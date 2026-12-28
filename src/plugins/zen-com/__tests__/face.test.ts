import { EventEmitter } from 'events'
import { headerMask } from '../request'
import { UserInteractionError } from '../../../errors'
import type { WebViewNavigationPolicy, WebViewRequestLogOptions } from '../../../common/webView'

const mockView = { show: jest.fn(), close: jest.fn(), goto: jest.fn(), setContent: jest.fn(), on: jest.fn(), off: jest.fn(), navigationPolicy: null }
const mockCreate = jest.fn(() => mockView)
const mockPolicy = jest.fn((policy: unknown, _options?: unknown) => policy)
jest.mock('../../../common/webView', () => ({
  WebView: Object.assign(mockCreate, {
    NavigationAction: { LOAD: undefined, BLOCK: true, OPEN_EXTERNAL: 2 }, createNavigationPolicy: mockPolicy
  })
}))
const { presentFaceVerification } = jest.requireActual<typeof import('../face')>('../face')
const idenfy = { url: 'https://face.authentication.idenfy.com/?token=model-face-token', secret: 'model-face-token' }

// Model browser lifecycle only. User dismissal never establishes bank success.
describe('ZEN.COM iDenfy browser lifecycle [model]', () => {
  let events: EventEmitter
  let launchAction: unknown
  beforeEach(() => {
    jest.resetAllMocks()
    launchAction = undefined
    events = new EventEmitter()
    mockCreate.mockReturnValue(mockView)
    mockPolicy.mockImplementation((policy: unknown) => policy)
    mockView.on.mockImplementation((name: string, callback: () => void) => events.on(name, callback))
    mockView.off.mockImplementation((name: string, callback: () => void) => events.off(name, callback))
    mockView.goto.mockImplementation(async () => { events.emit('close') })
    mockView.setContent.mockImplementation(async () => {
      const policy = mockView.navigationPolicy as unknown as WebViewNavigationPolicy
      launchAction = await policy({ url: 'https://face.authentication.idenfy.com/?token=model-face-token', method: 'GET', headers: {}, source: 'webView' })
      events.emit('close')
    })
  })
  afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers() })
  it('stops background execution before constructing a browser', async () => {
    await expect(presentFaceVerification(idenfy, true)).rejects.toBeInstanceOf(UserInteractionError)
    expect(mockCreate).not.toHaveBeenCalled()
  })
  it('offers the official face UI in the external browser and masks navigation logs', async () => {
    await presentFaceVerification(idenfy, false)
    expect(mockView.setContent).toHaveBeenCalledWith(expect.stringContaining('href="https://face.authentication.idenfy.com/?token=model-face-token"'), expect.objectContaining({ baseURL: 'https://face.authentication.idenfy.com/' }))
    expect(mockView.goto).not.toHaveBeenCalled()
    const policy = mockView.navigationPolicy as unknown as WebViewNavigationPolicy
    expect(launchAction).toBe(2)
    expect(policy({ url: 'https://example.test/?token=model-face-token', method: 'GET', headers: {}, source: 'webView' })).toBe(true)
    expect(policy({ url: 'https://face.authentication.idenfy.com/?token=another-token', method: 'GET', headers: {}, source: 'webView' })).toBe(true)
    expect(mockPolicy).toHaveBeenCalledWith(expect.any(Function), { sanitizeRequestLog: { url: expect.any(Function), headers: headerMask } })
    expect(mockView.off).toHaveBeenCalledWith('close', expect.any(Function))
    expect(mockView.close).not.toHaveBeenCalled()
  })
  it('preserves a navigation failure when closing also fails', async () => {
    const error = new Error('Model face navigation failure')
    mockView.goto.mockRejectedValue(error)
    mockView.setContent.mockRejectedValue(error)
    mockView.close.mockRejectedValue(new Error('Model close failure'))
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(presentFaceVerification(idenfy, false)).rejects.toBe(error)
    expect(mockView.close).toHaveBeenCalledTimes(1)
  })
  it('masks navigation credentials while preserving diagnostic headers and query fields', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    const { createNavigationPolicy } = jest.requireActual<typeof import('../../../common/webView')>('../../../common/webView')
    mockPolicy.mockImplementation((handler: unknown, options?: unknown) => createNavigationPolicy(handler as WebViewNavigationPolicy, options as WebViewRequestLogOptions))
    mockView.setContent.mockImplementation(async () => {
      const policy = mockView.navigationPolicy as unknown as WebViewNavigationPolicy
      await policy({ url: 'https://face.authentication.idenfy.com/?token=model-face-token&locale=en', method: 'GET', headers: { Cookie: 'model-provider-cookie', Authorization: 'model-provider-authorization', 'Request-Id': 'model-navigation-id' }, source: 'webView' })
      await policy({ url: 'https://face.authentication.idenfy.com/?token=model-face-token', method: 'GET', headers: {}, source: 'webView' })
      events.emit('close')
    })
    await presentFaceVerification(idenfy, false)
    const logs = JSON.stringify(debug.mock.calls)
    expect(logs).not.toContain('model-face-token')
    expect(logs).not.toContain('model-provider-cookie')
    expect(logs).not.toContain('model-provider-authorization')
    expect(logs).toContain('model-navigation-id')
    expect(logs).toContain('locale=en')
    expect(logs).toContain('face.authentication.idenfy.com')
  })
  it('opens a Veriff session page externally and masks its path token in navigation logs', async () => {
    // Veriff carries the session token in the URL path, not in a query field.
    const veriff = { url: 'https://eu.veriff.com/v/model-veriff-token', secret: 'model-veriff-token' }
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    const { createNavigationPolicy } = jest.requireActual<typeof import('../../../common/webView')>('../../../common/webView')
    mockPolicy.mockImplementation((handler: unknown, options?: unknown) => createNavigationPolicy(handler as WebViewNavigationPolicy, options as WebViewRequestLogOptions))
    let action: unknown
    mockView.setContent.mockImplementation(async () => {
      const policy = mockView.navigationPolicy as unknown as WebViewNavigationPolicy
      action = await policy({ url: veriff.url, method: 'GET', headers: {}, source: 'webView' })
      events.emit('close')
    })
    await presentFaceVerification(veriff, false)
    expect(action).toBe(2)
    expect(mockView.setContent).toHaveBeenCalledWith(expect.stringContaining('href="https://eu.veriff.com/v/model-veriff-token"'), expect.objectContaining({ baseURL: 'https://eu.veriff.com/' }))
    const logs = JSON.stringify(debug.mock.calls)
    expect(logs).not.toContain('model-veriff-token')
    expect(logs).toContain('eu.veriff.com')
  })
  it('requests the external browser once when the session page navigation repeats', async () => {
    const veriff = { url: 'https://eu.veriff.com/v/model-veriff-token', secret: 'model-veriff-token' }
    const actions: unknown[] = []
    mockView.setContent.mockImplementation(async () => {
      const policy = mockView.navigationPolicy as unknown as WebViewNavigationPolicy
      actions.push(await policy({ url: veriff.url, method: 'GET', headers: {}, source: 'webView' }))
      actions.push(await policy({ url: veriff.url, method: 'GET', headers: {}, source: 'webView' }))
      events.emit('close')
    })
    await presentFaceVerification(veriff, false)
    expect(actions).toEqual([2, true])
  })
  it('does not progress when the launcher is dismissed before opening verification', async () => {
    mockView.setContent.mockImplementation(async () => { events.emit('close') })
    await expect(presentFaceVerification(idenfy, false)).rejects.toThrow('browser was not opened')
  })
  it('times out an unfinished view and closes it', async () => {
    jest.useFakeTimers({ doNotFake: ['performance'] })
    mockView.goto.mockResolvedValue(undefined)
    mockView.setContent.mockResolvedValue(undefined)
    const result = presentFaceVerification(idenfy, false).catch(error => error as unknown)
    for (let i = 0; i < 6; i++) await Promise.resolve()
    jest.advanceTimersByTime(300000)
    await expect(result).resolves.toMatchObject({ message: 'ZEN.COM face verification window timed out' })
    expect(mockView.close).toHaveBeenCalledTimes(1)
  })
})
