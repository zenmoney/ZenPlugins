import { fetch } from '../../common/network'

export async function fetchReceiptPdf (url: string): Promise<ArrayBuffer> {
  const response = await fetch(url, {
    binaryResponse: true,
    sanitizeRequestLog: { headers: { Cookie: true, Authorization: true } },
    sanitizeResponseLog: { headers: { 'Set-Cookie': true } }
  })
  assert(response.status === 200, 'Unexpected Posmatic response', { status: response.status })
  assert(response.body instanceof ArrayBuffer && response.headers['content-type'] === 'application/pdf', 'Expected a Posmatic receipt PDF')
  return response.body
}
