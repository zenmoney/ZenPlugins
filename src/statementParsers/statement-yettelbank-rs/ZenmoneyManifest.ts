import { matcher } from './recognition'

export const manifest = {
  id: 'statement-yettelbank-rs' as const,
  institutionId: '15953',
  countryCodes: ['RS'],
  capabilities: {
    parseStatements: {
      mimeTypes: { 'application/pdf': ['pdf-text'] } as const,
      matcher
    }
  }
}
