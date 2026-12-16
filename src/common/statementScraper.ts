import type { ParseDocument } from '../documentParsers'
import { IncompatibleVersionError, TemporaryError, UserInteractionError } from '../errors'
import type { ParseStatements, StatementDocument, StatementParserManifest } from '../statementParsers'
import get from '../types/get'
import type { ScrapeFunc } from '../types/zenmoney'
import { openWebViewAndInterceptRequest } from './network'
import { ui } from './ui'

export interface StatementGuide {
  url: string
  isCallback: (url: string) => boolean
}

interface StatementScraperOptions<M extends StatementParserManifest> {
  manifest: M
  parseDocument: ParseDocument<NonNullable<StatementDocument<M>['parsedContent']>>
  parseStatements: ParseStatements<M>
  howTo?: string | StatementGuide
  locale?: string
  emptySelection: string
  unrecognizedFile: string
}

function zenMoneyGuide (pluginId: string): StatementGuide {
  const path = `plugins/${pluginId}/`
  return {
    url: `https://api.zenmoney.app/${path}how-to/`,
    isCallback: url => url.includes(`${path}callback/`)
  }
}

async function showHowTo (howTo: string | StatementGuide): Promise<void> {
  if (ZenMoney.getData('showHowTo') === false) return
  const { url, isCallback } = typeof howTo === 'string' ? zenMoneyGuide(howTo) : howTo
  try {
    const completed = await openWebViewAndInterceptRequest({
      url,
      log: false,
      intercept: request => isCallback(request.url)
    })
    if (completed !== true) return
  } catch (error) {
    // The host may reject a dismissed guide, including during navigation.
    if (error instanceof IncompatibleVersionError || get(error, 'message') === '[WVE] WebView is closed') return
    throw error
  }
  ZenMoney.setData('showHowTo', false)
  ZenMoney.saveData()
}

/** Legacy scrape hosts already know the bank and bundle its two parser entrypoints. */
export function createStatementScraper<M extends StatementParserManifest> ({
  manifest, parseDocument, parseStatements, howTo, locale = 'ru', emptySelection, unrecognizedFile
}: StatementScraperOptions<M>): ScrapeFunc<unknown> {
  const mimeTypes = Object.keys(manifest.capabilities.parseStatements.mimeTypes)
  return async function scrape ({ isInBackground }) {
    ZenMoney.locale = locale
    if (isInBackground) throw new UserInteractionError()
    if (howTo != null) await showHowTo(howTo)
    const files = await ui.pickDocuments({ mimeTypes, allowMultipleSelection: true })
    if (files.length === 0) throw new TemporaryError(emptySelection)

    const documents: Array<StatementDocument<M>> = []
    for (const file of files) {
      // Older pickers may omit the MIME type. Each legacy picker uses a single reader.
      const blob = file.type === '' ? file.slice(0, file.size, mimeTypes[0]) : file
      const parsedContent = await parseDocument({ blob })
      if (parsedContent == null) throw new TemporaryError(unrecognizedFile)
      documents.push({ fileId: String(documents.length), blob, parsedContent })
    }

    const [first, ...rest] = documents
    const { fileDecisions, statementData } = await parseStatements({ documents: [first, ...rest] })
    // There is no next bank in a scrape run. Never publish a partially handled batch.
    if (fileDecisions.some(decision => decision.status === 'notApplicable')) throw new TemporaryError(unrecognizedFile)
    const handled = new Set(fileDecisions.filter(decision => decision.status === 'handled').map(decision => decision.fileId))
    if (fileDecisions.length !== documents.length || documents.some(document => !handled.has(document.fileId)) ||
        statementData == null || statementData.accounts.length === 0) {
      throw new Error('Incomplete statement parser result')
    }

    const skipped = new Set(statementData.accounts.filter(account => ZenMoney.isAccountSkipped(account.id)).map(account => account.id))
    if (skipped.size === 0) return statementData
    return {
      ...statementData,
      transactions: statementData.transactions.filter(transaction => transaction.movements.some(({ account }) =>
        'id' in account && !skipped.has(account.id)
      ))
    }
  }
}
