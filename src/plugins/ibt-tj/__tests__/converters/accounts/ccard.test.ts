import { AccountType } from '../../../../../types/zenmoney'
import { convertAccounts } from '../../../converters'
import { ParsedStatement } from '../../../models'

// Source: the complete IBT24 USD payment account statement in __tests__/fixtures/statement-usd-2026-11.txt,
// as parsed by parser-pdf (see parser/parseStatement.test.ts); anonymized for the public branch.
// The account conversion needs every row: the summary amounts are assigned by reconciling them with the rows.
describe('convertAccounts', () => {
  it('converts a USD payment account with its card and the reconciled closing balance', () => {
    const statement: ParsedStatement = {
      accountNumber: '20228840000000000001',
      periodStart: '03.11.2026',
      periodEnd: '04.12.2026',
      summaryAmounts: [
        { sum: 24427.18, instrument: 'USD' },
        { sum: 17465.46, instrument: 'USD' },
        { sum: 24532.16, instrument: 'USD' },
        { sum: 17570.44, instrument: 'USD' }
      ],
      rows: [
        {
          operationDate: '01.12.2026',
          operationTime: '20:55:14',
          processingDate: '03.12.2026',
          authCode: '010662',
          description: 'Оплата Purchase (POS - o) 18002752273, 01.12.26 20:55:14 010662 Код авторизации:010662',
          amounts: [{ sum: -44.96, instrument: 'USD' }, { sum: -44.96, instrument: 'USD' }],
          place: 'APPLEADS APPLE226, 18002752273,'
        },
        {
          operationDate: '01.12.2026',
          operationTime: '20:47:05',
          processingDate: '03.12.2026',
          authCode: '973910',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 01.12.26 20:47:05 973910 Код авторизации:973910',
          amounts: [{ sum: -21.91, instrument: 'USD' }, { sum: -21.91, instrument: 'USD' }],
          place: 'APPLEADS APPLE82, 800 275 2273,'
        },
        {
          operationDate: '01.12.2026',
          operationTime: '20:47:04',
          processingDate: '03.12.2026',
          authCode: '973760',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 01.12.26 20:47:04 973760 Код авторизации:973760',
          amounts: [{ sum: -58.34, instrument: 'USD' }, { sum: -58.34, instrument: 'USD' }],
          place: 'APPLEADS APPLE61, 800 275 2273,'
        },
        {
          operationDate: '30.11.2026',
          operationTime: '17:27:20',
          processingDate: '30.11.2026',
          authCode: null,
          description: 'Перевод через XFERIN. ID операции: 441cd2ba-b9d0-439f-bf3e-2b4fd02a804eae7afca9-dd80-46c5-be07-64a5c3332376. Отправитель:',
          amounts: [{ sum: 99009.9, instrument: 'RUB' }, { sum: 1178.22, instrument: 'USD' }],
          place: null
        },
        {
          operationDate: '30.11.2026',
          operationTime: '17:06:59',
          processingDate: '03.12.2026',
          authCode: '765733',
          description: 'Оплата Purchase (POS - o) BANGKOK, 30.11.26 17:06:59 765733 Код авторизации:765733',
          amounts: [{ sum: -334, instrument: 'THB' }, { sum: -10.01, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '30.11.2026',
          operationTime: '15:16:52',
          processingDate: '02.12.2026',
          authCode: '308364',
          description: 'Оплата Purchase (POS - o) BANGKOK, 30.11.26 15:16:52 308364 Код авторизации:308364',
          amounts: [{ sum: -1093, instrument: 'THB' }, { sum: -32.76, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '30.11.2026',
          operationTime: '15:09:17',
          processingDate: '02.12.2026',
          authCode: '192554',
          description: 'Оплата Purchase (POS - o) BANGKOK, 30.11.26 15:09:17 192554 Код авторизации:192554',
          amounts: [{ sum: -15, instrument: 'THB' }, { sum: -0.45, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '30.11.2026',
          operationTime: '14:42:15',
          processingDate: '02.12.2026',
          authCode: '773346',
          description: 'Оплата Purchase (POS - o) BANGKOK, 30.11.26 14:42:15 773346 Код авторизации:773346',
          amounts: [{ sum: -2960, instrument: 'THB' }, { sum: -88.73, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '30.11.2026',
          operationTime: '08:35:21',
          processingDate: '02.12.2026',
          authCode: '982156',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 30.11.26 08:35:21 982156 Код авторизации:982156',
          amounts: [{ sum: -503.9, instrument: 'USD' }, { sum: -503.9, instrument: 'USD' }],
          place: 'APPLEADS-USD, 800 275 2273,'
        },
        {
          operationDate: '30.11.2026',
          operationTime: '04:02:13',
          processingDate: '01.12.2026',
          authCode: '491681',
          description: 'Оплата Purchase (POS - o) cc google com, 30.11.26 04:02:13 491681 Код авторизации:491681',
          amounts: [{ sum: -2500, instrument: 'USD' }, { sum: -2500, instrument: 'USD' }],
          place: 'GOOGLE *ADS1234567890, cc google com,'
        },
        {
          operationDate: '30.11.2026',
          operationTime: '03:57:29',
          processingDate: '02.12.2026',
          authCode: '481504',
          description: 'Оплата Purchase (POS - o) BANGKOK, 30.11.26 03:57:29 481504 Код авторизации:481504',
          amounts: [{ sum: -676, instrument: 'THB' }, { sum: -20.26, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '30.11.2026',
          operationTime: '01:05:43',
          processingDate: '01.12.2026',
          authCode: '339402',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 30.11.26 01:05:43 339402 Код авторизации:339402',
          amounts: [{ sum: -505.14, instrument: 'USD' }, { sum: -505.14, instrument: 'USD' }],
          place: 'APPLEADS APPLE164, 800 275 2273,'
        },
        {
          operationDate: '29.11.2026',
          operationTime: '14:12:54',
          processingDate: '01.12.2026',
          authCode: '747655',
          description: 'Оплата Purchase (POS - o) BANGKOK, 29.11.26 14:12:54 747655 Код авторизации:747655',
          amounts: [{ sum: -949, instrument: 'THB' }, { sum: -28.45, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '29.11.2026',
          operationTime: '07:15:53',
          processingDate: '30.11.2026',
          authCode: null,
          description: 'Перевод через Sberbank. ID операции: a7dc17b5-726d-48cf-81f0-29a2687efc95. Отправитель: Иван И.. Получатель:',
          amounts: [{ sum: 187150, instrument: 'RUB' }, { sum: 2227.09, instrument: 'USD' }],
          place: null
        },
        {
          operationDate: '28.11.2026',
          operationTime: '16:02:15',
          processingDate: '30.11.2026',
          authCode: '920301',
          description: 'Оплата Purchase (POS - o) BANGKOK, 28.11.26 16:02:15 920301 Код авторизации:920301',
          amounts: [{ sum: -681, instrument: 'THB' }, { sum: -20.41, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '28.11.2026',
          operationTime: '14:35:23',
          processingDate: '30.11.2026',
          authCode: '782748',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 28.11.26 14:35:23 782748 Код авторизации:782748',
          amounts: [{ sum: -506.3, instrument: 'USD' }, { sum: -506.3, instrument: 'USD' }],
          place: 'APPLEADS APPLE164, 800 275 2273,'
        },
        {
          operationDate: '28.11.2026',
          operationTime: '11:45:59',
          processingDate: '30.11.2026',
          authCode: '184263',
          description: 'Оплата Purchase (POS - o) BANGKOK, 28.11.26 11:45:59 184263 Код авторизации:184263',
          amounts: [{ sum: -1337, instrument: 'THB' }, { sum: -40.08, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '28.11.2026',
          operationTime: '06:33:08',
          processingDate: '30.11.2026',
          authCode: '688551',
          description: 'Оплата Purchase (POS - o) BANGKOK, 28.11.26 06:33:08 688551 Код авторизации:688551',
          amounts: [{ sum: -10, instrument: 'THB' }, { sum: -0.3, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '28.11.2026',
          operationTime: '06:25:25',
          processingDate: '30.11.2026',
          authCode: '622815',
          description: 'Оплата Purchase (POS - o) TYPESAFE AI, 28.11.26 06:25:25 622815 Код авторизации:622815',
          amounts: [{ sum: -5, instrument: 'USD' }, { sum: -5, instrument: 'USD' }],
          place: 'TYPESAFE AI, INC., TYPESAFE AI,'
        },
        {
          operationDate: '28.11.2026',
          operationTime: '06:02:49',
          processingDate: '30.11.2026',
          authCode: '454049',
          description: 'Оплата Purchase (POS - o) BANGKOK, 28.11.26 06:02:49 454049 Код авторизации:454049',
          amounts: [{ sum: -1333, instrument: 'THB' }, { sum: -39.96, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '27.11.2026',
          operationTime: '17:54:03',
          processingDate: '30.11.2026',
          authCode: '950870',
          description: 'Оплата Purchase (POS - o) BANGKOK, 27.11.26 17:54:03 950870 Код авторизации:950870',
          amounts: [{ sum: -660, instrument: 'THB' }, { sum: -19.73, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '27.11.2026',
          operationTime: '08:35:56',
          processingDate: '30.11.2026',
          authCode: '901842',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 27.11.26 08:35:56 901842 Код авторизации:901842',
          amounts: [{ sum: -507.5, instrument: 'USD' }, { sum: -507.5, instrument: 'USD' }],
          place: 'APPLEADS-USD, 800 275 2273,'
        },
        {
          operationDate: '27.11.2026',
          operationTime: '05:33:38',
          processingDate: '28.11.2026',
          authCode: '849902',
          description: 'Оплата Purchase (POS - o) cc google com, 27.11.26 05:33:38 849902 Код авторизации:849902',
          amounts: [{ sum: -2000, instrument: 'USD' }, { sum: -2000, instrument: 'USD' }],
          place: 'GOOGLE *ADS1234567890, cc google com,'
        },
        {
          operationDate: '27.11.2026',
          operationTime: '05:05:22',
          processingDate: '30.11.2026',
          authCode: '677577',
          description: 'Оплата Purchase (POS - o) 18002752273, 27.11.26 05:05:22 677577 Код авторизации:677577',
          amounts: [{ sum: -45.91, instrument: 'USD' }, { sum: -45.91, instrument: 'USD' }],
          place: 'APPLEADS APPLE228, 18002752273,'
        },
        {
          operationDate: '26.11.2026',
          operationTime: '08:22:02',
          processingDate: '28.11.2026',
          authCode: '084822',
          description: 'Оплата Purchase (POS - o) BANGKOK, 26.11.26 08:22:02 084822 Код авторизации:084822',
          amounts: [{ sum: -1343, instrument: 'THB' }, { sum: -40.21, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '25.11.2026',
          operationTime: '18:06:34',
          processingDate: '28.11.2026',
          authCode: '825222',
          description: 'Оплата Purchase (POS - o) BANGKOK, 25.11.26 18:06:34 825222 Код авторизации:825222',
          amounts: [{ sum: -155, instrument: 'THB' }, { sum: -4.65, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '25.11.2026',
          operationTime: '10:50:40',
          processingDate: '27.11.2026',
          authCode: '796021',
          description: 'Оплата Purchase (POS - o) BANGKOK, 25.11.26 10:50:40 796021 Код авторизации:796021',
          amounts: [{ sum: -705, instrument: 'THB' }, { sum: -21.14, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '25.11.2026',
          operationTime: '10:46:17',
          processingDate: '27.11.2026',
          authCode: '727826',
          description: 'Оплата Purchase (POS - o) BANGKOK, 25.11.26 10:46:17 727826 Код авторизации:727826',
          amounts: [{ sum: -538, instrument: 'THB' }, { sum: -16.13, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '24.11.2026',
          operationTime: '22:01:54',
          processingDate: '26.11.2026',
          authCode: '726133',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 24.11.26 22:01:54 726133 Код авторизации:726133',
          amounts: [{ sum: -506.18, instrument: 'USD' }, { sum: -506.18, instrument: 'USD' }],
          place: 'APPLEADS-USD, 800 275 2273,'
        },
        {
          operationDate: '24.11.2026',
          operationTime: '20:16:38',
          processingDate: '26.11.2026',
          authCode: '331036',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 24.11.26 20:16:38 331036 Код авторизации:331036',
          amounts: [{ sum: -24.92, instrument: 'USD' }, { sum: -24.92, instrument: 'USD' }],
          place: 'APPLEADS APPLE82, 800 275 2273,'
        },
        {
          operationDate: '24.11.2026',
          operationTime: '20:15:09',
          processingDate: '26.11.2026',
          authCode: '323341',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 24.11.26 20:15:09 323341 Код авторизации:323341',
          amounts: [{ sum: -70.21, instrument: 'USD' }, { sum: -70.21, instrument: 'USD' }],
          place: 'APPLEADS APPLE61, 800 275 2273,'
        },
        {
          operationDate: '24.11.2026',
          operationTime: '20:10:28',
          processingDate: '26.11.2026',
          authCode: '298640',
          description: 'Оплата Purchase (POS - o) 18002752273, 24.11.26 20:10:28 298640 Код авторизации:298640',
          amounts: [{ sum: -39.55, instrument: 'USD' }, { sum: -39.55, instrument: 'USD' }],
          place: 'APPLEADS APPLE226, 18002752273,'
        },
        {
          operationDate: '24.11.2026',
          operationTime: '18:05:11',
          processingDate: '26.11.2026',
          authCode: '245869',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 24.11.26 18:05:11 245869 Код авторизации:245869',
          amounts: [{ sum: -507.85, instrument: 'USD' }, { sum: -507.85, instrument: 'USD' }],
          place: 'APPLEADS APPLE164, 800 275 2273,'
        },
        {
          operationDate: '24.11.2026',
          operationTime: '16:23:37',
          processingDate: '27.11.2026',
          authCode: '200890',
          description: 'Оплата Purchase (POS - o) PHUKET, 24.11.26 16:23:37 200890 Код авторизации:200890',
          amounts: [{ sum: -2090, instrument: 'THB' }, { sum: -62.55, instrument: 'USD' }],
          place: 'NTT*BRUT AND MORE PHUKET, PHUKET,'
        },
        {
          operationDate: '23.11.2026',
          operationTime: '11:05:04',
          processingDate: '25.11.2026',
          authCode: '350616',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 23.11.26 11:05:04 350616 Код авторизации:350616',
          amounts: [{ sum: -1.03, instrument: 'USD' }, { sum: -1.03, instrument: 'USD' }],
          place: 'APPLEADS APPLE170, 800 275 2273,'
        },
        {
          operationDate: '23.11.2026',
          operationTime: '07:59:59',
          processingDate: '23.11.2026',
          authCode: null,
          description: 'Перевод XFERIN. Nofef4432b-9e68-4056-baa3-44cdca371ddcc23223c4-2550-4a05-8c97-c9b553357728 oson_id=9779555',
          amounts: [{ sum: 99009.9, instrument: 'RUB' }, { sum: 1178.22, instrument: 'USD' }],
          place: null
        },
        {
          operationDate: '23.11.2026',
          operationTime: '07:52:54',
          processingDate: '23.11.2026',
          authCode: null,
          description: 'Перевод Sberbank. No9902dd0b-d727-4e1e-8f12-dbc8e3c6fba7 oson_id=9779520',
          amounts: [{ sum: 275800, instrument: 'RUB' }, { sum: 3282.02, instrument: 'USD' }],
          place: null
        },
        {
          operationDate: '23.11.2026',
          operationTime: '05:36:02',
          processingDate: '24.11.2026',
          authCode: '035963',
          description: 'Оплата Purchase (POS - o) cc google com, 23.11.26 05:36:02 035963 Код авторизации:035963',
          amounts: [{ sum: -1500, instrument: 'USD' }, { sum: -1500, instrument: 'USD' }],
          place: 'GOOGLE *ADS1234567890, cc google com,'
        },
        {
          operationDate: '22.11.2026',
          operationTime: '00:05:06',
          processingDate: '23.11.2026',
          authCode: '348234',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 22.11.26 00:05:06 348234 Код авторизации:348234',
          amounts: [{ sum: -501.58, instrument: 'USD' }, { sum: -501.58, instrument: 'USD' }],
          place: 'APPLEADS-USD, 800 275 2273,'
        },
        {
          operationDate: '21.11.2026',
          operationTime: '20:23:39',
          processingDate: '23.11.2026',
          authCode: '717709',
          description: 'Оплата Purchase (POS - o) OPENAI COM, 21.11.26 20:23:39 717709 Код авторизации:717709',
          amounts: [{ sum: -69.29, instrument: 'USD' }, { sum: -69.29, instrument: 'USD' }],
          place: 'OPENAI *CHATGPT SUBSCR, OPENAI COM,'
        },
        {
          operationDate: '21.11.2026',
          operationTime: '18:35:21',
          processingDate: '23.11.2026',
          authCode: '974570',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 21.11.26 18:35:21 974570 Код авторизации:974570',
          amounts: [{ sum: -512.33, instrument: 'USD' }, { sum: -512.33, instrument: 'USD' }],
          place: 'APPLEADS APPLE164, 800 275 2273,'
        },
        {
          operationDate: '21.11.2026',
          operationTime: '07:54:13',
          processingDate: '23.11.2026',
          authCode: '414967',
          description: 'Оплата Purchase (POS - o) BANGKOK, 21.11.26 07:54:13 414967 Код авторизации:414967',
          amounts: [{ sum: -1655, instrument: 'THB' }, { sum: -49.59, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '21.11.2026',
          operationTime: '06:35:57',
          processingDate: '23.11.2026',
          authCode: null,
          description: 'Комиссия за ежемесячное обслуживание карты 4126***0000. Период с 23.10.26 по 22.11.26',
          amounts: [{ sum: -5, instrument: 'USD' }, { sum: -46.06, instrument: 'TJS' }],
          place: null
        },
        {
          operationDate: '20.11.2026',
          operationTime: '16:07:24',
          processingDate: '23.11.2026',
          authCode: '533543',
          description: 'Оплата Purchase (POS - o) BANGKOK, 20.11.26 16:07:24 533543 Код авторизации:533543',
          amounts: [{ sum: -396, instrument: 'THB' }, { sum: -11.89, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '20.11.2026',
          operationTime: '10:47:49',
          processingDate: '23.11.2026',
          authCode: '571848',
          description: 'Оплата Purchase (POS - o) BANGKOK, 20.11.26 10:47:49 571848 Код авторизации:571848',
          amounts: [{ sum: -329, instrument: 'THB' }, { sum: -9.88, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '20.11.2026',
          operationTime: '05:55:50',
          processingDate: '23.11.2026',
          authCode: '529929',
          description: 'Оплата Purchase (POS - o) BANGKOK, 20.11.26 05:55:50 529929 Код авторизации:529929',
          amounts: [{ sum: -406, instrument: 'THB' }, { sum: -12.18, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '20.11.2026',
          operationTime: '05:05:11',
          processingDate: '23.11.2026',
          authCode: '187926',
          description: 'Оплата Purchase (POS - o) 18002752273, 20.11.26 05:05:11 187926 Код авторизации:187926',
          amounts: [{ sum: -50.91, instrument: 'USD' }, { sum: -50.91, instrument: 'USD' }],
          place: 'APPLEADS APPLE228, 18002752273,'
        },
        {
          operationDate: '18.11.2026',
          operationTime: '18:35:36',
          processingDate: '20.11.2026',
          authCode: '906490',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 18.11.26 18:35:36 906490 Код авторизации:906490',
          amounts: [{ sum: -500.19, instrument: 'USD' }, { sum: -500.19, instrument: 'USD' }],
          place: 'APPLEADS-USD, 800 275 2273,'
        },
        {
          operationDate: '18.11.2026',
          operationTime: '14:12:54',
          processingDate: '20.11.2026',
          authCode: '827693',
          description: 'Оплата Purchase (POS - o) BANGKOK, 18.11.26 14:12:54 827693 Код авторизации:827693',
          amounts: [{ sum: -1370, instrument: 'THB' }, { sum: -41.19, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '18.11.2026',
          operationTime: '14:02:02',
          processingDate: '20.11.2026',
          authCode: '661831',
          description: 'Оплата Purchase (POS - o) BANGKOK, 18.11.26 14:02:02 661831 Код авторизации:661831',
          amounts: [{ sum: -160, instrument: 'THB' }, { sum: -4.81, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '18.11.2026',
          operationTime: '09:08:44',
          processingDate: '20.11.2026',
          authCode: '047990',
          description: 'Оплата Purchase (POS - o) BANGKOK, 18.11.26 09:08:44 047990 Код авторизации:047990',
          amounts: [{ sum: -769, instrument: 'THB' }, { sum: -23.12, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '18.11.2026',
          operationTime: '06:56:28',
          processingDate: '20.11.2026',
          authCode: '242779',
          description: 'Оплата Purchase (POS - o) BANGKOK, 18.11.26 06:56:28 242779 Код авторизации:242779',
          amounts: [{ sum: -321, instrument: 'THB' }, { sum: -9.65, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '18.11.2026',
          operationTime: '05:07:35',
          processingDate: '20.11.2026',
          authCode: '319868',
          description: 'Оплата Purchase (POS - o) BANGKOK, 18.11.26 05:07:35 319868 Код авторизации:319868',
          amounts: [{ sum: -1064, instrument: 'THB' }, { sum: -31.99, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '18.11.2026',
          operationTime: '00:00:00',
          processingDate: '20.11.2026',
          authCode: '035905',
          description: 'Возврат Refund 495 465 8090, 18.11.26 00:00:00 035905 TransactionId :39121600074',
          amounts: [{ sum: 3239.32, instrument: 'USD' }, { sum: 3239.32, instrument: 'USD' }],
          place: 'AIRBNB * HMAAAAAAAA, 495 465 8090,'
        },
        {
          operationDate: '17.11.2026',
          operationTime: '19:45:23',
          processingDate: '19.11.2026',
          authCode: '962046',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 17.11.26 19:45:23 962046 Код авторизации:962046',
          amounts: [{ sum: -13.08, instrument: 'USD' }, { sum: -13.08, instrument: 'USD' }],
          place: 'APPLEADS APPLE82, 800 275 2273,'
        },
        {
          operationDate: '17.11.2026',
          operationTime: '19:42:02',
          processingDate: '19.11.2026',
          authCode: '922501',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 17.11.26 19:42:02 922501 Код авторизации:922501',
          amounts: [{ sum: -65.46, instrument: 'USD' }, { sum: -65.46, instrument: 'USD' }],
          place: 'APPLEADS APPLE61, 800 275 2273,'
        },
        {
          operationDate: '17.11.2026',
          operationTime: '19:41:01',
          processingDate: '19.11.2026',
          authCode: '915965',
          description: 'Оплата Purchase (POS - o) 18002752273, 17.11.26 19:41:01 915965 Код авторизации:915965',
          amounts: [{ sum: -34.8, instrument: 'USD' }, { sum: -34.8, instrument: 'USD' }],
          place: 'APPLEADS APPLE226, 18002752273,'
        },
        {
          operationDate: '17.11.2026',
          operationTime: '19:13:14',
          processingDate: '19.11.2026',
          authCode: '722782',
          description: 'Оплата Purchase (POS - o) London, 17.11.26 19:13:14 722782 Код авторизации:722782',
          amounts: [{ sum: -11.59, instrument: 'USD' }, { sum: -11.59, instrument: 'USD' }],
          place: 'PADDLE.NET* SETAPP, London,'
        },
        {
          operationDate: '17.11.2026',
          operationTime: '14:54:02',
          processingDate: '19.11.2026',
          authCode: '874231',
          description: 'Оплата Purchase (POS - o) BANGKOK, 17.11.26 14:54:02 874231 Код авторизации:874231',
          amounts: [{ sum: -1050, instrument: 'THB' }, { sum: -31.53, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '17.11.2026',
          operationTime: '07:01:48',
          processingDate: '19.11.2026',
          authCode: '494695',
          description: 'Оплата Purchase (POS - o) BANGKOK, 17.11.26 07:01:48 494695 Код авторизации:494695',
          amounts: [{ sum: -1316, instrument: 'THB' }, { sum: -39.5, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '16.11.2026',
          operationTime: '18:49:16',
          processingDate: '19.11.2026',
          authCode: '715086',
          description: 'Оплата Purchase (POS - o) BANGKOK, 16.11.26 18:49:16 715086 Код авторизации:715086',
          amounts: [{ sum: -1555, instrument: 'THB' }, { sum: -46.71, instrument: 'USD' }],
          place: 'WWW.GRAB.COM, BANGKOK,'
        },
        {
          operationDate: '16.11.2026',
          operationTime: '10:36:24',
          processingDate: '18.11.2026',
          authCode: '291764',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 16.11.26 10:36:24 291764 Код авторизации:291764',
          amounts: [{ sum: -0.08, instrument: 'USD' }, { sum: -0.08, instrument: 'USD' }],
          place: 'APPLEADS APPLE170, 800 275 2273,'
        },
        {
          operationDate: '16.11.2026',
          operationTime: '02:35:57',
          processingDate: '17.11.2026',
          authCode: '864560',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 16.11.26 02:35:57 864560 Код авторизации:864560',
          amounts: [{ sum: -508.55, instrument: 'USD' }, { sum: -508.55, instrument: 'USD' }],
          place: 'APPLEADS APPLE164, 800 275 2273,'
        },
        {
          operationDate: '15.11.2026',
          operationTime: '23:35:24',
          processingDate: '17.11.2026',
          authCode: '728806',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 15.11.26 23:35:24 728806 Код авторизации:728806',
          amounts: [{ sum: -504.41, instrument: 'USD' }, { sum: -504.41, instrument: 'USD' }],
          place: 'APPLEADS-USD, 800 275 2273,'
        },
        {
          operationDate: '13.11.2026',
          operationTime: '04:35:19',
          processingDate: '16.11.2026',
          authCode: '660806',
          description: 'Оплата Purchase (POS - o) 18002752273, 13.11.26 04:35:19 660806 Код авторизации:660806',
          amounts: [{ sum: -46.15, instrument: 'USD' }, { sum: -46.15, instrument: 'USD' }],
          place: 'APPLEADS APPLE228, 18002752273,'
        },
        {
          operationDate: '12.11.2026',
          operationTime: '21:35:20',
          processingDate: '16.11.2026',
          authCode: '121954',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 12.11.26 21:35:20 121954 Код авторизации:121954',
          amounts: [{ sum: -514.86, instrument: 'USD' }, { sum: -514.86, instrument: 'USD' }],
          place: 'APPLEADS-USD, 800 275 2273,'
        },
        {
          operationDate: '12.11.2026',
          operationTime: '10:40:04',
          processingDate: '16.11.2026',
          authCode: '502684',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 12.11.26 10:40:04 502684 Код авторизации:502684',
          amounts: [{ sum: -505.48, instrument: 'USD' }, { sum: -505.48, instrument: 'USD' }],
          place: 'APPLEADS APPLE164, 800 275 2273,'
        },
        {
          operationDate: '10.11.2026',
          operationTime: '19:45:37',
          processingDate: '12.11.2026',
          authCode: '923959',
          description: 'Оплата Purchase (POS - o) 18002752273, 10.11.26 19:45:37 923959 Код авторизации:923959',
          amounts: [{ sum: -30.47, instrument: 'USD' }, { sum: -30.47, instrument: 'USD' }],
          place: 'APPLEADS APPLE226, 18002752273,'
        },
        {
          operationDate: '10.11.2026',
          operationTime: '19:45:30',
          processingDate: '12.11.2026',
          authCode: '922213',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 10.11.26 19:45:30 922213 Код авторизации:922213',
          amounts: [{ sum: -63.1, instrument: 'USD' }, { sum: -63.1, instrument: 'USD' }],
          place: 'APPLEADS APPLE61, 800 275 2273,'
        },
        {
          operationDate: '10.11.2026',
          operationTime: '19:45:28',
          processingDate: '12.11.2026',
          authCode: '921821',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 10.11.26 19:45:28 921821 Код авторизации:921821',
          amounts: [{ sum: -12.54, instrument: 'USD' }, { sum: -12.54, instrument: 'USD' }],
          place: 'APPLEADS APPLE82, 800 275 2273,'
        },
        {
          operationDate: '09.11.2026',
          operationTime: '19:35:22',
          processingDate: '11.11.2026',
          authCode: '724196',
          description: 'Оплата Purchase (POS - o) OPENAI COM, 09.11.26 19:35:22 724196 Код авторизации:724196',
          amounts: [{ sum: -116, instrument: 'USD' }, { sum: -116, instrument: 'USD' }],
          place: 'OPENAI *CHATGPT SUBSCR, OPENAI COM,'
        },
        {
          operationDate: '09.11.2026',
          operationTime: '17:09:48',
          processingDate: '09.11.2026',
          authCode: null,
          description: 'Перевод Sberbank. No4a1a6b10-4af3-4dce-a7d3-aadbc21bb1bc oson_id=9584494',
          amounts: [{ sum: 246250, instrument: 'RUB' }, { sum: 2930.38, instrument: 'USD' }],
          place: null
        },
        {
          operationDate: '09.11.2026',
          operationTime: '10:35:56',
          processingDate: '11.11.2026',
          authCode: '984717',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 09.11.26 10:35:56 984717 Код авторизации:984717',
          amounts: [{ sum: -0.75, instrument: 'USD' }, { sum: -0.75, instrument: 'USD' }],
          place: 'APPLEADS APPLE170, 800 275 2273,'
        },
        {
          operationDate: '09.11.2026',
          operationTime: '06:36:45',
          processingDate: '11.11.2026',
          authCode: '589917',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 09.11.26 06:36:45 589917 Код авторизации:589917',
          amounts: [{ sum: -507.27, instrument: 'USD' }, { sum: -507.27, instrument: 'USD' }],
          place: 'APPLEADS-USD, 800 275 2273,'
        },
        {
          operationDate: '08.11.2026',
          operationTime: '06:36:48',
          processingDate: '09.11.2026',
          authCode: null,
          description: 'Перевод Sberbank. Nob02f6c20-f822-4be7-835c-96d9d87c151e oson_id=9565585',
          amounts: [{ sum: 246250, instrument: 'RUB' }, { sum: 2905.75, instrument: 'USD' }],
          place: null
        },
        {
          operationDate: '08.11.2026',
          operationTime: '06:36:48',
          processingDate: '09.11.2026',
          authCode: null,
          description: 'Перевод XFERIN. No0e9c2e81-81ff-4563-8b94-90a9078f36cf55fa397a-7d67-4e75-81b6-6401edb1b184 oson_id=9565599',
          amounts: [{ sum: 99009.9, instrument: 'RUB' }, { sum: 1168.32, instrument: 'USD' }],
          place: null
        },
        {
          operationDate: '08.11.2026',
          operationTime: '00:05:37',
          processingDate: '09.11.2026',
          authCode: '901014',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 08.11.26 00:05:37 901014 Код авторизации:901014',
          amounts: [{ sum: -505.98, instrument: 'USD' }, { sum: -505.98, instrument: 'USD' }],
          place: 'APPLEADS APPLE164, 800 275 2273,'
        },
        {
          operationDate: '07.11.2026',
          operationTime: '07:53:12',
          processingDate: '09.11.2026',
          authCode: '646448',
          description: 'Оплата Purchase (POS - o) 495 465 8090, 07.11.26 07:53:12 646448 Код авторизации:646448',
          amounts: [{ sum: -3465.72, instrument: 'USD' }, { sum: -3465.72, instrument: 'USD' }],
          place: 'AIRBNB * HMAAAAAAAA, 495 465 8090,'
        },
        {
          operationDate: '06.11.2026',
          operationTime: '05:36:23',
          processingDate: '09.11.2026',
          authCode: '184522',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 06.11.26 05:36:23 184522 Код авторизации:184522',
          amounts: [{ sum: -507.23, instrument: 'USD' }, { sum: -507.23, instrument: 'USD' }],
          place: 'APPLEADS-USD, 800 275 2273,'
        },
        {
          operationDate: '06.11.2026',
          operationTime: '04:35:13',
          processingDate: '09.11.2026',
          authCode: '814120',
          description: 'Оплата Purchase (POS - o) 18002752273, 06.11.26 04:35:13 814120 Код авторизации:814120',
          amounts: [{ sum: -45.37, instrument: 'USD' }, { sum: -45.37, instrument: 'USD' }],
          place: 'APPLEADS APPLE228, 18002752273,'
        },
        {
          operationDate: '04.11.2026',
          operationTime: '11:38:39',
          processingDate: '04.11.2026',
          authCode: null,
          description: 'Перевод Sberbank. Noa5c941df-cac5-4a50-bbe2-e7c97ddd7909 oson_id=9510387',
          amounts: [{ sum: 246250, instrument: 'RUB' }, { sum: 2930.38, instrument: 'USD' }],
          place: null
        },
        {
          operationDate: '04.11.2026',
          operationTime: '04:06:29',
          processingDate: '09.11.2026',
          authCode: '475916',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 04.11.26 04:06:29 475916 Код авторизации:475916',
          amounts: [{ sum: -507.93, instrument: 'USD' }, { sum: -507.93, instrument: 'USD' }],
          place: 'APPLEADS APPLE164, 800 275 2273,'
        },
        {
          operationDate: '03.11.2026',
          operationTime: '22:36:28',
          processingDate: '05.11.2026',
          authCode: '148092',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 03.11.26 22:36:28 148092 Код авторизации:148092',
          amounts: [{ sum: -510.69, instrument: 'USD' }, { sum: -510.69, instrument: 'USD' }],
          place: 'APPLEADS-USD, 800 275 2273,'
        },
        {
          operationDate: '03.11.2026',
          operationTime: '20:10:21',
          processingDate: '05.11.2026',
          authCode: '645617',
          description: 'Оплата Purchase (POS - o) 18002752273, 03.11.26 20:10:21 645617 Код авторизации:645617',
          amounts: [{ sum: -27.37, instrument: 'USD' }, { sum: -27.37, instrument: 'USD' }],
          place: 'APPLEADS APPLE226, 18002752273,'
        },
        {
          operationDate: '03.11.2026',
          operationTime: '20:10:20',
          processingDate: '05.11.2026',
          authCode: '645480',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 03.11.26 20:10:20 645480 Код авторизации:645480',
          amounts: [{ sum: -57.87, instrument: 'USD' }, { sum: -57.87, instrument: 'USD' }],
          place: 'APPLEADS APPLE61, 800 275 2273,'
        },
        {
          operationDate: '03.11.2026',
          operationTime: '19:55:55',
          processingDate: '05.11.2026',
          authCode: '533819',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 03.11.26 19:55:55 533819 Код авторизации:533819',
          amounts: [{ sum: -20.73, instrument: 'USD' }, { sum: -20.73, instrument: 'USD' }],
          place: 'APPLEADS APPLE82, 800 275 2273,'
        },
        {
          operationDate: '03.11.2026',
          operationTime: '07:08:20',
          processingDate: '03.11.2026',
          authCode: null,
          description: 'Перевод Sberbank. Noa4690377-afd9-42cd-9ee8-d94b8eb51a65 oson_id=9492427',
          amounts: [{ sum: 275800, instrument: 'RUB' }, { sum: 3309.6, instrument: 'USD' }],
          place: null
        },
        {
          operationDate: '03.11.2026',
          operationTime: '04:49:38',
          processingDate: '04.11.2026',
          authCode: '409774',
          description: 'Оплата Purchase (POS - o) London, 03.11.26 04:49:38 409774 Код авторизации:409774',
          amounts: [{ sum: -3399, instrument: 'USD' }, { sum: -3399, instrument: 'USD' }],
          place: 'PADDLE.NET* SCOREBAT, London,'
        },
        {
          operationDate: '02.11.2026',
          operationTime: '13:28:40',
          processingDate: '04.11.2026',
          authCode: '637448',
          description: 'Оплата Purchase (POS - o) guilinshi, 02.11.26 13:28:40 637448 Код авторизации:637448',
          amounts: [{ sum: -1236, instrument: 'CNY' }, { sum: -188.52, instrument: 'USD' }],
          place: 'ALP*guilinlijiangq, guilinshi,'
        },
        {
          operationDate: '02.11.2026',
          operationTime: '10:35:02',
          processingDate: '04.11.2026',
          authCode: '966160',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 02.11.26 10:35:02 966160 Код авторизации:966160',
          amounts: [{ sum: -0.7, instrument: 'USD' }, { sum: -0.7, instrument: 'USD' }],
          place: 'APPLEADS APPLE170, 800 275 2273,'
        },
        {
          operationDate: '02.11.2026',
          operationTime: '00:00:00',
          processingDate: '04.11.2026',
          authCode: '637448',
          description: 'Возврат Refund guilinshi, 02.11.26 00:00:00 637448 TransactionId :38676755029',
          amounts: [{ sum: 1236, instrument: 'CNY' }, { sum: 182.86, instrument: 'USD' }],
          place: 'ALP*guilinlijiangq, guilinshi,'
        },
        {
          operationDate: '01.11.2026',
          operationTime: '04:05:28',
          processingDate: '03.11.2026',
          authCode: '288271',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 01.11.26 04:05:28 288271 Код авторизации:288271',
          amounts: [{ sum: -509.62, instrument: 'USD' }, { sum: -509.62, instrument: 'USD' }],
          place: 'APPLEADS-USD, 800 275 2273,'
        }
      ]
    }

    const expectedAccount = {
      id: '20228840000000000001',
      type: AccountType.ccard,
      title: 'IBT USD',
      instrument: 'USD',
      // Account number, then the card mask from the monthly card fee row
      syncIds: ['20228840000000000001', '4126***0000'],
      // "Остаток на 04.12.2026": 17 465,46 + 24 532,16 - 24 427,18
      balance: 17570.44
    }

    expect(convertAccounts([statement])).toEqual([expectedAccount])
    // Importing the same statement twice describes one account with the same snapshot
    expect(convertAccounts([statement, statement])).toEqual([expectedAccount])
  })
})
