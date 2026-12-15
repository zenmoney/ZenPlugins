import { matcher } from './recognition'

export const manifest = {
  id: 'statement-oplati-by' as const,
  institutionId: '15847',
  countryCodes: ['BY'],
  capabilities: {
    parseStatements: {
      mimeTypes: { 'application/pdf': ['pdf-text'] } as const,
      matcher
    }
  }
}
