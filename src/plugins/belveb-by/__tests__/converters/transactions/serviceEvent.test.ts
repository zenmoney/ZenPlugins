import { convertTransactions } from '../../../converters'
import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'

// operations-history records of the same response without an account filter, 2026-12-11, anonymized; see
// ../../fixtures/provenance.md. UP Online lists card settings changes as operations without an amount or with zero.
describe('service event', () => {
  // fullName of the customer's profile, anonymized as in the records.
  const customerNames = ['ИВАНОВ ИВАН ИВАНОВИЧ']
  const eur: AccountOrCard = { id: 'BY74BELB3014100AB10040226000', type: AccountType.ccard, title: 'Текущий счет EUR', instrument: 'EUR', syncIds: ['BY74BELB3014100AB10040226000', '**** 2222'], balance: 5091.35 }

  it('skips records that move no money', () => {
    const records = [
      {
        id: 1,
        transDate: '2026-12-11T16:55:01.062+03:00',
        descriptionOperation: 'Подключение услуги Push-оповещения',
        paymentInstrument: '**** 2222',
        serviceProvider: 'Подключение услуги Push-оповещения',
        isReturn: false,
        detailsOperation1: 'ENABLE',
        idCheck: 216725513,
        isRepeated: false,
        isOneClicked: false,
        isAddToFavorites: false,
        paymentFor: 'ENABLE',
        operType: 'C',
        ibankGroupId: '2510',
        cardId: '100000020',
        state: 'A',
        sdboChannel: '1'
      },
      {
        id: 3,
        transDate: '2026-12-11T16:53:34.572+03:00',
        transAmount: 0,
        transCurr: 'BYN',
        descriptionOperation: 'Изменение текущего счета для карточки',
        paymentInstrument: '**** 3333',
        urlIcon: '/remote/operationsPicture/table3/33.svg',
        serviceProvider: 'Изменение текущего счета для карточки',
        isReturn: false,
        fieldName1: 'Карточка подключена к счету',
        detailsOperation1: 'BY22BELB3014100AB10010226000',
        idCheck: 216725382,
        isRepeated: false,
        isOneClicked: false,
        isAddToFavorites: false,
        paymentFor: 'BY22BELB3014100AB10010226000',
        operType: 'C',
        ibankGroupId: '2450',
        cardId: '100000030',
        state: 'A',
        sdboChannel: '1'
      }
    ]

    expect(convertTransactions(records, eur, customerNames)).toEqual([])
  })
})
