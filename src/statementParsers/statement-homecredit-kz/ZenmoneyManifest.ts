import { matcher } from './recognition'

export const manifest = {
  id: 'statement-homecredit-kz' as const,
  institutionId: '15500',
  countryCodes: ['KZ'],
  capabilities: {
    parseStatements: {
      mimeTypes: { 'application/pdf': ['pdf-text'] } as const,
      matcher
    }
  }
}
