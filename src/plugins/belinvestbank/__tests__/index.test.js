import fetchMock from 'fetch-mock'
import { scrape } from '..'
import { makePluginDataApi } from '../../../ZPAPI.pluginData'

describe('scrape', () => {
  afterEach(() => {
    fetchMock.restore()
  })

  it('should hit the mocks and return results', async () => {
    mockZenMoney()
    mockPreLogin()
    mockSignin()
    mockAuthCallback()
    mockFetchAccounts()
    mockFetchTransactions()

    const result = await scrape(
      {
        preferences: { login: '123456789', password: 'pass' },
        fromDate: new Date(2025, 11, 27),
        toDate: new Date(2026, 0, 2)
      }
    )

    expect(result.accounts).toEqual([
      {
        id: '30848200',
        type: 'card',
        title: 'Безымянная*1111',
        instrument: 'BYN',
        balance: 1213.84,
        creditLimit: 0,
        syncID: ['1111']
      }
    ])

    expect(result.transactions).toEqual([
      {
        hold: false,
        date: new Date('2026-01-01T10:12:13+03:00'),
        movements: [
          {
            id: expect.any(String),
            invoice: null,
            account: { id: '30848200' },
            sum: 10.13,
            fee: 0
          }
        ],
        merchant: null,
        comment: null
      }
    ])
  })

  it.each([
    ['phone', undefined],
    ['debug', { platform: 'browser' }]
  ])('should reuse ibank session from expired saved session on %s', async (_mode, application) => {
    const dataApi = mockZenMoney({ sessionCookies: 'PHPSESSID=expiredsession;' }, application)
    mockExpiredSavedSession()
    mockPreLogin({ withCookie: false })
    mockSignin()
    mockAuthCallback({ withCookie: false })
    mockFetchAccounts()
    mockFetchTransactions()

    const result = await scrape(
      {
        preferences: { login: '123456789', password: 'pass' },
        fromDate: new Date(2025, 11, 27),
        toDate: new Date(2026, 0, 2)
      }
    )

    expect(result.accounts).toHaveLength(1)
    expect(dataApi.currentData.sessionCookies).toBe('PHPSESSID=rotatedibanksession;')
  })

  it('should reuse the card list and load a 15-day history in one request', async () => {
    mockZenMoney({ sessionCookies: 'PHPSESSID=savedsession;' })
    mockFetchAccounts()
    // The December 2026 app log advertises maxPeriodDays=90 for this endpoint.
    mockFetchTransactions({ dateFrom: '19.12.2025' })
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    try {
      const { accounts, transactions } = await scrape({
        preferences: { login: '123456789', password: 'pass' },
        fromDate: new Date(2025, 11, 19),
        toDate: new Date(2026, 0, 2)
      })

      expect(accounts).toHaveLength(1)
      expect(transactions).toHaveLength(1)
      const requests = debug.mock.calls.filter(([kind]) => kind === 'request').map(([, request]) => request)
      expect(requests.map(({ body }) => [body.section, body.method])).toEqual([
        ['payments', 'index'],
        ['cards', 'history']
      ])
      expect(requests[0].headers.Cookie).toMatch(/^<string\[\d+\]>$/)
      expect(requests[1].body).toMatchObject({ dateFrom: '19.12.2025', dateTo: '02.01.2026' })

      const [cards, history] = debug.mock.calls.filter(([kind]) => kind === 'response').map(([, response]) => response.body.values)
      expect(cards.cards[0]).toMatchObject({ id: '30848200', cardSuffix: '1111', currency: 'BYN' })
      expect(cards.cards[0]).not.toHaveProperty('cardHolder')
      expect(cards).not.toHaveProperty('infMsg')
      expect(cards).not.toHaveProperty('paymentsTree')
      expect(history.history).toHaveLength(1)
      expect(history).not.toHaveProperty('currentCard')
    } finally {
      debug.mockRestore()
    }
  })
})

