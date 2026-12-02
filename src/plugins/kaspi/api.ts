import { generateUUID } from '../../common/utils'
import { chunk } from 'lodash'
import {
  StatementAccount,
  StatementTransaction,
  ObjectWithAnyProps, AccountTypeByLocale, AccountTypeHash
} from './models'
import { Amount } from '../../types/zenmoney'
import { parseAmount } from './converters/converterUtils'
import { openWebViewAndInterceptRequest } from '../../common/network'
import { TemporaryError } from '../../errors'
import { parsePdf } from '../../common/pdfUtils'

function getRegexpMatch (regExps: RegExp[], text: string, flags?: string): RegExpMatchArray | null {
  let match = null
  regExps.find((regExp: RegExp) => {
    match = text.match(new RegExp(regExp, flags))
    return match !== null
  })
  return match
}

function parseAccountId (text: string): string {
  const match = getRegexpMatch([
    /Номер счета:\s*([A-Z0-9]+)/,
    /Account number:\s?([A-Z0-9]+)/,
    /Шот нөмірі:\s?([A-Z0-9]+)/
  ], text)
  assert(typeof match?.[1] === 'string', 'Can\'t parse accountId from account statement')
  return match[1]
}

function parseBalance (text: string): Amount {
  let match = getRegexpMatch([
    /Доступно\s+на\s+(\d{2}[-./]\d{2}[-./]\d{2,4})\s*:\s*(?:\+\s)?(-?[\d\s.,]*\d)\s*([а-яА-Яa-zA-Z]{1,3}|\W)/,
    /Card\s+balance\s+(\d{2}[-./]\d{2}[-./]\d{2,4}):\s*(?:\+\s)?(-?[\d\s.,]*\d)\s*([а-яА-Яa-zA-Z]{1,3}|\W)/,
    /(\d{2}[-./]\d{2}[-./]\d{2,4})ж. қолжетімді:\s*(?:\+\s)?(-?[\d\s.,]*\d)\s*([а-яА-Яa-zA-Z]{1,3}|\W)/,
    /На\s+Депозите\s*(\d{2}[-./]\d{2}[-./]\d{2,4}):\s*(?:\+\s)?(-?[\d\s.,]*\d)\s*([а-яА-Яa-zA-Z]{1,3}|\W)/,
    /Краткое\s+содержание\s+операций\s+по\s+депозиту:[\s\S]*На\s+Депозите\s+(\d{2}[-./]\d{2}[-./]\d{2,4})\s+(?:\+\s)?(-?[\d\s.,]*\d)\s*([а-яА-Яa-zA-Z]{1,3}|\W)\s*Дата\s*Сумма/
  ], text)
  if (match?.[2] !== undefined) {
    const amountStr = [
      match[2].replace(',', '.').replace(/\s/g, ''),
      match[3].trim()
    ].filter(str => str !== '').join(' ')
    return parseAmount(amountStr)
  }

  match = getRegexpMatch([
    /Доступно\s+на\s+(\d{2}[-./]\d{2}[-./]\d{2,4})\s*:\s*(?:\+\s)?([а-яА-Яa-zA-Z]{1,3}|\W)\s*(-?[\d\s.,]*\d)/,
    /Card\s+balance\s+(\d{2}[-./]\d{2}[-./]\d{2,4}):\s*(?:\+\s)?([а-яА-Яa-zA-Z]{1,3}|\W)\s*(-?[\d\s.,]*\d)/,
    /(\d{2}[-./]\d{2}[-./]\d{2,4})ж. қолжетімді:\s*(?:\+\s)?([а-яА-Яa-zA-Z]{1,3}|\W)\s*(-?[\d\s.,]*\d)/,
    /На\s+Депозите\s*(\d{2}[-./]\d{2}[-./]\d{2,4}):\s*(?:\+\s)?([а-яА-Яa-zA-Z]{1,3}|\W)\s*(-?[\d\s.,]*\d)/
  ], text)
  if (match?.[3] !== undefined) {
    const amountStr = [
      match[3].replace(',', '.').replace(/\s/g, ''),
      match[2].trim()
    ].filter(str => str !== '').join(' ')
    return parseAmount(amountStr)
  }

  assert(false, 'Can\'t parse balance from account statement')
}

