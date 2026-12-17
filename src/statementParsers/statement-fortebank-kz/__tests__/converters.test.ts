import { Account, AccountReferenceById, AccountType } from '../../../types/zenmoney'
import { convertAccount, convertTransaction, convertDeposit } from '../converters'
import { ParsedTransaction, ParsedHeader } from '../models'

describe('Fortebank Converters', () => {
  describe('convertAccount', () => {
    it('should convert parsed header to account', () => {
      const header = {
        accountNumber: 'KZ1234567890',
        currency: 'KZT'
      }
      const account = convertAccount(header)
      expect(account).toEqual({
        id: 'KZ1234567890',
        title: 'KZ1234567890',
        type: AccountType.checking,
        instrument: 'KZT',
        syncIds: ['KZ1234567890'],
        balance: null
      })
    })

    it('should handle missing header fields', () => {
      const account = convertAccount({})
      expect(account.id).toBe('unknown-account')
      expect(account.instrument).toBe('KZT')
    })

    it('should convert header with balance', () => {
      const header = {
        accountNumber: 'KZ123',
        currency: 'KZT',
        balance: 123.45
      }
      const account = convertAccount(header)
      expect(account.balance).toBe(123.45)
    })
  })

  describe('convertDeposit', () => {
    // Complete parsed headers from test_data/deposit_statementKZT-{RU,EN,KZ}.txt.
    // Replace account identifiers consistently for public converter fixtures.
    it.each<[ParsedHeader, Account]>([
      [
        {
          isDeposit: true,
          accountNumber: 'KZ0000000F0000000001',
          currency: 'KZT',
          startDate: '2025-12-11',
          percent: 17,
          productName: 'Сберегательный вклад с пополн. без пролонгации_6 мес',
          startBalance: 0,
          balance: 3600000
        },
        {
          id: 'KZ0000000F0000000001',
          title: 'Сберегательный вклад с пополн. без пролонгации_6 мес',
          type: AccountType.deposit,
          instrument: 'KZT',
          syncIds: ['KZ0000000F0000000001'],
          balance: 3600000,
          startBalance: 0,
          startDate: new Date(2025, 11, 11),
          percent: 17,
          capitalization: false,
          endDateOffsetInterval: 'month',
          endDateOffset: 6,
          payoffInterval: 'month',
          payoffStep: 1
        }
      ],
      [
        {
          isDeposit: true,
          accountNumber: 'KZ0000000F0000000002',
          currency: 'KZT',
          startDate: '2025-12-11',
          percent: 17,
          productName: 'Savings deposit with replenishment, RBSS payment 6 months',
          startBalance: 0,
          balance: 1500000
        },
        {
          id: 'KZ0000000F0000000002',
          title: 'Savings deposit with replenishment, RBSS payment 6 months',
          type: AccountType.deposit,
          instrument: 'KZT',
          syncIds: ['KZ0000000F0000000002'],
          balance: 1500000,
          startBalance: 0,
          startDate: new Date(2025, 11, 11),
          percent: 17,
          capitalization: false,
          endDateOffsetInterval: 'month',
          endDateOffset: 6,
          payoffInterval: 'month',
          payoffStep: 1
        }
      ],
      [
        {
          isDeposit: true,
          accountNumber: 'KZ0000000F0000000003',
          currency: 'KZT',
          startDate: '2025-12-11',
          percent: 16.6,
          productName: 'Толықтыру мүмкіндігі бар жинақ салымы. ҚБҚЖ арқылы төлем – 3 ай',
          startBalance: 0,
          balance: 1500000
        },
        {
          id: 'KZ0000000F0000000003',
          title: 'Толықтыру мүмкіндігі бар жинақ салымы. ҚБҚЖ арқылы төлем – 3 ай',
          type: AccountType.deposit,
          instrument: 'KZT',
          syncIds: ['KZ0000000F0000000003'],
          balance: 1500000,
          startBalance: 0,
          startDate: new Date(2025, 11, 11),
          percent: 16.6,
          capitalization: false,
          endDateOffsetInterval: 'month',
          endDateOffset: 3,
          payoffInterval: 'month',
          payoffStep: 1
        }
      ]
    ])('uses the deposit term printed in the product name %#', (header, account) => {
      expect(convertDeposit(header)).toEqual(account)
    })
  })

  describe('convertTransaction', () => {
    it('should convert parsed expense transaction', () => {
      const pt: ParsedTransaction = {
        date: '01.01.2023',
        amount: -100.00,
        description: 'Purchase SuperStore',
        mcc: 5411,
        operation: 'Purchase',
        details: 'SuperStore',
        originString: ''
      }
      const transaction = convertTransaction(pt, 'acc1')
      expect(transaction.date).toEqual(new Date(2023, 0, 1))
      expect(transaction.movements[0].sum).toBe(-100.00)
      expect((transaction.movements[0].account as AccountReferenceById).id).toBe('acc1')
      // Expect parsed merchant (fallback logic)
      expect(transaction.merchant).toEqual({
        title: 'SuperStore',
        city: null,
        country: null,
        mcc: 5411,
        location: null
      })
      expect(transaction.comment).toBe('')
    })

    it('should convert transaction with location', () => {
      const pt: ParsedTransaction = {
        date: '03.01.2023',
        amount: -500.00,
        description: 'Payment Starbucks Almaty KZ',
        operation: 'Payment',
        details: 'Starbucks Almaty KZ',
        originString: ''
      }
      const transaction = convertTransaction(pt, 'acc1')
      expect(transaction.merchant).toEqual({
        title: 'Starbucks',
        city: 'Almaty',
        country: 'Kazakhstan',
        mcc: null,
        location: null
      })
      expect(transaction.comment).toBe('Payment Starbucks')
    })

    it('should convert parsed income transaction', () => {
      const pt: ParsedTransaction = {
        date: '02.01.2023',
        amount: 1000.00,
        description: 'Transfer',
        operation: 'Transfer',
        details: '',
        originString: ''
      }
      const transaction = convertTransaction(pt, 'acc1')
      expect(transaction.date).toEqual(new Date(2023, 0, 2))
      expect(transaction.movements[0].sum).toBe(1000.00)
      expect(transaction.merchant).toBeNull()
      expect(transaction.comment).toBe('Transfer')
    })

    it('should use parsedDetails when available', () => {
      const pt: ParsedTransaction = {
        date: '04.01.2023',
        amount: -5000.00,
        description: 'Cash withdrawal Halyk Bank, ATM 12345, Almaty',
        operation: 'Cash withdrawal',
        details: 'Halyk Bank, ATM 12345, Almaty',
        parsedDetails: {
          merchantBank: 'Halyk Bank',
          atmCode: 'ATM 12345',
          merchantLocation: 'Almaty, KZ'
        },
        originString: ''
      }

      const transaction = convertTransaction(pt, 'acc1')
      expect(transaction.merchant).toBeNull()
      expect(transaction.comment).toContain('Bank: Halyk Bank')
      expect(transaction.comment).toContain('ATM: ATM 12345')
    })

    it('should use parsedDetails for Purchase', () => {
      const pt: ParsedTransaction = {
        date: '05.01.2023',
        amount: -200.00,
        description: 'Purchase Apple Services, Bank X, MCC: 1234',
        operation: 'Purchase',
        details: 'Apple Services, Bank X, MCC: 1234',
        parsedDetails: {
          merchantName: 'Apple Services',
          merchantBank: 'Bank X',
          mcc: 1234
        },
        originString: ''
      }

      const transaction = convertTransaction(pt, 'acc1')
      expect(transaction.merchant).toEqual({
        title: 'Apple Services',
        city: null,
        country: null,
        mcc: 1234,
        location: null
      })
      expect(transaction.comment).toBe('Bank: Bank X')
    })

    it('should convert transaction with foreign currency', () => {
      const pt: ParsedTransaction = {
        date: '06.01.2023',
        amount: -1375.29,
        description: 'Yandex.Go (31000.00 UZS)',
        operation: 'Purchase',
        details: 'Yandex.Go (31000.00 UZS)',
        parsedDetails: {
          merchantName: 'Yandex.Go',
          mcc: 4789,
          foreignAmount: -31000,
          foreignCurrency: 'UZS'
        },
        originString: ''
      }

      const transaction = convertTransaction(pt, 'acc1')
      expect(transaction.movements[0].invoice).toEqual({
        sum: -31000,
        instrument: 'UZS'
      })
    })

    it('should keep only provider name in payment comment', () => {
      const pt: ParsedTransaction = {
        date: '08.02.2026',
        amount: -50250.49,
        description: 'Платеж Алсеко;NameVC=Коммуналка;VC=2;VC2=3;ServiceId=190;PAYMENT_ID=test-payment-id-0001',
        operation: 'Платеж',
        details: 'Алсеко;NameVC=Коммуналка;VC=2;VC2=3;ServiceId=190;PAYMENT_ID=test-payment-id-0001',
        parsedDetails: {
          merchantName: 'Алсеко;NameVC=Коммуналка;VC=2;VC2=3;ServiceId=190;PAYMENT_ID=test-payment-id-0001'
        },
        originString: ''
      }

      const transaction = convertTransaction(pt, 'acc1')
      expect(transaction.comment).toBe('')
      expect((transaction.merchant as any)?.title).toBe('Алсеко')
    })

    it('should keep provider name for payment with OCR-split PYMENT ID marker', () => {
      const pt: ParsedTransaction = {
        date: '10.01.2026',
        amount: -47978.14,
        description: 'Платеж Алсеко NameVC=Коммуналка VC=2 VC2=3 ServiceId=190 PYMENT ID=test pyment id 0002_',
        operation: 'Платеж',
        details: 'Алсеко NameVC=Коммуналка VC=2 VC2=3 ServiceId=190 PYMENT ID=test pyment id 0002_',
        parsedDetails: {
          merchantName: 'Алсеко NameVC=Коммуналка VC=2 VC2=3 ServiceId=190 PYMENT ID=test pyment id 0002_'
        },
        originString: ''
      }

      const transaction = convertTransaction(pt, 'acc1')
      expect(transaction.comment).toBe('')
      expect((transaction.merchant as any)?.title).toBe('Алсеко')
    })

    it('should mark account replenishment from another bank as transfer', () => {
      const pt: ParsedTransaction = {
        date: '08.02.2026',
        amount: 21400.00,
        description: 'Пополнение счета BCC, ATM/POS: 124884, PEREVOD BCC.KZ, Al-Farabi 38, ALMATY, KZ',
        operation: 'Пополнение счета',
        details: 'BCC, ATM/POS: 124884, PEREVOD BCC.KZ, Al-Farabi 38, ALMATY, KZ',
        parsedDetails: {
          merchantName: 'BCC'
        },
        originString: ''
      }

      const transaction = convertTransaction(pt, 'acc1')
      expect(transaction.comment).toBe('Перевод с карты BCC')
      expect(transaction.movements).toHaveLength(2)
      const secondMovement = transaction.movements[1] as any
      expect(secondMovement.account.type).toBe(AccountType.ccard)
      expect(secondMovement.account.syncIds).toBeNull()
      expect(secondMovement.sum).toBe(-21400)
      expect(transaction.merchant).toBeNull()
    })

    it('should parse city and country for BCC replenishment with split AL MATY', () => {
      const pt: ParsedTransaction = {
        date: '08.02.2026',
        amount: 21400.00,
        description: 'Пополнение счета BCC, ATM/POS: 124884, PEREVOD BCC., Al-Farabi 38, AL MATY',
        operation: 'Пополнение счета',
        details: 'BCC, ATM/POS: 124884, PEREVOD BCC., Al-Farabi 38, AL MATY',
        parsedDetails: {
          merchantName: 'BCC, ATM/POS: 124884, PEREVOD BCC., Al-Farabi 38, AL MATY'
        },
        originString: ''
      }

      const transaction = convertTransaction(pt, 'acc1')
      expect(transaction.merchant).toBeNull()
    })

    it('should strip statement footer from BCC replenishment details', () => {
      const pt: ParsedTransaction = {
        date: '10.01.2026',
        amount: 60000.00,
        description: 'Пополнение счета BCC, ATM/POS: 124884, PEREVOD BCC., Al Farabi 38, ALMATY, KZ Сформировано в Интернет Банкинге Реквизиты: АО «ForteBank» ... Контактные данные: ...',
        operation: 'Пополнение счета',
        details: 'BCC, ATM/POS: 124884, PEREVOD BCC., Al Farabi 38, ALMATY, KZ Сформировано в Интернет Банкинге Реквизиты: АО «ForteBank», Республика Казахстан ... Контактные данные: +7 ...',
        parsedDetails: {
          merchantName: 'BCC, ATM/POS: 124884, PEREVOD BCC., Al Farabi 38, ALMATY, KZ Сформировано в Интернет Банкинге Реквизиты: АО «ForteBank», Республика Казахстан ... Контактные данные: +7 ...'
        },
        originString: ''
      }

      const transaction = convertTransaction(pt, 'acc1')
      expect(transaction.comment).toBe('Перевод с карты BCC')
      expect(transaction.merchant).toBeNull()
    })

    it('should mark replenishment from deposit as internal transfer', () => {
      const pt: ParsedTransaction = {
        date: '08.02.2026',
        amount: 23508.71,
        description: 'Пополнение счета Снятие со вклада (КНП 322) ;ISJUR',
        operation: 'Пополнение счета',
        details: 'Снятие со вклада (КНП 322) ;ISJUR',
        parsedDetails: {
          merchantName: 'Снятие со вклада'
        },
        originString: ''
      }

      const transaction = convertTransaction(pt, 'acc1')
      expect(transaction.comment).toBe('')
      expect(transaction.merchant).toBeNull()
      expect(transaction.movements).toHaveLength(2)
      const secondMovement = transaction.movements[1] as any
      expect(secondMovement.account.type).toBe(AccountType.deposit)
      expect(secondMovement.sum).toBe(-23508.71)
    })

    it('should mark payment bonus as replenishment bonus for provider', () => {
      const pt: ParsedTransaction = {
        date: '08.02.2026',
        amount: 5358.58,
        description: 'Платеж Алсеко;NameVC=Коммуналка;VC=2;VC2=3;ServiceId=190;PAYMENT_ID=test-payment-id-0003;USEBONUS=1;BONUS_AMOUNT=5358.58',
        operation: 'Платеж',
        details: 'Алсеко;NameVC=Коммуналка;VC=2;VC2=3;ServiceId=190;PAYMENT_ID=test-payment-id-0003;USEBONUS=1;BONUS_AMOUNT=5358.58',
        parsedDetails: {
          merchantName: 'Алсеко;NameVC=Коммуналка;VC=2;VC2=3;ServiceId=190;PAYMENT_ID=test-payment-id-0003;USEBONUS=1;BONUS_AMOUNT=5358.58'
        },
        originString: ''
      }

      const transaction = convertTransaction(pt, 'acc1')
      expect(transaction.comment).toBe('')
      expect((transaction.merchant as any)?.title).toBe('Алсеко')
    })

    it('should hide generic receiver transfer placeholders', () => {
      const pt: ParsedTransaction = {
        date: '08.02.2026',
        amount: -16.8,
        description: 'Перевод Получатель:',
        operation: 'Перевод',
        details: 'Получатель:',
        parsedDetails: {
          receiver: 'Получатель:'
        },
        originString: ''
      }

      const transaction = convertTransaction(pt, 'acc1')
      expect(transaction.comment).toBe('')
      expect(transaction.merchant).toBeNull()
      expect(transaction.movements).toHaveLength(2)
      const secondMovement = transaction.movements[1] as any
      expect(secondMovement.account.type).toBe(AccountType.deposit)
      expect(secondMovement.sum).toBe(16.8)
    })
  })
})
