import taxedDiscounts from './convertReceipt-08.json'
import { convertReceipt } from '../converters'
import source1 from './convertReceipt-01.json'
import source2 from './convertReceipt-02.json'
import source3 from './convertReceipt-03.json'
import source4 from './convertReceipt-04.json'
import wrappedTotal from './convertReceipt-05.json'
import markedGoods from './convertReceipt-06.json'
import basketAdjustments from './convertReceipt-07.json'

// Complete public /api/tickets response 0 in report 268263, WOFD build 8.
test('keeps item tax after a serialized marking code and records the mobile payment', () => {
  expect(convertReceipt(markedGoods)).toEqual({
    completeness: 'full',
    currency: 'KZT',
    operation: 'sale',
    issuedAt: { date: '2026-12-13', time: '13:40:47' },
    totalAmount: '5275',
    merchant: {
      name: 'ТОО "Ирбис-Жер"',
      identifiers: [{ value: '210140007182', countryCode: 'KZ', scheme: 'BIN' }],
      address: 'г.Шымкент, район Туран, ул. Бейбитшилик, д. 64'
    },
    items: [
      {
        name: 'Коледан 10мл кап 15000МЕ/мл',
        quantity: '1',
        unit: 'Дана/Штука',
        unitPrice: '4490',
        totalAmount: '4490',
        adjustments: [{ kind: 'tax', name: 'ҚҚС/НДС', amount: '213.81' }]
      },
      {
        name: 'Аскорбиновая к-та 0,25г №200',
        quantity: '1',
        unit: 'Дана/Штука',
        unitPrice: '370',
        totalAmount: '370',
        adjustments: [{ kind: 'tax', name: 'ҚҚС/НДС', amount: '51.03' }]
      },
      {
        name: 'Аскорбиновая кислота 50мг драже №200',
        quantity: '1',
        unit: 'Дана/Штука',
        unitPrice: '415',
        totalAmount: '415',
        adjustments: [{ kind: 'tax', name: 'ҚҚС/НДС', amount: '57.24' }]
      }
    ],
    payments: [{ method: 'cashless', name: 'Мобильді/Мобильный', amount: '5275' }]
  })
})

