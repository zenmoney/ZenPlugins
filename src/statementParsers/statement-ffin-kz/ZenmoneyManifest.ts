import { matcher } from './recognition'

export const manifest = {
  id: 'statement-ffin-kz' as const,
  institutionId: '15492',
  countryCodes: ['KZ'],
  capabilities: {
    parseStatements: {
      mimeTypes: { 'application/pdf': ['pdf-text'] } as const,
      matcher
    }
  }
}
