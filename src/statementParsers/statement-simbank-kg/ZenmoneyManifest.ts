import { matcher } from './recognition'

export const manifest = {
  id: 'statement-simbank-kg' as const,
  institutionId: '16076',
  countryCodes: ['KG'],
  capabilities: {
    parseStatements: {
      mimeTypes: { 'application/pdf': ['pdf-text'] } as const,
      matcher
    }
  }
}
