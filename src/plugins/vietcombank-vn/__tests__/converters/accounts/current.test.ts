import { convertAccounts } from '../../../converters'
import { AccountType } from '../../../../../types/zenmoney'

// Complete get-list-account-via-cif (mid 8) response, anonymized; see fixtures/provenance.md.
describe('current account with a linked debit card', () => {
  it('converts the account and attaches the card to it', () => {
    const response = {
      DDAccounts: [
        {
          accountCurr: 'VND',
          accountNo: '1012345678',
          accountNumber: '1012345678',
          accountStatus: '1',
          accountType: 'D',
          availBalance: '215,408',
          availableBalance: '215408.00',
          branchCode: '10000',
          cif: '12345678',
          currency: 'VND',
          customerName: 'NGUYEN VAN AN',
          joinAccount: false,
          newAccountNo: '1012345678',
          pdtNumber: 0,
          priorityAcc: false,
          productTypeCode: '10017',
          rowNum: 0
        }
      ],
      FDAccounts: [],
      LNAccounts: [],
      cards: [
        {
          accStatus: '50',
          accountNumber: '1012345678',
          accruedInterest: '0',
          activation: '0',
          availBalance: '0',
          blockCode: '',
          brand: 'Visa',
          brandName: 'Vietcombank Visa Debit',
          cardAccount: '1012345678',
          cardBase: 'IST',
          cardHolderName: 'NGUYEN VAN AN',
          cardModel: 'VL',
          cardName: 'VISA',
          cardNo: '452404...1234',
          cardNumber: '452404...1234',
          cardSize: '1',
          cardStatus: '50',
          cardType: 'TGNQT',
          cashAvailable: '0.0',
          cashLimit: 0,
          cifCreditAvailable: 0,
          creditAvailable: 0,
          creditLimit: 0,
          ctpIsOn: '1',
          ctpStatus: '0',
          currency: 'VND',
          currentBalance: '0',
          debitViewCvv: '1',
          emailRegisterOtp: '',
          expDate: '11/2031',
          expireDate: '3111',
          expireMonth: 0,
          expireYear: 0,
          extendable: '0',
          holdBalance: '0',
          installmentHis: '0',
          interest: '0',
          isActive: '1',
          isCashback: '0',
          isDebit: true,
          issDate: '04/11/2026',
          issUrl: 'https://digibankm5.vietcombank.com.vn/get_file/ibomni/images/The_nghieng_Up_M5/VietcombankeVer-link_45_445_51.png',
          maskingCardNumber: '452404...1234',
          notice: '',
          noticeEn: '',
          outstandingBalance: 0,
          overdraftBalance: '0',
          overseaReg: 'Y',
          pdtNumber: 45,
          penaltyCharge: '0',
          priority: 7,
          processView: '0',
          productCode: '45',
          productName: 'Vietcombank eVer-link',
          productNameEn: 'Vietcombank eVer-link',
          productTypeCode: '45',
          profitAdd: '0',
          pushProvisioning: '1',
          rowNum: 0,
          rrn: 'Xx0000000000000000',
          supRel: 'P',
          token: '452404Xx00000000000000001234',
          tokenDetail: '1',
          url: 'https://digibankm5.vietcombank.com.vn/get_file/ibomni/images/The_thang_Up_M5/VietcombankeVer-link_45_445_51.png',
          usageCode: 'Y',
          usageCodeInternet: 'Y',
          xpacCode: ''
        }
      ],
      cashBackAvail: '0',
      clientIp: '203.0.113.10',
      code: '00',
      des: 'Success',
      isDisbursement: '1',
      mid: '8',
      numCardAccounts: '1',
      numDDAccounts: '1',
      numFDAccounts: '0',
      numLNAccounts: '0'
    }

    expect(convertAccounts(response)).toEqual([
      {
        account: {
          id: '1012345678',
          type: AccountType.ccard,
          title: '1012345678',
          instrument: 'VND',
          syncIds: ['1012345678', '452404******1234'],
          balance: 215408
        },
        fetchParams: { accountNo: '1012345678', accountType: 'D' }
      }
    ])
  })
})