// Complete public /api/tickets response 0 in report 268751, WOFD build 8.
// The three trailing adjustments are summarized again below the payment.
test('keeps trailing basket surcharges and discount separate from the last product', () => {
  const items = [
    ['ЯЙЦО КУРОЧКА РЯБА ОТБОРНОЕ 10ШТ ПОЛИСТИРОЛ', '1', '860', '860'],
    ['ТОМАТНАЯ ПАСТА ЦИН-КАЗ 198Г Ж/Б', '1', '445', '445'],
    ['ПАКЕТ НА КАССУ IVI ЗЕЛЕНЫЙ 35Х55СМ', '1', '20', '20'],
    ['ПАКЕТ НА КАССУ IVI ЗЕЛЕНЫЙ 35Х55СМ', '1', '20', '20'],
    ['ПОДАРОК НОВОГОДНИЙ ROSHEN СЛАДКИЙ ДОМИК 226Г', '3', '1175', '3525'],
    ['ПЕРЕЦ КРАСНЫЙ ASYL МОЛОТЫЙ ЧИЛИ 40Г', '1', '160', '160'],
    ['БАЗИЛИК ASYL 45Г', '1', '310', '310'],
    ['ПРИПРАВА ОМЕГА КАРРИ 20Г', '1', '110', '110'],
    ['ПРИПРАВА ОМЕГА КАРРИ 20Г', '1', '110', '110'],
    ['ПРИПРАВА ОМЕГА КАРРИ 20Г', '1', '110', '110'],
    ['ОВОЩ ЛУК РЕПЧАТЫЙ ВЕС', '1.49', '204', '303.96'],
    ['ОВОЩ МОРКОВЬ ВЕС', '1.43', '205', '293.15'],
    ['ПЕЛЬМЕНИ МАКС.РАЗМАХ ГОВЯЖЬИ ЛЮКС 800ГР', '1', '2665', '2665'],
    ['СМЕТАНА PRESIDENT 15% 380Г Ф/П', '1', '575', '575'],
    ['СМЕСЬ ХЛОПЬЕВ DAVYCH 3 ЗЛАКА 400Г М/У', '1', '325', '325'],
    ['СМЕСЬ ХЛОПЬЕВ DAVYCH 3 ЗЛАКА 400Г М/У', '1', '325', '325'],
    ['МОЛОКО МОЛОЧНАЯ ДЕРЕВНЯ 3,2% У/П 900Г Ф/П', '1', '410', '410'],
    ['МЯСО ПТИЦЫ КУС-ВКУС БЕДРО ЦБ ОХЛ ПОДЛОЖКА', '0.955', '2245', '2143.98'],
    ['ПОЛОТЕНЦА БУМАЖНЫЕ SOFFIONE GRANDE 2-СЛОЙНЫЕ 1 ШТ', '2', '1239', '2478']
  ]
  expect(convertReceipt(basketAdjustments)).toEqual({
    completeness: 'full',
    currency: 'KZT',
    operation: 'sale',
    issuedAt: { date: '2026-12-13', time: '16:48:59' },
    totalAmount: '15189',
    merchant: {
      name: 'ТОО "IVI EXPRESS"',
      identifiers: [{ value: '250340011472', countryCode: 'KZ', scheme: 'BIN' }],
      address: 'г.Астана, район Сарыарка, ул. Шабал Бейсековой, зд. 3'
    },
    items: items.map(([name, quantity, unitPrice, totalAmount]) => ({
      name, quantity, unit: 'Дана/Штука', unitPrice, totalAmount, adjustments: []
    })),
    adjustments: [
      { kind: 'surcharge', name: 'Наценка', amount: '0.04' },
      { kind: 'surcharge', name: 'Наценка', amount: '0.02' },
      { kind: 'discount', name: 'Скидка', amount: '-0.15' }
    ],
    payments: [{ method: 'card', amount: '15189' }]
  })
})

// Complete public /api/tickets response 0 in report 233398, WOFD build 5.
test('keeps item taxes after GTIN and NTIN rows and reads the repeated address once', () => {
  expect(convertReceipt(source4)).toEqual({
    completeness: 'full',
    currency: 'KZT',
    operation: 'sale',
    issuedAt: { date: '2026-11-13', time: '08:53:20' },
    totalAmount: '7073',
    merchant: {
      name: 'ТОО "ДАСТАРХАН"',
      identifiers: [{ value: '971140001561', countryCode: 'KZ', scheme: 'BIN' }],
      address: 'г.Алматы, Алмалинский район, пр. Абылай хана, д. 121'
    },
    items: [
      {
        name: '"Столичный" багеті дана / Багет "Столичный" шт',
        quantity: '1',
        unit: 'Дана/Штука',
        unitPrice: '300',
        totalAmount: '300',
        adjustments: [{ kind: 'tax', name: 'ҚҚС/НДС', amount: '41.38' }]
      },
      {
        name: 'Сырники из творога классические',
        quantity: '0.452',
        unit: 'Килограмм/Килограмм',
        unitPrice: '4000',
        totalAmount: '1808',
        adjustments: [{ kind: 'tax', name: 'ҚҚС/НДС', amount: '249.38' }]
      },
      {
        name: 'Рахат шоколады 80% какао 100г / Шоколад Рахат 80% какао 100г',
        quantity: '1',
        unit: 'Дана/Штука',
        unitPrice: '1560',
        totalAmount: '1560',
        adjustments: [{ kind: 'tax', name: 'ҚҚС/НДС', amount: '215.17' }]
      },
      {
        name: "Шоколад O'Sezim Kazakhstan Premium Chocolate B alapan 100г",
        quantity: '1',
        unit: 'Дана/Штука',
        unitPrice: '2325',
        totalAmount: '2325',
        adjustments: [{ kind: 'tax', name: 'ҚҚС/НДС', amount: '320.69' }]
      },
      {
        name: 'Зефир Конфетки Бараночки глазированный 180г',
        quantity: '1',
        unit: 'Дана/Штука',
        unitPrice: '1080',
        totalAmount: '1080',
        adjustments: [{ kind: 'tax', name: 'ҚҚС/НДС', amount: '148.97' }]
      }
    ],
    payments: [{ method: 'card', amount: '7073' }]
  })
})

