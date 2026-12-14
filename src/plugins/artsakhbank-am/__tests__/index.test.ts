import { ACCOUNTS_GRID } from '../__fixtures__/accountsPage'
import { CARDS_GRID } from '../__fixtures__/cardsPage'

jest.mock('../api', () => ({ login: jest.fn() }))
const api: typeof import('../api') = jest.requireMock('../api')
const { scrape }: typeof import('../index') = jest.requireActual('../index')

describe('scrape entrypoint', () => {
  it('sets ZenMoney.locale to ru before login and passes cardsPage to account conversion', async () => {
    let localeDuringLogin: string | undefined
    jest.mocked(api.login).mockImplementationOnce(async () => {
      localeDuringLogin = ZenMoney.locale
      return {
        session: {
          fetch: jest.fn(),
          csrfToken: 'tok',
          getCookies: () => ({}),
          context: { custid: '100500', csrfToken: '3' }
        },
        accountsPage: ACCOUNTS_GRID,
        cardsPage: CARDS_GRID
      }
    })
    const globalWithZenMoney = global as { ZenMoney?: unknown }
    const previousZenMoney = globalWithZenMoney.ZenMoney
    globalWithZenMoney.ZenMoney = {
      isAccountSkipped: () => true
    }

    try {
      const result = await scrape({
        preferences: { login: 'u', password: 'p' },
        fromDate: new Date('2026-12-01T00:00:00Z'),
        toDate: new Date('2026-12-13T00:00:00Z'),
        isFirstRun: false,
        isInBackground: false
      })
      expect(localeDuringLogin).toBe('ru')
      expect(result.accounts[0].balance).toBe(519.63)
    } finally {
      globalWithZenMoney.ZenMoney = previousZenMoney
    }
  })
})