function mockExpiredSavedSession () {
  fetchMock.once({
    method: 'POST',
    matcher: (url, { body, headers }) => url === 'https://ibank.belinvestbank.by/app_api' &&
      body.includes('section=payments') &&
      body.includes('method=index') &&
      headers.Cookie === 'PHPSESSID=expiredsession;',
    response: {
      status: 200,
      headers: { 'set-cookie': 'PHPSESSID=rotatedibanksession;' },
      body: {
        status: 'SE',
        message: 'Время сессии закончилось, пожалуйста, перезайдите в приложение'
      }
    }
  })
}

function mockPreLogin ({ withCookie = true } = {}) {
  fetchMock.once({
    method: 'POST',
    matcher: (url, { body }) => url === 'https://ibank.belinvestbank.by/app_api' &&
      body.includes('section=info') && body.includes('method=isApprovedVersionApp'),
    response: {
      status: 200,
      headers: withCookie ? { 'set-cookie': 'PHPSESSID=ibanksession;' } : {},
      body: {
        status: 'OK',
        values: { isApprovedVersionApp: true }
      }
    }
  })
}

function mockSignin () {
  fetchMock.once({
    method: 'POST',
    matcher: (url, { body }) => url === 'https://login.belinvestbank.by/app_api' &&
      body.includes('section=account') && body.includes('method=signin'),
    response: {
      status: 200,
      headers: { 'set-cookie': 'PHPSESSID=loginsession; auth_token=testtoken; session_type=mobile;' },
      body: {
        status: 'OK',
        values: {
          authCode: 'testauthcode123',
          loginCompleted: true
        }
      }
    }
  })
}

function mockAuthCallback ({ withCookie = true } = {}) {
  fetchMock.once({
    method: 'POST',
    matcher: (url, { body }) => url === 'https://ibank.belinvestbank.by/app_api' &&
      body.includes('section=account') && body.includes('method=authCallback') && body.includes('auth_code=testauthcode123'),
    response: {
      status: 200,
      headers: withCookie ? { 'set-cookie': 'PHPSESSID=ibanksession;' } : {},
      body: {
        status: 'OK',
        values: {
          chooseHistoryPeriod: null,
          coursesType: 'cards',
          enableCorp: '1',
          enableSimple: '1',
          showMenuBlock: true,
          siteArea: 'physicist',
          _appName: 'simple'
        }
      }
    }
  })
}

function mockFetchAccounts () {
  fetchMock.once({
    method: 'POST',
    matcher: (url, { body }) => url === 'https://ibank.belinvestbank.by/app_api' &&
      body.includes('section=payments') && body.includes('method=index'),
    response: {
      status: 200,
      body: {
        status: 'OK',
        values: {
          cards: [
            {
              balance: '1 213.84',
              blocking: '',
              blockingCode: '',
              blockingText: '',
              cardClass: 'type-logo_belcaed-maestro',
              cardClassColor: '_type_blue',
              cardHolder: 'VASILIY PYPKIN',
              cardImage: '/core/assets/redesign3/images/cardsLogo/belcard_mini2.svg',
              cardName: '',
              cardsKey: 30848200,
              commonId: 'ownBankCards_30848200',
              corporative: 0,
              currency: 'BYN',
              expdate: 1711832400,
              finalName: 'Безымянная',
              fixedBalance: 99.9,
              id: '30848200',
              international: 0,
              internet: 1,
              isBelcard: 0,
              isCredit: 0,
              isCurrent: true,
              isDBO: 0,
              isGroupPackage: '0',
              isProlongable: 0,
              isReplaceable: 1,
              isSendPinAllowed: 1,
              isVirtual: '0',
              num: '**** 1111',
              packageName: '',
              availableAmt: '1 213.84',
              overdraftAmt: '0',
              freeAmt: '1 213.84',
              pimpText: '',
              status3D: 0,
              statusLimits: 0,
              statusPimp: 0,
              subTitle: '',
              type: 'БЕЛКАРТ-Maestro',
              widgetContent: []
            }
          ],
          chooseHistoryPeriod: null,
          coursesType: 'cards',
          currencyCourses: [],
          currentCard: {
            balance: ' 99,90 BYN',
            cardImage: '/core/assets/redesign3/images/cardsLogo/belcard_mini2.svg',
            cardName: '',
            cardNum: '**** 1111',
            clearBalance: 99.9,
            currency: 'BYN',
            type: 'БЕЛКАРТ-Maestro'
          },
          currentCourses: [],
          enableCorp: '1',
          enableSimple: '1',
          eripArr: [],
          infMsg: {},
          paymentsTree: [],
          showMenuBlock: true,
          siteArea: 'physicist',
          type: 'PAYMENT',
          _appName: 'simple'
        }
      }
    }
  })
}