// Complete public /api/tickets response captured 2026-11-05; receipts.csv row 330.
// Item totals and included tax incorporate only the explicitly attached rounding corrections.
test('converts the complete observed receipt 1', () => {
  expect(convertReceipt(source1)).toEqual({
    completeness: 'full',
    currency: 'KZT',
    operation: 'sale',
    issuedAt: {
      date: '2026-08-16',
      time: '15:02:14'
    },
    totalAmount: '7962',
    merchant: {
      name: 'ТОО "TOIMART"',
      address: 'г.Алматы, Медеуский район, ул. Кунаева,  д. 153',
      identifiers: [
        {
          value: '990840000082',
          countryCode: 'KZ',
          scheme: 'BIN'
        }
      ]
    },
    items: [
      {
        name: 'КӨК КИНЗА САЛМ//ЗЕЛЕНЬ КИНЗА ВЕС',
        quantity: '0.126',
        unit: 'Килограмм/Килограмм',
        totalAmount: '378',
        unitPrice: '3000',
        originalUnitPrice: '2999',
        originalTotalAmount: '377.87',
        adjustments: [
          {
            kind: 'tax',
            name: 'ҚҚС/НДС',
            amount: '52.14'
          },
          {
            kind: 'rounding',
            name: 'Коррекция округления',
            amount: '0.13'
          }
        ]
      },
      {
        name: 'ФУНЧЕЗА КАЗРУСПРОДУКТ 350 Г ПАК. //ФУНЧЕЗА КАЗ РУСПРОДУКТ 350 Г ПАК.',
        quantity: '1',
        unit: 'Дана/Штука',
        totalAmount: '829',
        unitPrice: '829',
        adjustments: [
          {
            kind: 'tax',
            name: 'ҚҚС/НДС',
            amount: '114.34'
          }
        ]
      },
      {
        name: '630 ЭНОКИ САҢЫРАУҚҰЛАҒЫ //ГРИБЫ ЭНОКИ ВЕС',
        quantity: '0.322',
        unit: 'Килограмм/Килограмм',
        totalAmount: '320',
        originalUnitPrice: '995',
        originalTotalAmount: '320.39',
        adjustments: [
          {
            kind: 'tax',
            name: 'ҚҚС/НДС',
            amount: '44.14'
          },
          {
            kind: 'rounding',
            name: 'Коррекция округления',
            amount: '-0.39'
          }
        ]
      },
      {
        name: '630 ЭНОКИ САҢЫРАУҚҰЛАҒЫ //ГРИБЫ ЭНОКИ ВЕС',
        quantity: '0.332',
        unit: 'Килограмм/Килограмм',
        totalAmount: '330',
        originalUnitPrice: '995',
        originalTotalAmount: '330.34',
        adjustments: [
          {
            kind: 'tax',
            name: 'ҚҚС/НДС',
            amount: '45.51'
          },
          {
            kind: 'rounding',
            name: 'Коррекция округления',
            amount: '-0.34'
          }
        ]
      },
      {
        name: 'ЛИМОНАД HOLIDAY 1 Л PET/6//ЛИМОНАД HOLIDAY 1 Л PET',
        quantity: '1',
        unit: 'Дана/Штука',
        totalAmount: '449',
        unitPrice: '449',
        adjustments: [
          {
            kind: 'tax',
            name: 'ҚҚС/НДС',
            amount: '61.93'
          }
        ]
      },
      {
        name: 'БАНАН ЭКВАДОР САЛМ//БАНАН ЭКВАДОР ВЕС',
        quantity: '0.702',
        unit: 'Килограмм/Килограмм',
        totalAmount: '624',
        originalUnitPrice: '889',
        originalTotalAmount: '624.08',
        adjustments: [
          {
            kind: 'tax',
            name: 'ҚҚС/НДС',
            amount: '86.07'
          },
          {
            kind: 'rounding',
            name: 'Коррекция округления',
            amount: '-0.08'
          }
        ]
      },
      {
        name: 'БОЛГАР БҰРЫШЫ ЛАСТОЧКА САЛМ//ПЕРЕЦ БОЛГАРСКИЙ ЛАСТОЧКА ВЕС',
        quantity: '0.204',
        unit: 'Килограмм/Килограмм',
        totalAmount: '89',
        originalUnitPrice: '435',
        originalTotalAmount: '88.74',
        adjustments: [
          {
            kind: 'tax',
            name: 'ҚҚС/НДС',
            amount: '12.28'
          },
          {
            kind: 'rounding',
            name: 'Коррекция округления',
            amount: '0.26'
          }
        ]
      },
      {
        name: 'КУС ВКУС БРОЙЛЕР-БАЛАПАНЫ ЖАМБАС ЖҰМСАҚ ЕТІ СА ЛҚЫНДАТЫЛҒАН САЛМАҒЫ//ФИЛЕ БЕДРА КУС ВКУС ЦЫПЛ ЕНКА-БРО',
        quantity: '0.908',
        unit: 'Килограмм/Килограмм',
        totalAmount: '2692',
        originalUnitPrice: '2965',
        originalTotalAmount: '2692.22',
        adjustments: [
          {
            kind: 'tax',
            name: 'ҚҚС/НДС',
            amount: '371.31'
          },
          {
            kind: 'rounding',
            name: 'Коррекция округления',
            amount: '-0.22'
          }
        ]
      },
      {
        name: 'КУС ВКУС БРОЙЛЕР-БАЛАПАНЫ ТӨМЕНГІ АЯҒЫ САЛҚЫНД АТЫЛҒАН САЛМАҒЫ//ГОЛЕНЬ КУС ВКУС ЦЫПЛЕНКА-БРОЙ ЛЕРА ОХЛ',
        quantity: '0.952',
        unit: 'Килограмм/Килограмм',
        totalAmount: '2251',
        originalUnitPrice: '2365',
        originalTotalAmount: '2251.48',
        adjustments: [
          {
            kind: 'tax',
            name: 'ҚҚС/НДС',
            amount: '310.48'
          },
          {
            kind: 'rounding',
            name: 'Коррекция округления',
            amount: '-0.48'
          }
        ]
      }
    ],
    payments: [
      {
        method: 'card',
        amount: '7962'
      }
    ]
  })
})