function getStatementDate (text: string): string {
  const match = getRegexpMatch([
    /Доступно\s+на\s+((\d\d\.?){3})\s*:/,
    /Card balance ((\d\d\.?){3}):/,
    /((\d\d\.?){3})ж. қолжетімді:/,
    /На Депозите ((\d\d\.?){3}):/
  ], text)
  assert(typeof match?.[1] === 'string', 'Can\'t parse date from account statement')
  return parseDateFromPdfText(match[1])
}

function getDepositStartDate (text: string): string {
  const match = getRegexpMatch([
    /Дата открытия:\s*(\d{2}.\d{2}.\d{4})/
  ], text)
  assert(typeof match?.[1] === 'string', 'Can\'t parse deposit start date from account statement')
  return parseDateFromPdfText(match[1])
}

function getDepositEndDate (text: string): string {
  const match = getRegexpMatch([
    /Дата пролонгации:\s*(\d{2}.\d{2}.\d{4})/
  ], text)
  assert(typeof match?.[1] === 'string', 'Can\'t parse deposit end date from account statement')
  return parseDateFromPdfText(match[1])
}

function getDepositCapitalizationInfo (text: string): string {
  const match = getRegexpMatch([
    /вознаграждения:\s*(\d+%)/
  ], text)
  return match?.[1] != null ? match?.[1] : ''
}

function getDepositContractNumber (text: string): string | null {
  const match = getRegexpMatch([
    /Номер договора:\s*([A-Z0-9-]+)/,
    /Келісімшарт нөмірі:\s*([A-Z0-9-]+)/,
    /Contract number:\s*([A-Z0-9-]+)/
  ], text)
  return (match?.[1]) != null ? match[1] : null
}

function parseInstrument (text: string): string {
  const match = getRegexpMatch([
    /Валюта счета:\s?(\S+)/,
    /Шот валютасы:\s?(\S+)/,
    /Currency:\s?(\S+)/
  ], text)
  assert(match !== null, 'Can\'t parse instrument from account statement')
  if (['тенге', 'теңге', 'KZT'].includes(match[1])) {
    return 'KZT'
  }
  assert(false, 'found unknown instrument', match[1])
}

function getStatementLocale (text: string): string {
  if (text.includes('ҮЗІНДІ КӨШІРМЕ')) {
    return 'kz'
  } else if (text.includes('statement balance for the period')) {
    return 'en'
  } else if (text.includes('ВЫПИСКА')) {
    return 'ru'
  } else {
    return ''
  }
}

function parseDateFromPdfText (text: string): string {
  const match = text.match(/^(\d{2}).(\d{2}).(\d{2,4})/)
  assert(match !== null, 'Can\'t parse date from pdf string', text)
  return `${match[3].length === 2 ? '20' + match[3] : match[3]}-${match[2]}-${match[1]}T00:00:00.000`
}

function parseAccountType (text: string): string {
  let type = ''
  const matchType = getRegexpMatch([
    /[Пп]о\s(.+) за период/,
    /кезеңге\s(.+) бойынша/,
    /www\.kaspi\.kz\s(.+)\s/
  ], text)
  if ((matchType?.[1]) != null) {
    type = matchType[1].toLowerCase()
  }
  if (type.includes('депозит') || type.includes('deposit')) {
    type = 'deposit'
  } else if (type.includes('gold')) {
    type = 'gold'
  }
  return type
}

function parseAccountTitle (text: string, type: string): string {
  const locale = getStatementLocale(text)
  const titleByTypeAndLocale: AccountTypeByLocale = {
    ru: {
      deposit: 'Депозит',
      gold: 'Kaspi Gold'
    },
    en: {
      deposit: 'Deposit',
      gold: 'Kaspi Gold'
    },
    kz: {
      deposit: 'Депозит',
      gold: 'Kaspi Gold'
    }
  }
  let title = titleByTypeAndLocale[locale as keyof AccountTypeByLocale][type as keyof AccountTypeHash]
  if (type === 'deposit') {
    const contractNumber = getDepositContractNumber(text)
    if (contractNumber != null) {
      return `${title} ${contractNumber}`
    }
  }
  const matchAccountNumber = getRegexpMatch([
    /Номер карты:\s*(\*\d+)/,
    /Карта нөмірі:\s?(\*\d+)/,
    /Card number:\s?(\*\d+)/,
    /Номер счета:\s*([A-Z0-9]+)/
  ], text)
  if ((matchAccountNumber?.[1]) != null) {
    const number = matchAccountNumber[1].length > 5 ? `*${matchAccountNumber[1].slice(-4)}` : matchAccountNumber[1]
    title += ' ' + number
  }
  return title
}

