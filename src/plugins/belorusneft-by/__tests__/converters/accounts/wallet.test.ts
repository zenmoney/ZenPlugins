import { AccountType } from '../../../../../types/zenmoney'
import { convertAccount } from '../../../converters'

// Real wallet records with replaced identifiers; see ../../fixtures/provenance.md.
describe('wallet', () => {
  it('converts the wallet with its balance in roubles', () => {
    expect(convertAccount({
      card: {
        id: '62b7c45f-265e-41ca-9b85-70dfd40e5a36',
        type: 'Balance',
        dateCreated: '2026-10-10T21:10:11.8026134',
        issuerCode: 310,
        issuerCodeNormalized: '310',
        code: 'BALANCE_00000001',
        codeMasked: '',
        isDefault: false,
        description: 'Balance',
        dateExpiration: null,
        issuerDescription: '',
        networkDescription: '',
        tierDescription: '',
        parameters: [],
        isEditable: true
      },
      balance: { count: 0, sum: 21.01, fuels: null, servicePeriods: null }
    })).toEqual({
      id: 'belorusneft-by:62b7c45f-265e-41ca-9b85-70dfd40e5a36',
      type: AccountType.checking,
      title: 'Кошелёк АЗС + Malanka',
      instrument: 'BYN',
      balance: 21.01,
      syncIds: ['62b7c45f-265e-41ca-9b85-70dfd40e5a36']
    })
  })
})
