import { matcher } from './recognition'

export const manifest = {
  id: 'statement-eubank-kz' as const,
  institutionId: '15488',
  countryCodes: ['KZ'],
  capabilities: {
    parseStatements: {
      mimeTypes: { 'application/pdf': ['pdf-text'] } as const,
      matcher
    }
  }
}
