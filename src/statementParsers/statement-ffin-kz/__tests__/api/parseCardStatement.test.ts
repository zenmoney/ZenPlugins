import { parseSinglePdfString, prepareCardStatementText } from '../../api'

describe('parseSinglePdfString', () => {
  it('reports layout flags without printing customer data when the card balance row is absent', () => {
    // Report 815, build 28. An anonymized deposit header exercises the card parser's diagnostic only.
    const header = `Выписка по депозиту "KOPILKA"
за период с

08.03.2025 по 08.04.2025 ИВАНОВ ИВАН ИВАНОВИЧ ИИН: 000000000000
Номер счета: KZ00000B000000001KZT Валюта счета: KZT Номинальная ставка: 14.1 %`
    expect(() => parseSinglePdfString(header)).toThrow(/^Can't parse accountId or balance from account statement\s*\{\s*hasCardTitle: false,\s*hasBalanceTable: false,\s*hasIban: true,\s*hasKztRow: false\s*\}$/)
  })

  it('keeps only transaction details in parsed card statement descriptions', () => {
    const pdfText = `
Фридом Банк Казахстан
Выписка по карте Deposit Card
Номер карты:**1234
Номер счётаВалютаОстаток
KZ000000000000000001 KZT 19,498.00

Дата Сумма Валюта Операция Детали
05.04.2026 -7,560.00 ₸ KZT Сумма в обработке SENSILYO COFFEE HOUSE ALMATY KZ
04.04.2026 +500,000.00 ₸ KZT Пополнение Перевод с карты на карту
05.04.2026 +20,000.00 ₸ KZT Другое Плательщик:Иван Иванов Получатель:Иван Иванов Назначение: Выплата вклада по Договору № KZ00000B000000002KZT от 02.03.2026. Вкладчик: Иван Иванов
05.03.2026 -100.00 ₸ KZT Перевод Между своими счетами
    `.trim()

    const parsed = parseSinglePdfString(prepareCardStatementText(pdfText), 'statement-uid')

    expect(parsed.transactions).toEqual([
      expect.objectContaining({
        originalAmount: '-7560.00 KZT',
        description: 'SENSILYO COFFEE HOUSE ALMATY KZ',
        originString: '05.04.2026 -7,560.00 ₸ KZT Сумма в обработке SENSILYO COFFEE HOUSE ALMATY KZ'
      }),
      expect.objectContaining({
        originalAmount: '+500000.00 KZT',
        description: 'Перевод с карты на карту',
        originString: '04.04.2026 +500,000.00 ₸ KZT Пополнение Перевод с карты на карту'
      }),
      expect.objectContaining({
        originalAmount: '+20000.00 KZT',
        description: 'Плательщик:Иван Иванов Получатель:Иван Иванов Назначение: Выплата вклада по Договору № KZ00000B000000002KZT от 02.03.2026. Вкладчик: Иван Иванов',
        originString: '05.04.2026 +20,000.00 ₸ KZT Другое Плательщик:Иван Иванов Получатель:Иван Иванов Назначение: Выплата вклада по Договору № KZ00000B000000002KZT от 02.03.2026. Вкладчик: Иван Иванов'
      }),
      expect.objectContaining({
        originalAmount: '-100.00 KZT',
        description: 'Между своими счетами',
        originString: '05.03.2026 -100.00 ₸ KZT Перевод Между своими счетами'
      })
    ])
  })

  it('splits and normalizes card rows where amount is placed after details', () => {
    const pdfText = `
Фридом Банк Казахстан
Выписка по карте Deposit Card
Номер карты:**1234
Номер счётаВалютаОстаток
KZ000000000000000001 KZT 19,455.00

Дата Сумма Валюта Операция Детали
30.03.2026 -1,500.00 ₸ KZT Покупка SMART POINT ALMATY Almaty KZ 30.03.2026 KZT Другое Плательщик:Иван Иванов Получатель:Иван Иванов Назначение: Выплата вклада по Договору No +15,000.00 ₸ KZ00000B000000002KZT от 01.02.2026. Вкладчик: Иван Иванов
05.03.2026 -100.00 ₸ KZT Перевод Между своими счетами 05.03.2026 KZT Другое Плательщик:Иван Иванов Получатель:Иван Иванов Назначение: Прием вклада по договору KZ00000B000000002KZT в сумме -225,000.00 ₸ 225000 KZT. Вкладчик:Иван Иванов.
    `.trim()

    const parsed = parseSinglePdfString(prepareCardStatementText(pdfText), 'statement-uid')

    expect(parsed.transactions).toEqual([
      expect.objectContaining({
        originalAmount: '-1500.00 KZT',
        description: 'SMART POINT ALMATY Almaty KZ',
        originString: '30.03.2026 -1,500.00 ₸ KZT Покупка SMART POINT ALMATY Almaty KZ'
      }),
      expect.objectContaining({
        originalAmount: '+15000.00 KZT',
        description: 'Плательщик:Иван Иванов Получатель:Иван Иванов Назначение: Выплата вклада по Договору № KZ00000B000000002KZT от 01.02.2026. Вкладчик: Иван Иванов',
        originString: '30.03.2026 +15,000.00 ₸ KZT Другое Плательщик:Иван Иванов Получатель:Иван Иванов Назначение: Выплата вклада по Договору № KZ00000B000000002KZT от 01.02.2026. Вкладчик: Иван Иванов'
      }),
      expect.objectContaining({
        originalAmount: '-100.00 KZT',
        description: 'Между своими счетами',
        originString: '05.03.2026 -100.00 ₸ KZT Перевод Между своими счетами'
      }),
      expect.objectContaining({
        originalAmount: '-225000.00 KZT',
        description: 'Плательщик:Иван Иванов Получатель:Иван Иванов Назначение: Прием вклада по договору KZ00000B000000002KZT в сумме 225000 KZT. Вкладчик:Иван Иванов.',
        originString: '05.03.2026 -225,000.00 ₸ KZT Другое Плательщик:Иван Иванов Получатель:Иван Иванов Назначение: Прием вклада по договору KZ00000B000000002KZT в сумме 225000 KZT. Вкладчик:Иван Иванов.'
      })
    ])
  })

  it('keeps deposit intake on outgoing "Другое", removes repeated table headers and normalizes dotted operation labels', () => {
    const pdfText = `
Фридом Банк Казахстан
Выписка по карте Deposit Card
Номер карты:**1234
Номер счётаВалютаОстаток
KZ000000000000000001 KZT 19,455.00

Дата Сумма Валюта Операция Детали
23.07.2026 -400,000.00 ₸ KZT Другое Прием вклада по договору KZ00000B000000002KZT в сумме 400000 KZT. Вкладчик:Иван Иванов
23.07.2026 +400,000.00 ₸ KZT Пополнение Перевод с карты на карту
22.07.2026 -3.55 $ USD Сумма в обработке HELLO 0 BY Дата Сумма Валюта Операция Детали
01.07.2026 +0.19 ₸ KZT Пополнение Пополнение.
    `.trim()

    const parsed = parseSinglePdfString(prepareCardStatementText(pdfText), 'statement-uid')

    expect(parsed.transactions).toEqual([
      expect.objectContaining({
        originalAmount: '-400000.00 KZT',
        description: 'Прием вклада по договору KZ00000B000000002KZT в сумме 400000 KZT. Вкладчик:Иван Иванов',
        originString: '23.07.2026 -400,000.00 ₸ KZT Другое Прием вклада по договору KZ00000B000000002KZT в сумме 400000 KZT. Вкладчик:Иван Иванов'
      }),
      expect.objectContaining({
        originalAmount: '+400000.00 KZT',
        description: 'Перевод с карты на карту',
        originString: '23.07.2026 +400,000.00 ₸ KZT Пополнение Перевод с карты на карту'
      }),
      expect.objectContaining({
        originalAmount: '-3.55 USD',
        description: 'HELLO 0 BY',
        originString: '22.07.2026 -3.55 $ USD Сумма в обработке HELLO 0 BY'
      }),
      expect.objectContaining({
        originalAmount: '+0.19 KZT',
        description: 'Пополнение',
        originString: '01.07.2026 +0.19 ₸ KZT Пополнение Пополнение.'
      })
    ])
  })
})
