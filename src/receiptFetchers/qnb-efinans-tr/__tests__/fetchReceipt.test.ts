import type { WebViewNavigationPolicy } from '../../../common/webView'
import { UserInteractionError } from '../../../errors'
import type { Receipt } from '../../../types/receiptFetcher'
import { invoiceUrl } from '../code'

jest.mock('../converters', () => ({ convertReceipt: jest.fn() }))
const { fetchReceipt } = jest.requireActual<typeof import('../index')>('../index')
const { convertReceipt } = jest.requireMock<typeof import('../converters')>('../converters')

// QR from receipts.csv.gz and the HTML frame URL observed in QNB's viewer
// on 2026-12-21. Keep only the identity for the modeled converter boundary.
const url = 'https://earsiv.efinans.com.tr/earsiv/goruntule.jsp?vkn=6200031354&uuid=1de13813-a1c9-41d9-96d7-91f36159668d'
const frameUrl = 'https://earsiv.efinans.com.tr/earsiv/earsivDisplay//?vkn=6200031354&uuid=1de13813-a1c9-41d9-96d7-91f36159668d&goruntulemeTipi=2'
const args = { code: { format: 'qr' as const, value: url }, isInBackground: false }
const receipt: Receipt = {
  completeness: 'full',
  id: '1de13813-a1c9-41d9-96d7-91f36159668d',
  merchant: { identifiers: [{ value: '6200031354', scheme: 'VKN', countryCode: 'TR' }] },
  issuedAt: { date: '2023-03-06' },
  operation: 'unknown',
  currency: 'TRY',
  items: [{ name: 'Item', quantity: '1', totalAmount: '1' }],
  totalAmount: '1'
}

const construct = Object.assign(jest.fn(), { NavigationAction: { LOAD: undefined, BLOCK: true } })

class Viewer {
  private policy: WebViewNavigationPolicy | null = null
  dismiss!: () => void

  constructor () {
    construct.mockReturnValue(this)
  }

  get navigationPolicy (): WebViewNavigationPolicy | null { return this.policy }
  set navigationPolicy (value: WebViewNavigationPolicy | null) { this.policy = value }
  goto = jest.fn(async () => {})
  async url (): Promise<string> { return url }
  on (_event: string, handler: () => void): void { this.dismiss = handler }
  off = jest.fn()
  show = jest.fn(async () => {})
  evaluate = jest.fn(async (): Promise<unknown> => ({}))
  isClosed = jest.fn(async () => false)
  close = jest.fn(async () => {})
}

beforeEach(() => {
  construct.mockReset()
  jest.mocked(convertReceipt).mockReset().mockReturnValue(receipt)
  Object.assign(globalThis, { ZenMoney: { locale: 'en', WebView: construct } })
})
afterEach(() => { jest.restoreAllMocks() })

// The display frame by itself does not initiate a buyer verification.
test('declines the internal frame URL without opening the viewer', async () => {
  expect(invoiceUrl.test(frameUrl)).toBe(false)
  await expect(fetchReceipt({ ...args, code: { ...args.code, value: frameUrl } })).resolves.toEqual({ status: 'notApplicable' })
  expect(construct).not.toHaveBeenCalled()
})

// A background lookup must stop before asking QNB to initiate a CAPTCHA.
test('[model] requests foreground interaction before loading the viewer', async () => {
  await expect(fetchReceipt({ ...args, isInBackground: true })).rejects.toBeInstanceOf(UserInteractionError)
  expect(construct).not.toHaveBeenCalled()
})

// Only the scanned viewer and its own invoice should be navigable. Emitted
// navigation logs must retain the public lookup URL but hide session headers.
test('[model] shows the buyer form and restricts navigation to this invoice', async () => {
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  const viewer = new Viewer()
  const navigate = async (target: string): Promise<unknown> => await viewer.navigationPolicy?.({
    url: target,
    method: 'GET',
    source: 'webView',
    headers: { Cookie: 'sid=secret', Authorization: 'Bearer secret', 'Set-Cookie': 'sid=secret', Referer: 'https://example.org/secret', Accept: 'text/html' }
  })
  const goto = viewer.goto.mockImplementation(async () => {
    await expect(navigate(url)).resolves.toBeUndefined()
    await expect(navigate('about:blank')).resolves.toBeUndefined()
    await expect(navigate('https://example.org/')).resolves.toBe(true)
  })
  const payload = {}
  viewer.evaluate.mockImplementation(async () => {
    expect(viewer.show).toHaveBeenCalledTimes(1)
    await expect(navigate(frameUrl)).resolves.toBeUndefined()
    return payload
  })
  await expect(fetchReceipt(args)).resolves.toEqual({ status: 'found', receipt })
  expect(goto).toHaveBeenCalledWith(url, expect.anything())
  expect(viewer.evaluate).toHaveBeenCalledWith(expect.any(Function), frameUrl)
  expect(convertReceipt).toHaveBeenCalledWith(payload)
  expect(viewer.close).toHaveBeenCalledTimes(1)
  expect(debug).toHaveBeenCalledWith('request', expect.objectContaining({
    url: frameUrl, method: 'GET', source: 'webView', headers: expect.objectContaining({ Accept: 'text/html' })
  }))
  expect(JSON.stringify(debug.mock.calls)).not.toContain('secret')
})

// The same seller may issue different invoices. Both identifiers must match.
test.each([
  { id: 'another document' },
  { merchant: { identifiers: [{ scheme: 'VKN', value: 'another seller' }] } }
])('[model] rejects mismatched invoice identity %j', async mismatch => {
  const viewer = new Viewer()
  jest.mocked(convertReceipt).mockReturnValue({ ...receipt, ...mismatch })
  await expect(fetchReceipt(args)).rejects.toThrow('Invoice does not match')
  expect(viewer.close).toHaveBeenCalledTimes(1)
})

// Closing the window must release the caller even if the frame never loads.
test('[model] stops waiting when the viewer closes during verification', async () => {
  const viewer = new Viewer()
  viewer.evaluate.mockImplementation(async () => {
    viewer.isClosed.mockResolvedValue(true)
    viewer.dismiss()
    return await new Promise(() => {})
  })
  await expect(fetchReceipt(args)).rejects.toThrow('Invoice viewer closed')
  expect(convertReceipt).not.toHaveBeenCalled()
  expect(viewer.close).not.toHaveBeenCalled()
})

// A cleanup failure must not mask a reportable original error.
test('[model] preserves a frame failure if closing the viewer also fails', async () => {
  const viewer = new Viewer()
  const error = new Error('frame failed')
  viewer.evaluate.mockRejectedValue(error)
  viewer.close.mockRejectedValue(new Error('close failed'))
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
  await expect(fetchReceipt(args)).rejects.toBe(error)
  expect(warn).toHaveBeenCalledWith('Failed to close e-Arşiv viewer after an earlier failure')
})