function mockFetchTransactions ({ dateFrom = '27.12.2025' } = {}) {
  fetchMock.once({
    method: 'POST',
    matcher: (url, { body }) => url === 'https://ibank.belinvestbank.by/app_api' &&
      body.includes('section=cards') && body.includes('method=history'),
    response: {
      status: 200,
      body: {
        status: 'OK',
        values: {
          cardId: '30848200',
          cardNum: '**** **** **** 1111',
          cards: [
            {
              balance: '1 213.84',
              blocking: '',
              blockingCode: '',
              blockingText: '',
              cardClass: 'type-logo_belcaed-maestro',
              cardClassColor: '_type_blue',
              cardHolder: 'VASILIY PYPKIN',
              cardImage: '/core/assets/redesign3/images/cardsLogo/belcard_mini2.svg',
              cardName: '',
              cardsKey: 30848200,
              commonId: 'ownBankCards_30848200',
              corporative: 0,
              currency: 'BYN',
              expdate: 1711832400,
              finalName: 'Безымянная',
              fixedBalance: 99.9,
              id: '30848200',
              international: 0,
              internet: 1,
              isBelcard: 0,
              isCredit: 0,
              isCurrent: true,
              isDBO: 0,
              isGroupPackage: '0',
              isProlongable: 0,
              isReplaceable: 1,
              isSendPinAllowed: 1,
              isVirtual: '0',
              num: '**** 1111',
              packageName: '',
              availableAmt: '1 213.84',
              overdraftAmt: '0',
              freeAmt: '1 213.84',
              pimpText: '',
              status3D: 0,
              statusLimits: 0,
              statusPimp: 0,
              subTitle: '',
              type: 'БЕЛКАРТ-Maestro',
              widgetContent: []
            }
          ],
          chooseHistoryPeriod: null,
          history: [
            {
              cardNum: '**** **** **** 1111',
              date: '2026-01-01 10:12:13',
              type: 'ПОПОЛНЕНИЕ',
              accountAmt: '10,13',
              status: 'ПРОВЕДЕНО'
            }
          ],
          coursesType: 'cards',
          currentCard: {
            balance: ' 99,90 BYN',
            cardImage: '/core/assets/redesign3/images/cardsLogo/belcard_mini2.svg',
            cardName: '',
            cardNum: '**** 1111',
            clearBalance: 99.9,
            currency: 'BYN',
            type: 'БЕЛКАРТ-Maestro'
          },
          dateFrom,
          dateTo: '02.01.2026',
          emailSubscribed: false,
          enableCorp: '1',
          enableSimple: '1',
          maxPeriodDays: 90,
          showMenuBlock: true,
          siteArea: 'physicist',
          summaryData: {
            availableSum: ' 0,00',
            currencyCode: 'BYN',
            debtSum: '0',
            freeSum: ' 0,00',
            lockedSum: ' 0,00',
            minimumBalance: '0,00',
            overdraftSum: '0'
          },
          timeInterval: null,
          _appName: 'simple'
        }
      }
    }
  })
}

function mockZenMoney (initialData = {}, application = undefined) {
  const dataApi = makePluginDataApi(initialData)
  global.ZenMoney = {
    ...dataApi.methods,
    getPreferences: () => ({ login: '123456789', password: 'pass' }),
    ...(application ? { application } : {})
  }
  ZenMoney.readLine = async () => '1234'
  return dataApi
}
