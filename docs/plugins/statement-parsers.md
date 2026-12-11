# Statement parsers

Every statement parser declares its Zenmoney institution ID as a top-level `institutionId` string containing a positive integer. When migrating a scrape plugin, copy its `company` value unchanged.

Declare `parseStatements` in the bank plugin's `ZenmoneyManifest.ts` and export it from `index.ts` as `ParseStatements<typeof manifest>`. Each concrete MIME type maps to an ordered list of document parser IDs. Use `as const` on the plugin ID and the MIME map to preserve their literal types. An empty list selects direct parsing from the blob. Otherwise the optional [text matcher](receipt-fetchers/manifest.md#matcher-semantics) applies to the selected document parser's text. The [Kaspi manifest](../../src/statementParsers/statement-kaspi-kz/ZenmoneyManifest.ts) shows recognition for branded statements and deposits without a bank name.

Return one decision per supplied file ID. Return `notApplicable` for unfamiliar files. Let failures in recognized statements reject the whole call. Combine all handled statements into one financial result covering their full periods, or return `statementData: null` if every file was declined. Use the [authoring types](../../src/statementParsers/index.d.ts) and [file import rules](scrape/file-import.md#import-scope-and-repeated-runs).

## Document parsers

The top-level `runtime` selects the execution environment for `parseDocument`. Choose `webview` to run in a WebView. Omitting the field selects `isolated`. The generated manifest includes the selected value.

Declare the supported MIME types under `parseDocument` and export the operation under the same name. Return `null` for a known unsupported document or an object containing the parser ID, text and optional structured fields that survive a JSON round trip. Keep document parsing dependencies in this package so a bank plugin can consume the result directly. [Document parser types](../../src/documentParsers/index.d.ts)
