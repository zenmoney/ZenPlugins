import { convertTransactions } from '../../../converters'
import { GetAccountTransactionsResponse, GetTransactionDetailsResponse } from '../../../models'

function makeOther (
  { currency, debit, description, type = 'Other' }: { currency: string, debit: number, description: string, type?: string },
  details: Partial<GetTransactionDetailsResponse>
): GetAccountTransactionsResponse {
  return {
    CurrencyCode: currency,
    TransactionID: '11111111111111#2#81#111111111111',
    ProcessedDate: '2024-01-25T00:00:00',
    CurrencyCodeNumeric: 840,
    ChequeCardNumber: null,
    CreditAmount: 0,
    TransactionBeneficiary: description,
    AccountNumber: '265050000065879810',
    DebitAmount: debit,
    Reference: '<string[12]>',
    Description: description,
    Note: '<string[6]>',
    ValueDate: '2024-01-25T00:00:00',
    TransactionType: type,
    Details: {
      s_Note_st: description,
      c_CurrencyCode_tx: null,
      c_CalculationDate: null,
      c_CardNumber: null,
      s_ValueDate: '2024-01-25T00:00:00',
      s_ProcessedDate: '2024-01-25T00:00:00',
      s_CurrencyCodeNumeric: 840,
      c_DomesticAmount: null,
      s_OrderNumber: '<string[14]>',
      c_TerminalID: null,
      c_DebtorDetails: null,
      DebtorAccount: null,
      m_DebtorAmount: null,
      c_AuthorizationID: null,
      s_CurrencyCode: currency,
      c_Reference: null,
      s_PaymentBasis: null,
      s_Group: '265050000065879810',
      c_Date_tx: '2024-01-25T00:00:00',
      s_ConfirmationDate: '2024-01-26T08:00:00',
      s_Amount: debit,
      c_Amount_tx: null,
      ...details
    }
  }
}

const card = { c_CardNumber: '405477******7026', c_CalculationDate: '2024-01-25T00:00:00', c_AuthorizationID: '<string[6]>' }
const id = '11111111111111#2#81#111111111111'

describe('Other transactions', () => {
  it('converts 1% foreign card fee charged from USD for an EUR payment to expense', () => {
    // Not enough EUR on the multicurrency account: the bank takes the fee from USD
    const transaction = makeOther({ currency: 'USD', debit: 0.5, description: 'Merchant GBR LONDON' },
      { ...card, c_CurrencyCode_tx: 'EUR', c_Amount_tx: 0.4, s_PaymentBasis: 894, c_DebtorDetails: 'Merchant GBR LONDON' })
    expect(convertTransactions([transaction])).toEqual([
      {
        hold: false,
        date: new Date('2024-01-25T00:00:00'),
        movements: [
          { id, account: { id: '265050000065879810USD' }, invoice: { sum: -0.4, instrument: 'EUR' }, sum: -0.5, fee: 0 }
        ],
        merchant: { fullTitle: 'Merchant GBR LONDON', mcc: null, location: null },
        comment: null
      }
    ])
  })

  it.each([
    ['1% foreign card fee in RSD', 'RSD', 30, 'Merchant IRL INTERNET', { ...card, c_CurrencyCode_tx: 'RSD', c_Amount_tx: 30 }],
    ['card insurance', 'RSD', 40, 'OSIGURANJE - PAKET 1', { ...card, c_CurrencyCode_tx: 'RSD', c_Amount_tx: 40 }],
    ['card membership', 'RSD', 100, 'Naplata članarine', { s_Note_st: 'Članarina za karticu br. 405477******7026, 25.01.24' }]
  ])('converts %s to expense', (_, currency, debit, description, details) => {
    const [transaction] = convertTransactions([makeOther({ currency, debit, description }, details)])
    expect(transaction.movements).toEqual([
      { id, account: { id: '265050000065879810' + currency }, invoice: null, sum: -debit, fee: 0 }
    ])
  })

  it('converts SMART ATM withdrawal (payment code 190) to cash withdrawal', () => {
    const transaction = makeOther({ currency: 'RSD', debit: 20000, description: 'SMART ATM - Isplata' }, {
      s_PaymentBasis: 190,
      DebtorAccount: '265050000065879810',
      s_Note_st: 'SMART ATM - <string[6]>, <string[24]>. Gotovinska isplata sa računa <string[18]>'
    })
    expect(convertTransactions([transaction])[0].movements).toEqual([
      { id, account: { id: '265050000065879810RSD' }, invoice: null, sum: -20000, fee: 0 },
      { id, account: { type: 'cash', instrument: 'RSD', syncIds: null, company: null }, invoice: null, sum: 20000, fee: 0 }
    ])
  })

  it.each([
    ['PmtDom with payment code 190', 'PmtDom', 'RSD', 80000, 'SMART ATM - Isplata', { s_PaymentBasis: 190, DebtorAccount: '265050000065879810' }],
    ['Cash', 'Cash', 'EUR', 1100, 'Isplata sa avista deviznog depozita f.l.', { s_PaymentBasis: 897 }]
  ])('converts SMART ATM withdrawal as %s to cash withdrawal', (_, type, currency, debit, description, details) => {
    const [transaction] = convertTransactions([makeOther({ currency, debit, description, type }, {
      ...details,
      s_Note_st: 'SMART ATM - <string[6]>, <string[24]>. Gotovinska isplata sa računa <string[18]>'
    })])
    expect(transaction).toMatchObject({ merchant: { fullTitle: description } })
    expect(transaction.movements).toEqual([
      { id, account: { id: '265050000065879810' + currency }, invoice: null, sum: -debit, fee: 0 },
      { id, account: { type: 'cash', instrument: currency, syncIds: null, company: null }, invoice: null, sum: debit, fee: 0 }
    ])
  })
})
