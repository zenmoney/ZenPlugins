import { convertAccount } from '../../../converters'
import { AccountType } from '../../../../../types/zenmoney'

// Real `/payment/balance/` response with replaced identifiers; see ../../fixtures/provenance.md.
describe('wallet account', () => {
  it('converts the BYN wallet and keeps its known zero balance', () => {
    expect(convertAccount('e65dcbf4-d9fd-4ea3-aeea-860bef8a6300', {
      id: '9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f',
      userId: 'e65dcbf4-d9fd-4ea3-aeea-860bef8a6300',
      companyId: null,
      balance: 0,
      timeStamp: '2026-11-13T08:43:44.516838Z'
    })).toEqual({
      id: 'malanka-by:e65dcbf4-d9fd-4ea3-aeea-860bef8a6300',
      type: AccountType.checking,
      title: 'Кошелёк Malanka',
      instrument: 'BYN',
      balance: 0,
      syncIds: ['e65dcbf4-d9fd-4ea3-aeea-860bef8a6300']
    })
  })
})
