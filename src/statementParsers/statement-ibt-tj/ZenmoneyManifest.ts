import { matcher } from './recognition'

export const manifest = {
  id: 'statement-ibt-tj' as const,
  institutionId: '15972',
  countryCodes: ['TJ'],
  capabilities: {
    parseStatements: {
      mimeTypes: { 'application/pdf': ['pdf-text'] } as const,
      matcher
    }
  }
}
