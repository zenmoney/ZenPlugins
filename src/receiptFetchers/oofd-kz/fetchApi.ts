import { fetch, fetchJson } from '../../common/network'
import qs from 'querystring'

export async function fetchConsumerPage (parameters: Record<string, string>): Promise<{ body: string, url: string }> {
  return await fetchPublicPage('https://consumer.oofd.kz/?' + qs.stringify({ i: parameters.fiscalNumber, f: parameters.cashboxNumber, s: parameters.totalSum, t: parameters.purchaseTime }))
}

export async function fetchPublicPage (code: string): Promise<{ body: string, url: string }> {
  const response = await fetch(code.replace(/^http:/, 'https:'))
  assert(response.status >= 200 && response.status < 300, 'Unexpected receipt HTTP status', { status: response.status })
  assert(typeof response.body === 'string', 'Expected receipt response text')
  assert(typeof response.url === 'string', 'Unexpected receipt response URL')
  return { body: response.body, url: response.url }
}

export async function fetchReceipt (path: string): Promise<unknown> {
  const response = await fetchJson(`https://consumer.oofd.kz/api/tickets${path}`)
  assert(response.status >= 200 && response.status < 300, 'Unexpected receipt HTTP status', { status: response.status })
  return response.body
}

export async function lookupReceipt (parameters: { i: string, f: string, s: string, t: string }): Promise<unknown> {
  const headersMask = { Authorization: true, Cookie: true, 'Set-Cookie': true }
  const response = await fetchJson('https://consumer.oofd.kz/api/consumer-proxy/api/tickets/get-by-url?' + qs.stringify(parameters), {
    headers: { 'Content-Type': 'application/json' },
    sanitizeRequestLog: { headers: headersMask },
    sanitizeResponseLog: {
      headers: headersMask,
      body: {
        ticket: {
          customerIinOrBin: true,
          customerEmail: true,
          customerPhone: true,
          operator: { name: true },
          // The binary protocol copies can duplicate personal data from the decoded fields.
          requestPayload: true,
          payload: true,
          responsePayload: true
        }
      }
    }
  })
  assert(response.status >= 200 && response.status < 300, 'Unexpected receipt HTTP status', { status: response.status })
  return response.body
}

// Webkassa SPA main.2738740558439b6d.js uses CashTape80 (0) for the public ticket.
export async function fetchPrintFormat (cashboxUniqueNumber: string, shiftNumber: string, externalCheckNumber: string): Promise<unknown> {
  const headers = { Authorization: true, Cookie: true, 'Set-Cookie': true }
  const response = await fetchJson('https://my.webkassa.kz/api-history/Ticket/PrintFormatByExternalNumber', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept-Language': 'kk', 'Secondary-Language': 'ru' },
    body: { cashboxUniqueNumber, paperKind: 0, shiftNumber, externalCheckNumber },
    sanitizeRequestLog: { headers },
    sanitizeResponseLog: { headers }
  })
  assert(response.status === 200, 'Unexpected Webkassa print status', { status: response.status })
  return response.body
}
