import qs from 'querystring'
import { fetchJson } from '../../common/network'

export async function verifyInvoice (params: { iic: string, tin: string, dateTimeCreated: string }): Promise<unknown> {
  const headers = { Cookie: true, 'Set-Cookie': true, Authorization: true }
  const response = await fetchJson('https://efiskalizimi-app.tatime.gov.al/invoice-check/api/verifyInvoice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    stringify: qs.stringify,
    body: params,
    sanitizeRequestLog: { headers },
    sanitizeResponseLog: { headers, body: { buyer: true, iicSignature: true } }
  })
  assert(response.status === 200, 'Unexpected Tatime verification status', { status: response.status })
  return response.body
}