function parseDepositTransactions (text: string, statementUid: string): StatementTransaction[] {
  const headerStringByLocale = {
    ru: /Дата\s*Сумма\s*Операция\s*Детали\s*На\s*Депозите/
  }
  const headerMatch = text.match(headerStringByLocale.ru)
  assert(headerMatch?.[0] != null, 'Can\'t find header for deposit account')
  const startIndex = text.indexOf(headerMatch?.[0])
  assert(startIndex >= 0, 'Can\'t parse transactions for deposit account')
  text = text.slice(startIndex)
  const pages = text.split(headerStringByLocale.ru).filter(str => str !== '')
  const transactionLineRegExp = /^\d{2}\.\d{2}\.\d{2}.+$/gm
  const depositOperationPrefixes = [
    'Пополнение',
    'Перевод',
    'Вознаграждение',
    'Разное',
    'Платежи',
    'Снятия'
  ]
  const parseDepositLine = (line: string, descriptionFallback: string | null): StatementTransaction | null => {
    const dateMatch = line.match(/^(\d{2}\.\d{2}\.\d{2})/)
    if (dateMatch == null) {
      return null
    }
    let rest = line.slice(dateMatch[0].length)
    rest = rest.trimStart()
    const amountMatch = rest.match(/^([+-])\s*([$\d\s.,]+)/)
    let amount = ''
    if (amountMatch != null) {
      const sign = amountMatch[1]
      const amountRaw = amountMatch[2].trim()
      amount = `${sign} ${amountRaw}`
      rest = rest.slice(amountMatch[0].length).trim()
      rest = rest.replace(/^₸\s?/, '').trim()
    }
    const balanceMatch = rest.match(/(\$?\d[\d\s]*,\d{2}(?:\s?₸)?)$/)
    if (balanceMatch != null) {
      rest = rest.slice(0, rest.length - balanceMatch[1].length).trim()
    }
    let description = rest.trim()
    if (description === '') {
      description = descriptionFallback ?? ''
    }
    if (description !== '') {
      for (const prefix of depositOperationPrefixes) {
        if (description.startsWith(prefix) && description.length > prefix.length && description[prefix.length] !== ' ') {
          description = `${prefix} ${description.slice(prefix.length)}`
          break
        }
      }
    }
    if (amount === '' && /Продление депозита/i.test(description)) {
      return null
    }
    return {
      hold: false,
      date: parseDateFromPdfText(line),
      originalAmount: null,
      amount,
      description: description === '' ? null : description,
      statementUid,
      originString: line
    }
  }
  const result: StatementTransaction[] = []
  for (const page of pages) {
    const transactionStrings = page.match(transactionLineRegExp)
    /*
    * Descriptions for transactions are separate and may be split into lines.
    * Should check the coincidence of the number of transactions and descriptions.
    * Otherwise do not parse description
    * */
    let commentStrings: string[] = []
    try {
      commentStrings = page
        .replace(headerStringByLocale.ru, '')
        .replace(transactionLineRegExp, '')
        .trim()
        .split('\n')
      if (commentStrings.length > 0 && commentStrings.length % 2 === 0) {
        const pairs = chunk(commentStrings, 2)
        commentStrings = pairs.map(pair => pair.join(' ').trim())
      }
    } catch (e) {
      console.log(e)
    }
    if ((transactionStrings?.length) != null) {
      transactionStrings.forEach((str, index) => {
        const fallback = transactionStrings.length === commentStrings.length && (!['', undefined, null].includes(commentStrings[index]))
          ? commentStrings[index]
          : null
        const item = parseDepositLine(str, fallback)
        if (item !== null) {
          result.push(item)
        }
      })
    }
  }
  return result
}