// Complete public /api/tickets response captured 2026-11-05; receipts.csv row 426.
// Item totals and included tax incorporate only the explicitly attached rounding corrections.
test('converts the complete observed receipt 2', () => {
  expect(convertReceipt(source2)).toEqual({
    completeness: 'full',
    currency: 'KZT',
    operation: 'sale',
    issuedAt: {
      date: '2026-11-03',
      time: '20:03:41'
    },
    totalAmount: '4240',
    merchant: {
      name: 'ТОО THE CASPIAN INTERNATIONAL RESTAURANTS COMPANY (КАСПИАН ИНТЕРНЭШНЛ РЕСТРОНГЗ КОМПАНИ)',
      address: 'г.Астана, район Есиль, пр. Қабанбай Батыр,  зд. 62',
      identifiers: [
        {
          value: '070440007370',
          countryCode: 'KZ',
          scheme: 'BIN'
        }
      ]
    },
    items: [
      {
        name: 'НОВИНКА! Гранд Титан Биф Комбо M',
        quantity: '1',
        unit: 'Дана/Штука',
        totalAmount: '4240',
        unitPrice: '4240',
        adjustments: [
          {
            kind: 'tax',
            name: 'ҚҚС/НДС',
            amount: '584.83'
          }
        ]
      }
    ],
    payments: [
      {
        method: 'card',
        amount: '4240'
      }
    ]
  })
})

