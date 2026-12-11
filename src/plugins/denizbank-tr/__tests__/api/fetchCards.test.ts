import { convertHeadersToPlainObject } from '../../../../common/network/logging'
import { DenizBankApi, denizBankApi, Session } from '../../api'

// Source: the `cards` answer of a stored sync report, reduced to the fields the plugin reads. The report masks the
// values, so the card numbers and the account numbers are replaced with public-safe values of the same length; the
// names are the product names of the bank and the guids are those of the fixture that was already public.
const API_RESPONSE = {
  creditCardListResponse: {
    canApply: true,
    isVisible: true,
    order: 2,
    creditCardList: []
  },
  debitCardListResponse: {
    canApply: false,
    isVisible: false,
    order: 1,
    debitCardList: [
      {
        guid: '9ULxuPT-35iAhrR9gwaXoNR0j5p60sYAEyrl73b-D2gf2tNBmtcoddj6b1r9Mi2br4vyA2r_T4VKLVoyykwJxw',
        name: 'BankaKartım Temassız Hazır',
        image: 'https://www.denizbank.com/_files/md_images/Janus/cards/55.png',
        maskedCardNumber: '5295 45** **** 9753',
        account: '00001-1000001-001',
        currency: 'TRY'
      }
    ]
  },
  debitVirtualCardListResponse: {
    canApply: false,
    isVisible: true,
    order: 0,
    debitCardList: [
      {
        guid: 'gNCHB76Zvq2FYM54nmZobRTHNmxOowy503rvMvUTbtYRWKG1ZFfZU4Sd45VAYhntb4PyN8LpoO51AWMz4vw6wg',
        name: 'BankaKartım Sanal Kart',
        image: 'https://www.denizbank.com/_files/md_images/Janus/cards/57.png',
        maskedCardNumber: '5295 45** **** 8927',
        account: '00001-1000001-001',
        currency: 'TRY'
      }
    ]
  }
}

describe('fetchCards', () => {
  it('should return cards with the account each card uses', async () => {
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

    const response = await denizBankApi.fetchCards(dummySession)

    expect(response).toEqual([
      {
        guid: '9ULxuPT-35iAhrR9gwaXoNR0j5p60sYAEyrl73b-D2gf2tNBmtcoddj6b1r9Mi2br4vyA2r_T4VKLVoyykwJxw',
        name: 'BankaKartım Temassız Hazır',
        maskedCardNumber: '5295 45** **** 9753',
        account: '00001-1000001-001',
        currency: 'TRY'
      },
      {
        guid: 'gNCHB76Zvq2FYM54nmZobRTHNmxOowy503rvMvUTbtYRWKG1ZFfZU4Sd45VAYhntb4PyN8LpoO51AWMz4vw6wg',
        name: 'BankaKartım Sanal Kart',
        maskedCardNumber: '5295 45** **** 8927',
        account: '00001-1000001-001',
        currency: 'TRY'
      }
    ])
  })
})
