import qs from 'querystring'
import { fetch } from '../../common/network'

export async function fetchPage (url: string, headers: Record<string, string> = {}): Promise<string> {
  const mask = { Authorization: true, Cookie: true, 'Set-Cookie': true }
  const response = await fetch(url, {
    headers,
    sanitizeRequestLog: { headers: mask },
    sanitizeResponseLog: {
      headers: mask,
      body: (body: unknown) => typeof body === 'string' ? body.replace(/(<input\b[^>]*\bname="_csrf_token"[^>]*\bvalue=")[^"]*"/gi, '$1<redacted>"') : body
    }
  })
  assert(response.status === 200 && typeof response.body === 'string', 'Unexpected AOFD page', { status: response.status })
  return response.body
}

export async function fetchFragment (params: { t: string, s: string, i: string, f: string }): Promise<string> {
  const query = qs.stringify({ ...params, fragment: '1', captcha_skip: '1' })
  return await fetchPage('https://cabinet.aofd.kz/t?' + query, { 'X-Requested-With': 'XMLHttpRequest' })
}
