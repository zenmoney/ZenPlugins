/** Open MIME filter, e.g. 'application/pdf'. See the [document parser guide](../../docs/plugins/statement-parsers.md#document-parsers). */
export type MimeType = `${string}/${string}`
export type DocumentParserId = string
export type DocumentParserRuntime = 'isolated' | 'webview'

/** JSON numbers must be finite. The host checks value-level constraints at the plugin boundary. */
export type JsonValue = null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue }

export interface DocumentParserManifest {
  id: DocumentParserId
  /** Execution environment for parseDocument. Defaults to isolated. */
  runtime?: DocumentParserRuntime
  capabilities: {
    parseDocument: {
      mimeTypes: readonly [MimeType, ...MimeType[]]
    }
  }
}

/** Representation of one file. The document parser ID identifies the shape of any additional fields. */
export interface ParsedDocument<Id extends DocumentParserId = DocumentParserId> {
  readonly [field: string]: JsonValue
  readonly documentParserId: Id
  /** Searchable text in the reading order defined by this parser. */
  readonly text: string
}

/** A parser's output.d.ts can declare its structured result under its literal ID. */
export interface DocumentParserOutputs {
  [id: DocumentParserId]: ParsedDocument
}

export type DocumentParserOutput<Id extends DocumentParserId> = {
  [Key in Id]: ParsedDocument<Key> & DocumentParserOutputs[Key]
}[Id]

/** Reads the document structure. Known unsupported inputs yield null and unexpected failures reject the promise. */
export type ParseDocument<Output extends ParsedDocument = ParsedDocument> = (args: {
  /** Original file bytes with the MIME type used for routing in blob.type. */
  blob: Blob
}) => Promise<Output | null>
