import type { StatementDocument } from '../../..'
import type { manifest } from '../../ZenmoneyManifest'
import { AccountType } from '../../../../types/zenmoney'
import { parseStatements } from '../..'

function pdf (fileId: string, text: string): StatementDocument<typeof manifest> {
  return { fileId, blob: new Blob([], { type: 'application/pdf' }), parsedContent: { documentParserId: 'pdf-text', text } }
}

it('routes mixed documents and imports a repeated KOPILKA deposit only once', async () => {
  // Report 815, ffin-kz build 28. Complete extracted text with identity and account references anonymized.
  const text = `АО "Фридом Банк Казахстан"
БИК KSNVKZKA
www.bankffin.kz
Выписка по депозиту "KOPILKA"
за период с

08.03.2025 по 08.04.2025 ИВАНОВ ИВАН ИВАНОВИЧ ИИН: 000000000000
Номер счета: KZ00000B000000001KZT Валюта счета: KZT Номинальная ставка: 14.1 %
Эффективная ставка: 15 %
Дата открытия: 06.04.2025 Дата завершения: 06.05.2026 Срок депозита: 13 месяцев Краткое содержание операций по депозиту:
Остаток на начало периода: 0.00 ₸
Поступления за период: 483 400.00 ₸
Расходы за период: 0.00 ₸
Остаток на конец месяца: 483 400.00 ₸
Текущий остаток: 482 900.00 ₸
Дата Описание операции Сумма Эквивалент в KZT
06.04.2025 Прием вклада по договору KZ00000B000000001KZT в сумме 483400 KZT. Заемщик:Иванов Иван Иванович
483 400,00 ₸ 483 400,00 ₸`
  // Only the issuer line is needed for routing. Source: statement-eubank-kz parsePdfStatement fixture.
  const other = pdf('other', 'АО "Евразийский банк"')
  await expect(parseStatements({ documents: [other] })).resolves.toEqual({
    fileDecisions: [{ fileId: 'other', status: 'notApplicable' }], statementData: null
  })
  // Model a larger source file with the same extracted text. File size does not affect the deposit.
  const copy = { ...pdf('copy', text), blob: new Blob([new Uint8Array(1024 * 1024)], { type: 'application/pdf' }) }
  await expect(parseStatements({ documents: [pdf('first', text), other, copy] })).resolves.toEqual({
    fileDecisions: [
      { fileId: 'first', status: 'handled' },
      { fileId: 'other', status: 'notApplicable' },
      { fileId: 'copy', status: 'handled' }
    ],
    statementData: {
      accounts: [{
        id: 'KZ00000B000000001KZT',
        title: 'KOPILKA',
        type: AccountType.deposit,
        instrument: 'KZT',
        syncIds: ['KZ00000B000000001'],
        balance: 483400,
        startDate: new Date('2025-04-06T00:00:00.000'),
        startBalance: 0,
        capitalization: true,
        percent: 15,
        endDateOffsetInterval: 'month',
        endDateOffset: 13,
        payoffInterval: 'month',
        payoffStep: 1
      }],
      transactions: [{
        date: new Date('2025-04-06T00:00:00.000'),
        hold: false,
        merchant: null,
        comment: null,
        movements: [
          { id: '1233faa03f1f', account: { id: 'KZ00000B000000001KZT' }, sum: 483400, invoice: null, fee: 0 },
          { id: null, account: { type: AccountType.ccard, instrument: 'KZT', company: null, syncIds: null }, sum: -483400, invoice: null, fee: 0 }
        ]
      }]
    }
  })
})
