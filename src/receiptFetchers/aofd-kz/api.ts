import { fetchPage, fetchFragment } from './fetchApi'
import { receiptUrl } from './code'

export async function fetchReceipt (code: string): Promise<{ status: 'found', data: string } | { status: 'notApplicable' }> {
  const match = code.match(receiptUrl)
  if (match === null) return { status: 'notApplicable' }
  const page = await fetchPage(code)
  if (!page.includes('id="ticket_captcha_container"')) return { status: 'found', data: page }
  // The ticket page supplies this alternative for clients without the external browser script.
  assert(page.includes('requestTicket(null, true)') && page.includes('params.captcha_skip'), 'Unsupported AOFD verification page')
  const [, i, f, s, t] = match
  return { status: 'found', data: await fetchFragment({ t, s, i, f }) }
}
