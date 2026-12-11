import * as XLSX from 'xlsx'
import type { ParseDocument } from '..'
import type { ExcelDocument } from './output'
import { mimeTypes } from './mimeTypes'

export const parseDocument: ParseDocument<ExcelDocument> = async ({ blob }) => {
  if (!mimeTypes.some(type => type === blob.type)) return null

  // The host Blob may return an ArrayBuffer from another JavaScript realm.
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const workbook = XLSX.read(bytes, { type: 'array', cellDates: false })
  const sheets = workbook.SheetNames.map(name => {
    const sheet = workbook.Sheets[name]
    if (sheet == null) throw new Error('Missing Excel worksheet')
    const rows = XLSX.utils.sheet_to_json<Array<string | null>>(sheet, {
      header: 1, raw: false, defval: '', blankrows: true
    }).map(row => Array.from(row, cell => cell ?? ''))
    return { name, rows }
  })
  const text = sheets.map(sheet => sheet.rows.map(row => row.join('\t')).join('\n')).join('\n\n')
  return { documentParserId: 'excel', text, sheets }
}
