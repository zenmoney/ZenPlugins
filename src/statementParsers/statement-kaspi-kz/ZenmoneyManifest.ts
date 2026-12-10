import { matcher } from './recognition'

export const manifest = {
  id: 'statement-kaspi-kz' as const,
  institutionId: '15416',
  countryCodes: ['KZ'],
  capabilities: {
    parseStatements: {
      mimeTypes: { 'application/pdf': ['pdf-text'] } as const,
      matcher
    }
  }
}
