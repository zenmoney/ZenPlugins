import { hasHost, queryParams } from '../../common/receiptFetcher/receipt'
import { verifyInvoice } from './fetchApi'
export async function fetchReceipt (code: string): Promise<{ status: 'found', data: unknown, localTimestamp?: string } | { status: 'notApplicable' | 'notFound' | 'pending' }> {
  const legacy = /^https:\/\/efi\.tax\.gov\.me\/ic\/#\/verify\?/i.test(code)
  if (!legacy && !hasHost(code, ['mapr.tax.gov.me'])) return { status: 'notApplicable' }
  const { iic, crtd, tin } = queryParams(code.replace(/\+/g, '%2B'))
  if (typeof iic !== 'string' || iic.length === 0 || typeof crtd !== 'string' || crtd.length === 0 || typeof tin !== 'string' || tin.length === 0) return { status: 'notApplicable' }
  if (legacy && (!/^[\da-f]{32}$/i.test(iic) || !/^\d{8}$/.test(tin) ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(crtd))) return { status: 'notApplicable' }
  const data = await verifyInvoice({ iic, dateTimeCreated: crtd, tin })
  return data === null ? { status: 'notFound' } : { status: 'found', data, ...(legacy ? { localTimestamp: crtd } : {}) }
}
