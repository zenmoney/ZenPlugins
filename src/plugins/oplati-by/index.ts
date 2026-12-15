import { parsePdf } from '../../common/pdfUtils'
import { TemporaryError } from '../../errors'
import { ScrapeFunc } from '../../types/zenmoney'
import { convertAccounts, convertTransactions } from './converters'
import { ParsedStatement } from './models'
import { parseStatement } from './parser'

export const scrape: ScrapeFunc<{ startDate: string }> = async () => {
  ZenMoney.locale = 'ru'
  const documents = await ZenMoney.pickDocuments(['application/pdf'], true)
  if (documents.length === 0) {
    throw new TemporaryError('Выберите PDF-выписку по операциям кошелька «Оплати».')
  }

  const statements: ParsedStatement[] = []
  for (const document of documents) {
    if (document.type !== '' && document.type !== 'application/pdf') {
      throw new TemporaryError('Выберите выписку в формате PDF.')
    }
    const { text } = await parsePdf(document)
    statements.push(...parseStatement(text))
  }

  const accounts = convertAccounts(statements)
  const transactions = convertTransactions(statements, accounts.filter(account => !ZenMoney.isAccountSkipped(account.id)))
  return { accounts, transactions }
}
