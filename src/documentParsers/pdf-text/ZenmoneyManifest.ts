export const manifest = {
  id: 'pdf-text',
  runtime: 'webview',
  capabilities: {
    parseDocument: { mimeTypes: ['application/pdf'] }
  }
} as const
