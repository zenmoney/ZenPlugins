import { parseStatements } from '..'
import type { StatementDocument } from '../..'
import type { manifest } from '../ZenmoneyManifest'
import certificate from './api/goldBalanceCertificate.json'

function document (fileId: string, text: string): StatementDocument<typeof manifest> {
  return { fileId, blob: new Blob([], { type: 'application/pdf' }), parsedContent: { documentParserId: 'pdf-text', text } }
}

// The same source occurs twice among unrelated inputs. Compare the entire staged result.
it('imports the Kaspi certificate once and declines unrelated documents in the same call', async () => {
  assert(typeof certificate === 'string', 'Expected statement text')
  const first = document('one', certificate)
  const other = document('other', '')
  const single = await parseStatements({ documents: [first] })
  expect(single.statementData?.transactions).toHaveLength(662)
  expect(await parseStatements({ documents: [first, other, document('copy', certificate)] })).toEqual({
    fileDecisions: [{ fileId: 'one', status: 'handled' }, { fileId: 'other', status: 'notApplicable' }, { fileId: 'copy', status: 'handled' }],
    statementData: single.statementData
  })
  expect(await parseStatements({ documents: [other] })).toEqual({
    fileDecisions: [{ fileId: 'other', status: 'notApplicable' }], statementData: null
  })
})

it('[model] rejects the batch if a recognized document exceeds the supported size', async () => {
  // A later failure must reject even after a valid document produced a financial result.
  assert(typeof certificate === 'string', 'Expected statement text')
  const first = document('one', certificate)
  const large = { ...document('two', certificate), blob: new Blob([new Uint8Array(1000000)], { type: 'application/pdf' }) }
  await expect(parseStatements({ documents: [first, large] })).rejects.toMatchObject({ message: 'Максимальный размер файла - 1 мб' })
})
