import { matcher } from './recognition'

export const manifest = {
  id: 'statement-mbank-kg' as const,
  institutionId: '16191',
  countryCodes: ['KG'],
  capabilities: {
    parseStatements: {
      mimeTypes: {
        'application/vnd.ms-excel': ['excel'],
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['excel']
      } as const,
      matcher
    }
  }
}