function parseCertificateTransactions (text: string, statementUid: string): StatementTransaction[] {
  const table = text.match(/^Дата[ \t]+Сумма[ \t]+Операция[ \t]+Детали[ \t]*\r?\n([\s\S]*?)^[ \t]*-[ \t]+Сумма заблокирована\./m)
  assert(table !== null, 'Missing transaction table in Kaspi balance certificate')
  const body = table[1].replace(/^(?:Приложение к Справке\s+No\d+[^\r\n]*|АО[ \t]+«Kaspi Bank»,[^\r\n]*)$/gm, '').trim()
  if (body === '') return []
  return body.split(/\r?\n(?=\d{2}\.\d{2}\.\d{2}\s)/).map(row => {
    // When the operation column wraps beneath the detail column, rejoin its label before flattening the row.
    const originString = row.trim()
      .replace(/^(.*?₸[ \t]+Перевод на свой)([ \t]{2,}\S[^\r\n]*)\r?\n[ \t]*счет[ \t]*$/m, '$1 счет$2')
      .replace(/^(.*?₸[ \t]+Поступление со)([ \t]{2,}\S[^\r\n]*)\r?\n[ \t]*своего счета[ \t]*$/m, '$1 своего счета$2')
      .replace(/^(.*?₸[ \t]+Зачисление)([ \t]{2,}\S[^\r\n]*)\r?\n[ \t]*кредита[ \t]*$/m, '$1 кредита$2')
      .replace(/\s+/g, ' ')
    const fields = /^(\d{2}\.\d{2}\.\d{2}) ([+-] *[\d ]+,\d{2}) ₸ (?:\( *([+-]) *([\d ]+,\d{2}) ([A-Z]{3})\) )?(?:Перевод на свой счет|Поступление со своего счета|Зачисление кредита|Покупка|Пополнение|Перевод|Разное|Снятие) (.+)$/.exec(originString)
    assert(fields !== null, 'Unrecognized transaction in Kaspi balance certificate')
    return {
      hold: false,
      date: parseDateFromPdfText(fields[1]),
      amount: fields[2],
      originalAmount: fields[3] === undefined ? null : `(${fields[3]}${fields[4]} ${fields[5]})`,
      description: fields[6],
      originString,
      statementUid
    }
  })
}

function parseTransactions (text: string, accountType: string, statementUid: string): StatementTransaction[] {
  const locale = getStatementLocale(text)
  assert(locale !== '', 'Unknown statement locale')
  if (accountType === 'deposit') {
    return parseDepositTransactions(text, statementUid)
  }
  if (locale === 'ru' && accountType === 'gold' && text.includes('Приложение к Справке')) {
    return parseCertificateTransactions(text, statementUid)
  }
  let baseRegexp: RegExp
  let originalAmountRegExpIndex = 5
  let descriptionRegExpIndex = 4
  const originalAmountPattern = '(\\(\\s*[-+]?\\s?[\\d\\s.,]+\\s?[A-Z]{3}\\))?'
  if (locale === 'en') {
    baseRegexp = new RegExp(`^(\\d{2}\\.\\d{2}\\.\\d{2})\\s*([+-]\\s?[\\d\\s.,]+)\\s*\\W+(\\w+)\\s+(.+)\\s?${originalAmountPattern}`)
  } else if (locale === 'ru') {
    baseRegexp = new RegExp(`^(\\d{2}\\.\\d{2}\\.\\d{2})\\s*([+-]\\s?[\\d\\s.,]+)\\s*[^а-яА-Я]+([а-яА-Я]+)\\s+(.+)\\s?${originalAmountPattern}`)
  } else {
    baseRegexp = /^(\d{2}\.\d{2}\.\d{2})\s*([+-]\s?[\d\s.,]+)\s*[^а-яА-Я\s]+\s{2,}((\S+\s)+)\s{2,}((\S+ {0,2})+)(\s\(\s*[-+]?\s?[\d\s.,]+\s?[A-Z]{3}\))?/
    originalAmountRegExpIndex = 7
    descriptionRegExpIndex = 5
  }
  const transactionStrings = text.match(new RegExp(baseRegexp, 'gm'))
  return transactionStrings !== null && transactionStrings?.length !== 0
    ? transactionStrings.map((str) => {
      const match = str.match(new RegExp(baseRegexp, 'm'))
      assert(match !== null, 'Can\'t parse transaction ', str)
      return {
        hold: false,
        date: parseDateFromPdfText(str),
        originalAmount: [undefined, ''].includes(match[originalAmountRegExpIndex]) ? null : match[originalAmountRegExpIndex],
        amount: match[2],
        description: [undefined, ''].includes(match[descriptionRegExpIndex]) ? null : match[descriptionRegExpIndex],
        statementUid,
        originString: match[0]
      }
    })
    : []
}

