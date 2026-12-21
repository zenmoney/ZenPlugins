import qs from 'querystring'
import { fetchJson } from '../../common/network'

export async function fetchReceipt (parameters: Record<string, string>): Promise<unknown> {
  const response = await fetchJson(`https://cabinet.kofd.kz/api/tickets?${qs.stringify(parameters)}`)
  assert(response.status >= 200 && response.status < 300, 'Unexpected receipt HTTP status', { status: response.status })
  return response.body
}

export async function resolveWebcheck (id: string, number: string, dt: string): Promise<unknown> {
  const headers = { Cookie: true, 'Set-Cookie': true, Authorization: true }
  const response = await fetchJson('https://webcheck.kz/api/find/?' + qs.stringify({ id, number, dt }), {
    sanitizeRequestLog: { headers },
    sanitizeResponseLog: { headers }
  })
  assert(response.status === 200, 'Unexpected Webcheck status', { status: response.status })
  return response.body
}
