import type { ParseStatementsResult, StatementData, StatementFileDecision } from '.'

export async function parseBatch<Document extends { fileId: string }, Statement> (
  documents: readonly Document[],
  parse: (document: Document) => Statement | null | Promise<Statement | null>,
  combine: (statements: Statement[]) => StatementData
): Promise<ParseStatementsResult> {
  const fileDecisions: StatementFileDecision[] = []
  const statements: Statement[] = []
  for (const document of documents) {
    const statement = await parse(document)
    if (statement === null) {
      fileDecisions.push({ fileId: document.fileId, status: 'notApplicable' })
    } else {
      statements.push(statement)
      fileDecisions.push({ fileId: document.fileId, status: 'handled' })
    }
  }
  return { fileDecisions, statementData: statements.length === 0 ? null : combine(statements) }
}