export function parseSinglePdfString (text: string, statementUid?: string): { account: StatementAccount, transactions: StatementTransaction[] } {
  const balanceAmount = parseBalance(text)
  const accountType = parseAccountType(text)
  const rawAccount: StatementAccount = {
    balance: balanceAmount.sum,
    id: parseAccountId(text),
    instrument: balanceAmount.instrument !== '' ? balanceAmount.instrument : parseInstrument(text),
    title: parseAccountTitle(text, accountType),
    date: getStatementDate(text),
    type: accountType,
    startDate: accountType === 'deposit' ? getDepositStartDate(text) : null,
    startBalance: accountType === 'deposit' ? 0 : null,
    capitalization: accountType === 'deposit' ? getDepositCapitalizationInfo(text) : null,
    endDate: accountType === 'deposit' ? getDepositEndDate(text) : null
  }
  const rawTransactions = parseTransactions(text, accountType, statementUid ?? generateUUID())
  return {
    account: rawAccount,
    transactions: rawTransactions
  }
}

export async function readPdfTextsSequentially (
  blobs: Blob[],
  readPdf: typeof parsePdf = parsePdf
): Promise<string[]> {
  const pdfStrings: string[] = []
  for (const blob of blobs) {
    const { text } = await readPdf(blob)
    pdfStrings.push(text)
  }
  return pdfStrings
}

async function showHowTo (): Promise<ObjectWithAnyProps> {
  let result
  if (ZenMoney.getData('showHowTo') !== false) {
    const url = 'https://api.zenmoney.app/plugins/kaspi/how-to/'
    try {
      result = await openWebViewAndInterceptRequest({
        url,
        intercept: (request) => {
          console.log('Intercepted url: ', request.url)
          return request.url.includes('plugins/kaspi/callback/')
        }
      })
      ZenMoney.setData('showHowTo', false)
    } catch (e) {
      console.debug(e)
    }
  }
  return { shouldPickDocs: result }
}

export function isKaspiStatement (text: string): boolean {
  const normalized = text.replace(/\s+/g, ' ')
  const hasStatementMarkers = /(ВЫПИСКА|ҮЗІНДІ КӨШІРМЕ|statement balance for the period|По Депозиту|Kaspi Gold)/i.test(normalized)
  if (!hasStatementMarkers) {
    return false
  }
  if (/Kaspi Bank|kaspi\.kz/i.test(normalized)) {
    return true
  }

  // Some Kaspi deposit PDFs do not include bank name or kaspi.kz in extracted text.
  return /По\s+Депозиту\s+за\s+период/i.test(normalized) &&
    /Номер\s+договора/i.test(normalized) &&
    /Номер\s+счета/i.test(normalized) &&
    /На\s+Депозите/i.test(normalized)
}

export async function parsePdfStatements (): Promise<null | Array<{ account: StatementAccount, transactions: StatementTransaction[] }>> {
  await showHowTo()
  const blob = await ZenMoney.pickDocuments(['application/pdf'], true)
  if (blob.length === 0) {
    throw new TemporaryError('Выберите один или несколько файлов в формате .pdf')
  }
  for (const { size, type } of blob) {
    if (type !== 'application/pdf') {
      throw new TemporaryError('Выписка должна быть в расширении .pdf')
    } else if (size >= 1000 * 1000) {
      throw new TemporaryError('Максимальный размер файла - 1 мб')
    }
  }
  const pdfStrings = await readPdfTextsSequentially(blob)
  const result = []
  for (const textItem of pdfStrings) {
    if (!isKaspiStatement(textItem)) {
      throw new TemporaryError('Похоже, это не выписка Kaspi')
    }
    try {
      const statement = parseSinglePdfString(textItem)
      console.log('Parsed Kaspi statement', { type: statement.account.type, transactions: statement.transactions.length })
      result.push(statement)
    } catch (e) {
      console.error(e)
      throw e
    }
  }
  return result
}