// Complete public /api/tickets response captured 2026-11-05; receipts.csv row 887.
// Item totals and included tax incorporate only the explicitly attached rounding corrections.
test('converts the complete observed receipt 3', () => {
  expect(convertReceipt(source3)).toEqual({
    completeness: 'full',
    currency: 'KZT',
    operation: 'sale',
    issuedAt: {
      date: '2026-04-18',
      time: '19:22:36'
    },
    totalAmount: '2995',
    merchant: {
      name: 'ТОО "Super Cool Retail"',
      address: 'г.Алматы, Турксибский район, ул. Зорге, сооруж. 18',
      identifiers: [
        {
          value: '250840015453',
          countryCode: 'KZ',
          scheme: 'BIN'
        }
      ]
    },
    items: [
      {
        name: 'KV-2 (Халықаралық) Қағаз сатып алу сөмкесі кіш і',
        quantity: '1',
        unit: 'Дана/Штука',
        totalAmount: '80',
        unitPrice: '80',
        adjustments: [
          {
            kind: 'tax',
            name: 'ҚҚС/НДС',
            amount: '11.03'
          }
        ]
      },
      {
        name: 'Печенье',
        quantity: '1',
        unit: 'Дана/Штука',
        totalAmount: '595',
        unitPrice: '595',
        adjustments: [
          {
            kind: 'tax',
            name: 'ҚҚС/НДС',
            amount: '82.07'
          }
        ]
      },
      {
        name: 'Печенье',
        quantity: '1',
        unit: 'Дана/Штука',
        totalAmount: '890',
        unitPrice: '890',
        adjustments: [
          {
            kind: 'tax',
            name: 'ҚҚС/НДС',
            amount: '122.76'
          }
        ]
      },
      {
        name: 'Ауа тазартқыш',
        quantity: '1',
        unit: 'Дана/Штука',
        totalAmount: '1430',
        unitPrice: '1430',
        adjustments: [
          {
            kind: 'tax',
            name: 'ҚҚС/НДС',
            amount: '197.24'
          }
        ]
      }
    ],
    payments: [
      {
        method: 'card',
        amount: '2995'
      }
    ]
  })
})

