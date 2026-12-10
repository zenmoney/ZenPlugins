import * as XLSX from 'xlsx'
import { parseDocument } from '..'

// Workbook order, displayed values and cell positions must survive the host's JSON boundary.
it('[model] preserves ordered sheets, formatting and empty cells in the text and JSON projections', async () => {
  const workbook = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet([['First', null, 'Last'], [], [42, true, 1.5]])
  sheet.A3.z = '0000'
  sheet.C3.z = '0.00'
  XLSX.utils.book_append_sheet(workbook, sheet, 'Z')
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Next']]), 'A')
  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
  const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const result = await parseDocument({ blob })
  expect(result).toStrictEqual({
    documentParserId: 'excel',
    text: 'First\t\tLast\n\t\t\n0042\tTRUE\t1.50\n\nNext',
    sheets: [
      { name: 'Z', rows: [['First', '', 'Last'], ['', '', ''], ['0042', 'TRUE', '1.50']] },
      { name: 'A', rows: [['Next']] }
    ]
  })
  expect(JSON.parse(JSON.stringify(result))).toStrictEqual(result)
})

// SheetJS can read plain text as a workbook, but this plugin accepts only the declared Excel MIME types.
it('[model] declines an unsupported MIME type before loading the file', async () => {
  const blob = new Blob(['a,b'], { type: 'text/csv' })
  const read = jest.spyOn(blob, 'arrayBuffer')
  await expect(parseDocument({ blob })).resolves.toBeNull()
  expect(read).not.toHaveBeenCalled()
})
