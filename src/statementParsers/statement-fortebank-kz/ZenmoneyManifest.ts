import { matcher } from './recognition'

export const manifest = {
  id: 'statement-fortebank-kz' as const,
  institutionId: '15473',
  countryCodes: ['KZ'],
  capabilities: {
    parseStatements: {
      mimeTypes: { 'application/pdf': ['pdf-text'] } as const,
      matcher
    }
  }
}
