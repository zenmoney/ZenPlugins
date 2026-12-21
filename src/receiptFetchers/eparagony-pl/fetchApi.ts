import { fetchJson } from '../../common/network'

// The public HUB viewer (receipts.220a7dea.js) reads structured fiscal data from /info.
export async function fetchDocuments (id: string): Promise<unknown> {
  const headers = { Cookie: true, 'Set-Cookie': true, Authorization: true }
  const response = await fetchJson(`https://api.eparagony.pl/documents/resource/${id}/info`, {
    sanitizeRequestLog: { headers },
    sanitizeResponseLog: { headers }
  })
  assert(response.status === 200, 'Unexpected eparagony resource status', { status: response.status })
  return response.body
}
