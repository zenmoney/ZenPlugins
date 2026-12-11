import { mimeTypes } from './mimeTypes'

export const manifest = {
  id: 'excel',
  capabilities: {
    parseDocument: { mimeTypes }
  }
} as const
