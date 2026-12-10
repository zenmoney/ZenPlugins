import { matcher } from './recognition'

export const manifest = {
  id: 'statement-halyk-kz' as const,
  institutionId: '15445',
  countryCodes: ['KZ'],
  capabilities: {
    parseStatements: {
      mimeTypes: { 'application/pdf': ['pdf-text'] } as const,
      matcher
    }
  }
}
