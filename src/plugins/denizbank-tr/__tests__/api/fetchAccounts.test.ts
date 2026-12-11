import { convertHeadersToPlainObject } from '../../../../common/network/logging'
import { DenizBankApi, denizBankApi, Session } from '../../api'

// Source: the `accounts` answer of a stored sync report of 17 Nov 2026, reduced to one account and to the fields
// the plugin reads. The report masks the values, so the account id, the IBAN, the account number and the customer
// name are replaced with public-safe values of the same length; the trailing space of the name, the currency and the
// balances are as observed.
const API_RESPONSE = {
  accounts: [
    {
      id: 'TRY-ACCOUNT-WITH-CARDS-00000000000000000000',
      iban: 'TR000000000000000000000001',
      number: '00001-1000001-001',
      currencyCode: 'TRY',
      name: 'JORDAN TAYLOR ',
      balance: 11899.71,
      availableBalance: 11899.71
    }
  ]
}

describe('fetchAccounts', () => {
  it('should return accounts with the number that links them to their cards', async () => {
    const dummySession: Session = { clientId: '123' }
    const mockFetchApi = jest.spyOn(
      denizBankApi as unknown as { fetchApi: DenizBankApi['fetchApi'] },
      'fetchApi'
    )

    mockFetchApi.mockResolvedValue({
      url: '',
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: convertHeadersToPlainObject({}),
      body: API_RESPONSE
    })

    const response = await denizBankApi.fetchAccounts(dummySession)

    expect(response).toEqual([
      {
        id: 'TRY-ACCOUNT-WITH-CARDS-00000000000000000000',
        iban: 'TR000000000000000000000001',
        number: '00001-1000001-001',
        currency: 'TRY',
        name: 'JORDAN TAYLOR ',
        balance: 11899.71,
        available: 11899.71
      }
    ])
  })
})