// Complete public /api/tickets response in report 249703, WOFD build 6.
test('reads the total on the following print row and the repeated district address', () => {
  const items = [
    ['<A> КУКУРУЗА BONDUELLE 340ГР', '2', '688', '1376', '189.79'],
    ['<A> ГОРОШЕК ЗЕЛ BONDUELLE 400ГР', '2', '688', '1376', '189.79'],
    ['ХЛЕБ БЕЗДРОЖЖЕВОЙ"ТРАПЕЗА"ПОДОВЫЙ 1КГ ПЕКАРНЯ', '0.4', '1800', '720', '99.31'],
    ['ХЛЕБ Б/Д ФРУКТОВО-ОРЕХОВЫЙ 1КГ ПЕКАРНЯ', '0.216', '2660', '575', '79.31'],
    ['<A> ФИЛЕ БЕДРА КУРИНОГО В ПОДЛОЖКЕ ОХЛАЖД 1КГ КУС ВКУС', '1.21', '2295', '2777', '383.03'],
    ['ОГУРЦЫ МИРИНДА 1КГ', '0.55', '1437', '790', '108.97'],
    ['СВЕКЛА 1КГ', '0.814', '244', '199', '27.45'],
    ['<A> ОГУРЦЫ МАРИНОВ ПО-ДИЖОНСКИ 720МЛ BONDUELLE СТЕК', '1', '1490', '1490', '205.52'],
    ['ЛИСТЬЯ САЛАТА 1КГ NORMAN', '0.272', '1250', '340', '46.9'],
    ['ГРУША УЗБЕКИСТАН 1КГ', '1.402', '513', '719', '99.17'],
    ['МАНТЫ АКНАР 900ГР КАРАГАНДИНСКИЕ', '1', '2563', '2563', '353.52'],
    ['<A> КОЛБАСА ТЕЛЯЧЬЯ В/С 500ГР КМК', '1', '1011', '1011', '139.45'],
    ['МАЙОНЕЗ 3 ЖЕЛАНИЯ 67% 190ГР ПРОВАНСАЛЬ ЕФК С Д ОЗ', '1', '462', '462', '63.72'],
    ['МАНДАРИН МЕДОВЫЙ 1КГ', '0.864', '860', '743', '102.48'],
    ['ВИНОГРАД 1КГ МЕРС КРУПНЫЙ', '1.014', '1011', '1025', '141.38'],
    ['ПОЛОТЕНЦЕ БУМ PAPIA 4ШТ 3СЛ', '1', '1130', '1130', '155.86'],
    ['ПАКЕТЫ NORMAN 1ШТ', '3', '10', '30', '4.14']
  ]
  expect(convertReceipt(wrappedTotal)).toEqual({
    completeness: 'full',
    currency: 'KZT',
    operation: 'sale',
    issuedAt: { date: '2026-12-04', time: '10:52:44' },
    totalAmount: '17326',
    merchant: {
      name: 'ТОО "WESTEN-2023"',
      identifiers: [{ value: '231240028402', countryCode: 'KZ', scheme: 'BIN' }],
      address: 'район им.Казыбек би, Карагандинская область, г.Караганда, р.а. им.Казыбек би, ул. Новогородская,  ст-е 1'
    },
    items: items.map(([name, quantity, unitPrice, totalAmount, tax]) => ({
      name, quantity, unit: 'Дана/Штука', unitPrice, totalAmount, adjustments: [{ kind: 'tax', name: 'ҚҚС/НДС', amount: tax }]
    })),
    payments: [{ method: 'card', amount: '17326' }]
  })
})

// Report 273950, WOFD build 9, complete public /api/tickets response 0.
// The seven unnamed discounts include VAT and have no explicit product references.
test('keeps VAT-inclusive basket discounts separate from the numbered goods and their VAT', () => {
  const items = [
    ['Пакет Солнечный Маленький', '1', '15', '15', '2.07'],
    ['Филе ЦБ Курочка Ряба на подложке з/м кг', '0.796', '2540', '2021.84', '278.87'],
    ['Попкорн Mr.Corn Карамель 100г', '1', '395', '395', '54.48'],
    ['Творог Садчиковское 5% 0,5кг', '3', '1064', '3192', '440.28'],
    ['Яблоки Айдаред кг', '0.851', '630', '536.13', '73.95'],
    ['Мыло Жировой Комбинат Детское Ромашка 150г', '1', '340', '340', '46.9'],
    ['Бананы Эквадор кг', '0.478', '955', '456.49', '62.96']
  ]
  expect(convertReceipt(taxedDiscounts)).toEqual({
    completeness: 'full',
    currency: 'KZT',
    operation: 'sale',
    issuedAt: { date: '2026-12-15', time: '20:26:51' },
    totalAmount: '6917',
    merchant: {
      name: 'ТОО "Супермаркет "Солнечный"',
      identifiers: [{ value: '120440002897', countryCode: 'KZ', scheme: 'BIN' }],
      address: 'г.Костанай, Костанайская область, Костанай Г.А., ул. Курганская, д. 2А, н.п. 3'
    },
    items: items.map(([name, quantity, unitPrice, totalAmount, vat]) => ({
      name,
      quantity,
      unit: 'Дана/Штука',
      unitPrice,
      totalAmount,
      adjustments: [{ kind: 'tax', name: 'ҚҚС/НДС', amount: vat }]
    })),
    adjustments: ['-0.08', '-11.79', '-2.21', '-17.9', '-3.01', '-1.91', '-2.56'].map(amount => ({
      kind: 'discount', name: 'Скидка', amount
    })),
    payments: [{ method: 'card', amount: '6917' }]
  })
})
