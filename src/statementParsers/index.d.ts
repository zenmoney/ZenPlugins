import type { DocumentParserId, DocumentParserOutput, MimeType } from '../documentParsers'
import type { Matcher } from '../types/receiptFetcher'
import type { ScrapeFunc } from '../types/zenmoney'

export interface StatementParserManifest<TextMatcher = Matcher> {
  id: `statement-${string}`
  /** Zenmoney institution ID, corresponding to company in a scrape manifest. */
  institutionId: string
  /** Matching the profile country gives this parser priority within the import. */
  countryCodes: readonly string[]
  capabilities: {
    parseStatements: {
      /** An omitted MIME type skips the format. An empty list selects direct parsing. */
      mimeTypes: Partial<Record<MimeType, readonly DocumentParserId[]>>
      matcher?: TextMatcher | null
    }
  }
}

type ContentForList<List> = List extends readonly DocumentParserId[]
  ? DocumentParserOutput<List[number]> | ([] extends List ? null : never)
  : never

type ContentForMimeTypes<MimeTypes> = ContentForList<MimeTypes[keyof MimeTypes]>

export interface StatementDocument<Manifest extends StatementParserManifest> {
  /** Opaque identity of this input in the current import. */
  readonly fileId: string
  readonly fileName?: string
  /** Original file bytes with the MIME type used for routing in blob.type. */
  readonly blob: Blob
  /** Complete output of the selected document parser. Null for direct parsing. */
  readonly parsedContent: ContentForMimeTypes<Manifest['capabilities']['parseStatements']['mimeTypes']>
}

export interface StatementFileDecision {
  fileId: string
  status: 'handled' | 'notApplicable'
}

export type StatementData = Awaited<ReturnType<ScrapeFunc<unknown>>>

export interface ParseStatementsResult {
  fileDecisions: readonly StatementFileDecision[]
  /** Financial data for the handled subset. Null when all files were declined. */
  statementData: StatementData | null
}

/** Use typeof manifest so each document can carry exactly the representations declared for this plugin. */
export type ParseStatements<Manifest extends StatementParserManifest> = (args: {
  documents: readonly [StatementDocument<Manifest>, ...Array<StatementDocument<Manifest>>]
}) => Promise<ParseStatementsResult>
