import fs from 'fs'
import path from 'path'
import fetchMock from 'fetch-mock'
import { fetchReceipt } from '../index'
import { manifest } from '../ZenmoneyManifest'
import { convertReceipt } from '../converters'
import text from './convertReceipt-01.json'

// receipts.csv.gz, 2026-12-21. The printed code omits the scheme.
// The corresponding HTTPS response is the original unmodified document.
const code = { format: 'qr' as const, value: 'dashboards.posmatic.eu/b/16351/E60BCA40-CE0D-48C7-95BB-35BA39E8ABDD' }
const url = 'https://' + code.value

beforeEach(() => {
  (fetchMock as typeof fetchMock & { setImplementations: (implementations: { Response: typeof Response }) => void }).setImplementations({ Response })
  Object.assign(globalThis, { ZenMoney: { locale: 'de', features: { binaryResponseBody: true } } })
  fetchMock.catch(() => { throw new Error('Unexpected receipt request') })
})
afterEach(() => { fetchMock.restore(); jest.restoreAllMocks() })

test('matches the printed QR and parses the actual PDF over HTTPS in the background', async () => {
  const matcher = manifest.capabilities.fetchReceipt?.matcher
  expect(matcher instanceof RegExp && matcher.test(code.value)).toBe(true)
  const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
  const pdf = new Uint8Array(fs.readFileSync(path.join(__dirname, 'convertReceipt-01.pdf')))
  fetchMock.getOnce(url, new Response(pdf, { headers: { 'Content-Type': 'application/pdf', 'Set-Cookie': 'session=synthetic-secret' } }))
  await expect(fetchReceipt({ code, isInBackground: true })).resolves.toEqual({ status: 'found', receipt: convertReceipt(text, '16351') })
  expect(debug).toHaveBeenCalledWith('request', expect.objectContaining({ url }))
  expect(debug).toHaveBeenCalledWith('response', expect.objectContaining({ status: 200 }))
  expect(JSON.stringify(debug.mock.calls)).not.toContain('synthetic-secret')
})

// The scanned host is not a general-purpose PDF URL.
test('[model] declines an unrelated site without a request', async () => {
  const other = { ...code, value: 'https://example.org/' + code.value }
  await expect(fetchReceipt({ code: other, isInBackground: false })).resolves.toEqual({ status: 'notApplicable' })
  expect(fetchMock.called()).toBe(false)
})

// A transport error must remain visible to the caller.
test('[model] propagates the original HTTPS failure', async () => {
  const error = new Error('Offline')
  fetchMock.getOnce(url, { throws: error })
  await expect(fetchReceipt({ code: { ...code, value: url }, isInBackground: false })).rejects.toBe(error)
})
