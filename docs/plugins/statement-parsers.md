# Document parsers

The top-level `runtime` selects the execution environment for `parseDocument`. Choose `webview` to run in a WebView. Omitting the field selects `isolated`. The generated manifest includes the selected value.

Declare the supported MIME types under `parseDocument` and export the operation under the same name. Return `null` for a known unsupported document or an object containing the parser ID, text and optional structured fields that survive a JSON round trip. Keep document parsing dependencies in this package so a bank plugin can consume the result directly. [Document parser types](../../src/documentParsers/index.d.ts)
