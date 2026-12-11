import type { ParsedDocument } from '..'

export type ExcelRows = ReadonlyArray<readonly string[]>

export interface ExcelDocument extends ParsedDocument<'excel'> {
  /** Worksheets in workbook order, with formatted cells in each sheet's used range. */
  readonly sheets: ReadonlyArray<{ readonly name: string, readonly rows: ExcelRows }>
}

declare module '..' {
  interface DocumentParserOutputs {
    excel: ExcelDocument
  }
}
