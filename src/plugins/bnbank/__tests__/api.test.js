import fetchMock from 'fetch-mock'
import MockDate from 'mockdate'
import { fetchAccounts, fetchLoyaltyHistoryPage, fetchTransactions, generateDeviceID, login } from '../api'
import { loadLoyalty } from '../loyalty'
import { readCategoryScope } from '../loyalty-scope'
import { makePluginDataApi } from '../../../ZPAPI.pluginData'
import { InvalidOtpCodeError, InvalidPreferencesError, TemporaryError } from '../../../errors'
import { assertCashbackPayload } from '../../../common/cashback/validate'
import iskraProducts from './converters/iskra-products-164442.json'
import iskraCategories from './converters/iskra-loyalty-categories-2026-12-07.json'

const BASE_URL = 'https://bnb-mobile.bnb.by/'

describe('Iskra API', () => {
  afterEach(() => fetchMock.restore())

  it('generates the UUID format used by the Iskra app', () => {
    expect(generateDeviceID()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })

  it('[model] reports an unexpected loyalty history HTTP failure in Russian', async () => {
    // A transport failure is reportable and must not be interpreted as empty history.
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...makePluginDataApi({}).methods
    }
    const url = `${BASE_URL}user-loyalty/v1/balance-history`
    fetchMock.once(url, { status: 500, body: {} }, { method: 'POST' })

    const failure = await fetchLoyaltyHistoryPage('token', 20).catch(error => error)

    expect(failure.constructor).toBe(Error)
    expect(failure.message).toBe('Не удалось загрузить данные программы «Взаимно». HTTP 500')
    expect(JSON.parse(fetchMock.lastCall(url)[1].body)).toEqual({ filter: {}, pagination: { limit: 20, offset: 20 } })
  })

  it('exports only selected December rules and keeps the bonus balance with history disabled', async () => {
    const accountId = '00000000-0000-4000-8000-000000000001'
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...makePluginDataApi({}).methods
    }
    fetchMock.once(`${BASE_URL}user-loyalty/v2/accounts/user`, {
      status: 200,
      // Browser harness, 2026-12-07. Retain the account fields used to resolve eligibility, period and balance.
      body: {
        id: accountId,
        status: 'ACTIVE',
        balance: { integerPart: 0, fractionalPart: 0, sign: 'PLUS', amount: 0 },
        monthCategories: [{ month: 12, programId: 3, isSelectedBasic: true, isSelectedAdditional: true }]
      }
    })
    const categoriesUrl = `${BASE_URL}user-loyalty/v1/categories?bonusAccountId=${accountId}&programId=3`
    // Browser harness, 2026-12-07, complete response from GET /user-loyalty/v1/categories.
    fetchMock.once(categoriesUrl, { status: 200, body: iskraCategories })
    MockDate.set('2026-12-07T12:00:00+03:00')
    try {
      const cards = iskraProducts[0].records[0].cards
      const result = await loadLoyalty('token', cards, ['612'], false, new Date('2026-12-01T00:00:00+03:00'))
      assertCashbackPayload(result.cashbacks)
      expect(result).toEqual({
        account: {
          id: `bnb:loyalty:${accountId}`,
          type: 'checking',
          title: 'Кешбэк «Взаимно»',
          instrument: 'BYN',
          syncIds: [`bnb:loyalty:${accountId}`],
          balance: 0
        },
        transactions: [],
        cashbacks: {
          schemaVersion: 1,
          cashbacks: [{
            externalId: '2026-12-01:3:20',
            content: {
              type: 'structured',
              title: 'Все покупки*',
              description: 'Кешбэки начисляются за оплаты, которые не относятся к другим выбранным категориям. Не учитываются операции с MCC-кодами 4814, 4829, 4900, 6012, 6028, 6050, 6051, 6211, 6531–6540, 7311, 7399, 7995, 8999, 9211, 9222, 9311, 9399, 9402.'
            },
            reward: { type: 'percent', value: '1', unit: 'PERCENT' },
            period: { type: 'month', from: '2026-12-01', to: '2026-12-31' },
            status: 'selected',
            bindings: [{ type: 'account', externalId: '612' }],
            scope: {
              type: 'all_purchases',
              exclude: [
                { type: 'mcc', mcc: [4814, 4829, 4900, 6012, 6028, 6050, 6051, 6211, 6531, 6532, 6533, 6534, 6535, 6536, 6537, 6538, 6539, 6540, 7311, 7399, 7995, 8999, 9211, 9222, 9311, 9399, 9402] },
                { type: 'text', text: 'ЕРИП' }
              ]
            }
          }, {
            externalId: '2026-12-01:3:12',
            content: {
              type: 'structured',
              title: 'ЕРИП',
              description: 'Кешбэки начисляются за платежи в ЕРИП: «Мобильная связь» — до 5 кешбэков в месяц; «Образование и развитие» и «Коммунальные платежи» — совокупно до 10 кешбэков в месяц.'
            },
            reward: { type: 'percent', value: '2', unit: 'PERCENT' },
            period: { type: 'month', from: '2026-12-01', to: '2026-12-31' },
            status: 'selected',
            bindings: [{ type: 'account', externalId: '612' }],
            scope: { type: 'category', category: { externalId: '12', title: 'ЕРИП' } }
          }]
        }
      })
      expect(fetchMock.calls(categoriesUrl)).toHaveLength(1)
      expect(fetchMock.calls(`${BASE_URL}user-loyalty/v1/balance-history`)).toHaveLength(0)
    } finally {
      MockDate.reset()
    }
  })

  it('parses the leading zero in an Iskra category MCC', () => {
    const category = iskraCategories.conditions.find(condition => condition.id === '23')
    expect(readCategoryScope(category.id, category.name, category.description)).toEqual({ type: 'mcc', mcc: [742, 5995] })
  })

  it('reuses a refresh token without requesting an SMS code', async () => {
    const pluginData = makePluginDataApi({
      auth: { accessToken: 'old-access-token', refreshToken: 'old-refresh-token', deviceTrustStatus: 'TRUSTED' }
    })
    global.ZenMoney = {
      device: {
        manufacturer: 'Zenmoney Manufacturer',
        brand: 'zenmoney-brand',
        model: 'Sync',
        os: { name: 'android', version: '15' }
      },
      readLine: jest.fn(),
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}user/v1/oauth/refresh`, {
      status: 200,
      body: {
        accessToken: 'new-access-token',
        refreshToken: 'new-refresh-token',
        deviceTrustStatus: 'NOT_TRUSTED_WITH_OTHER_TRUSTED'
      }
    }, { method: 'POST' })
    await expect(login({})).resolves.toBe('new-access-token')
    expect(global.ZenMoney.readLine).not.toHaveBeenCalled()
    expect(pluginData.currentData.auth).toEqual({
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
      deviceTrustStatus: 'TRUSTED'
    })
    expect(pluginData.currentData.device).toMatchObject({
      uuid: expect.stringMatching(/^[0-9a-f-]{36}$/),
      fingerprint: {
        location: { latitude: '53.900000', longitude: '27.566700' },
        deviceModel: 'samsung SM-S948B',
        deviceName: 'SM-S948B',
        locale: 'ru-RU',
        timeZone: '180',
        osName: 'Android',
        osVersion: '16',
        deviceDisplayData: { width: '1440', height: '3120', scale: '3.5' },
        buildBootLoader: 'S948BXXS4AZG5',
        buildDisplay: 'S948BXXS4AZG5',
        buildFingerprint: 'samsung/m3qxxx/m3q:16/BP4A.251205.006/S948BXXS4AZG5:user/release-keys',
        buildId: 'BP4A.251205.006',
        buildRadio: 'S948BXXS4AZG5',
        buildManufacturer: 'samsung',
        systemFeatures: expect.arrayContaining([
          'android.hardware.fingerprint',
          'android.hardware.location.gps',
          'android.hardware.nfc',
          'android.software.secure_lock_screen'
        ])
      }
    })
    const [, refreshRequest] = fetchMock.lastCall(`${BASE_URL}user/v1/oauth/refresh`)
    expect(refreshRequest.headers).toMatchObject({
      'user-agent': 'Android/GOOGLE/16/samsung/SM-S948B/1.12.0',
      'accept-language': 'RU'
    })
    expect(pluginData.saveDataRequested).toBe(true)
  })

  it('preserves saved authentication when token refresh fails temporarily', async () => {
    const savedAuth = {
      accessToken: 'old-access-token',
      refreshToken: 'old-refresh-token',
      deviceTrustStatus: 'TRUSTED'
    }
    const pluginData = makePluginDataApi({ auth: savedAuth })
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      readLine: jest.fn(),
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}user/v1/oauth/refresh`, {
      status: 503,
      body: { message: 'Service unavailable' }
    }, { method: 'POST' })

    await expect(login({})).rejects.toBeInstanceOf(TemporaryError)
    expect(global.ZenMoney.readLine).not.toHaveBeenCalled()
    expect(fetchMock.calls(`${BASE_URL}user/v1/auth/otp`)).toHaveLength(0)
    expect(pluginData.currentData.auth).toEqual(savedAuth)
  })

  it('preserves saved authentication when token refresh response is incomplete', async () => {
    const savedAuth = {
      accessToken: 'old-access-token',
      refreshToken: 'old-refresh-token',
      deviceTrustStatus: 'TRUSTED'
    }
    const pluginData = makePluginDataApi({ auth: savedAuth })
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      readLine: jest.fn(),
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}user/v1/oauth/refresh`, {
      status: 200,
      body: { accessToken: 'new-access-token' }
    }, { method: 'POST' })

    await expect(login({})).rejects.toBeInstanceOf(TemporaryError)
    expect(global.ZenMoney.readLine).not.toHaveBeenCalled()
    expect(fetchMock.calls(`${BASE_URL}user/v1/auth/otp`)).toHaveLength(0)
    expect(pluginData.currentData.auth).toEqual(savedAuth)
  })

  it('requests login SMS only when the refresh token has explicitly expired', async () => {
    const pluginData = makePluginDataApi({
      auth: { accessToken: 'old-access-token', refreshToken: 'old-refresh-token', deviceTrustStatus: 'TRUSTED' }
    })
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      readLine: jest.fn().mockResolvedValueOnce(null),
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}user/v1/oauth/refresh`, {
      status: 498,
      body: { code: 'REFRESH_TOKEN_EXPIRED' }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}user/v1/auth/otp`, {
      status: 200,
      body: { secret: 'login-secret', validationType: 'OTP', expiredTime: 60 }
    }, { method: 'POST' })

    await expect(login({
      phone: '+375000000000',
      identificationNumber: 'TEST123',
      isResident: true
    })).rejects.toBeInstanceOf(InvalidOtpCodeError)
    expect(global.ZenMoney.readLine).toHaveBeenCalledTimes(1)
    expect(fetchMock.calls(`${BASE_URL}user/v1/auth/otp`)).toHaveLength(1)
    expect(pluginData.currentData.auth).toBeNull()
  })

  it('completes the captured phone verification without requesting fingerprint enrollment', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'OnePlus', brand: 'OnePlus', model: 'NE2211', os: { version: '11' } },
      readLine: jest.fn()
        .mockResolvedValueOnce('111111')
        .mockResolvedValueOnce('222222'),
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}user/v1/auth/otp`, {
      status: 200,
      body: { secret: 'login-secret', validationType: 'OTP', expiredTime: 60 }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}user/v1/auth/otp/validation`, {
      status: 200,
      body: { secret: 'validated-login-secret' }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}user/v1/auth`, {
      status: 200,
      body: {
        actionType: 'SUCCESS_AUTHENTICATION',
        authData: {
          accessToken: 'access-token',
          refreshToken: 'refresh-token',
          deviceTrustStatus: 'NOT_TRUSTED_WITH_OTHER_TRUSTED'
        }
      }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}user/v1/devices/verification`, {
      status: 200,
      body: {
        steps: [{ type: 'PHONE', status: 'ENABLED' }],
        policy: 'ALL_SUCCESS',
        status: 'IN_PROGRESS'
      }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}user/v1/devices/verification/phone/otp`, {
      status: 200,
      body: {
        secret: 'device-secret',
        validationType: 'OTP',
        expiredTime: 60,
        creationStatus: 'NEW',
        recipient: '+375*********',
        recipientType: 'PHONE'
      }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}user/v1/devices/verification/phone`, {
      status: 200,
      body: {
        steps: [{ type: 'PHONE', status: 'SUCCESS' }],
        policy: 'ALL_SUCCESS',
        status: 'SUCCESS'
      }
    }, { method: 'POST' })
    await expect(login({
      phone: '+375000000000',
      identificationNumber: 'TEST123',
      isResident: true
    })).resolves.toBe('access-token')

    expect(global.ZenMoney.readLine).toHaveBeenCalledTimes(2)
    expect(pluginData.currentData.auth).toEqual({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      deviceTrustStatus: 'TRUSTED'
    })
    expect(fetchMock.calls().matched.map(([url]) => url)).toEqual([
      `${BASE_URL}user/v1/auth/otp`,
      `${BASE_URL}user/v1/auth/otp/validation`,
      `${BASE_URL}user/v1/auth`,
      `${BASE_URL}user/v1/devices/verification`,
      `${BASE_URL}user/v1/devices/verification/phone/otp`,
      `${BASE_URL}user/v1/devices/verification/phone`
    ])
    const [, deviceOtpRequest] = fetchMock.lastCall(`${BASE_URL}user/v1/devices/verification/phone`)
    expect(JSON.parse(deviceOtpRequest.body)).toEqual({ secret: 'device-secret', otp: '222222' })
  })

  it('does not request fingerprint enrollment after a trusted refresh', async () => {
    const pluginData = makePluginDataApi({
      auth: { accessToken: 'old-access-token', refreshToken: 'old-refresh-token', deviceTrustStatus: 'TRUSTED' }
    })
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', brand: 'zenmoney', model: 'Sync', os: { version: '15' } },
      readLine: jest.fn(),
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}user/v1/oauth/refresh`, {
      status: 200,
      body: { accessToken: 'new-access-token', refreshToken: 'new-refresh-token' }
    }, { method: 'POST' })
    await expect(login({})).resolves.toBe('new-access-token')

    expect(global.ZenMoney.readLine).not.toHaveBeenCalled()
    expect(fetchMock.calls().matched.map(([url]) => url)).toEqual([
      `${BASE_URL}user/v1/oauth/refresh`
    ])
  })

  it('rejects an unsupported trusted-device verification step', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      readLine: jest.fn().mockResolvedValueOnce('111111'),
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}user/v1/auth/otp`, {
      status: 200,
      body: { secret: 'login-secret', expiredTime: 60 }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}user/v1/auth/otp/validation`, {
      status: 200,
      body: { secret: 'validated-login-secret' }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}user/v1/auth`, {
      status: 200,
      body: {
        actionType: 'SUCCESS_AUTHENTICATION',
        authData: {
          accessToken: 'access-token',
          refreshToken: 'refresh-token',
          deviceTrustStatus: 'NOT_TRUSTED_WITH_OTHER_TRUSTED'
        }
      }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}user/v1/devices/verification`, {
      status: 200,
      body: {
        steps: [{ type: 'EMAIL', status: 'ENABLED' }],
        policy: 'ALL_SUCCESS',
        status: 'IN_PROGRESS'
      }
    }, { method: 'POST' })

    await expect(login({
      phone: '+375000000000',
      identificationNumber: 'TEST123',
      isResident: true
    })).rejects.toMatchObject({
      message: expect.stringContaining('EMAIL')
    })
    expect(global.ZenMoney.readLine).toHaveBeenCalledTimes(1)
  })

  it('classifies an incorrect trusted-device SMS code as an invalid OTP', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      readLine: jest.fn()
        .mockResolvedValueOnce('111111')
        .mockResolvedValueOnce('222222'),
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}user/v1/auth/otp`, {
      status: 200,
      body: { secret: 'login-secret', expiredTime: 60 }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}user/v1/auth/otp/validation`, {
      status: 200,
      body: { secret: 'validated-login-secret' }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}user/v1/auth`, {
      status: 200,
      body: {
        actionType: 'SUCCESS_AUTHENTICATION',
        authData: {
          accessToken: 'access-token',
          refreshToken: 'refresh-token',
          deviceTrustStatus: 'NOT_TRUSTED_WITH_OTHER_TRUSTED'
        }
      }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}user/v1/devices/verification`, {
      status: 200,
      body: {
        steps: [{ type: 'PHONE', status: 'ENABLED' }],
        policy: 'ALL_SUCCESS',
        status: 'IN_PROGRESS'
      }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}user/v1/devices/verification/phone/otp`, {
      status: 200,
      body: { secret: 'device-secret', validationType: 'OTP', expiredTime: 60 }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}user/v1/devices/verification/phone`, {
      status: 400,
      body: { code: 'INCORRECT_OTP', userMessage: 'Некорректный код' }
    }, { method: 'POST' })

    await expect(login({
      phone: '+375000000000',
      identificationNumber: 'TEST123',
      isResident: true
    })).rejects.toBeInstanceOf(InvalidOtpCodeError)
  })

  it('migrates a legacy synthetic fingerprint without replacing device identifiers', async () => {
    const pluginData = makePluginDataApi({
      auth: { accessToken: 'old-access-token', refreshToken: 'old-refresh-token', deviceTrustStatus: 'TRUSTED' },
      device: {
        uuid: 'existing-uuid',
        fingerprint: {
          location: null,
          deviceId: 'existing-device-id',
          adsUUID: 'existing-ads-uuid'
        }
      }
    })
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', brand: 'zenmoney', model: 'Sync', os: { version: '9' } },
      readLine: jest.fn(),
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}user/v1/oauth/refresh`, {
      status: 200,
      body: { accessToken: 'new-access-token', refreshToken: 'new-refresh-token' }
    }, { method: 'POST' })
    await expect(login({})).resolves.toBe('new-access-token')

    expect(pluginData.currentData.device).toEqual({
      uuid: 'existing-uuid',
      fingerprint: expect.objectContaining({
        location: { latitude: '53.900000', longitude: '27.566700' },
        deviceModel: 'samsung SM-S948B',
        deviceName: 'SM-S948B',
        deviceId: 'existing-device-id',
        adsUUID: 'existing-ads-uuid',
        osVersion: '16',
        buildDisplay: 'S948BXXS4AZG5',
        buildFingerprint: 'samsung/m3qxxx/m3q:16/BP4A.251205.006/S948BXXS4AZG5:user/release-keys'
      })
    })
    expect(global.ZenMoney.readLine).not.toHaveBeenCalled()
  })

  it('paginates operations using the APK request contract', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    const firstPage = Array.from({ length: 20 }, (_, index) => ({ id: `operation-${index}` }))
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: firstPage, totalCount: 21 }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: [{ id: 'operation-20' }], totalCount: 21 }
    }, { method: 'POST' })

    const result = await fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z'),
      new Date('2026-07-29T00:00:00Z')
    )

    expect(result).toHaveLength(21)
    const requestBodies = fetchMock.calls(`${BASE_URL}product-transaction/v1/operations`)
      .map(([, options]) => JSON.parse(options.body))
    expect(requestBodies).toEqual([{
      filter: {
        date: {
          till: '2026-07-29T00:00:00.000Z',
          from: '2026-07-01T00:00:00.000Z'
        },
        productTypes: [{ id: 'card-1', type: 'CARD' }]
      },
      pagination: { limit: 20, offset: 0 }
    }, {
      filter: {
        date: {
          till: '2026-07-29T00:00:00.000Z',
          from: '2026-07-01T00:00:00.000Z'
        },
        productTypes: [{ id: 'card-1', type: 'CARD' }]
      },
      pagination: { limit: 20, offset: 20 }
    }])
  })

  it('deduplicates repeated RRN versions without treating the result as page movement', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    const operations = Array.from({ length: 87 }, (_, index) => ({
      id: `operation-${index}`,
      idType: 'rrn',
      productId: 'card-1',
      productType: 'CARD',
      paymentDate: `2026-08-${String((index % 27) + 1).padStart(2, '0')}T12:00:00Z`,
      operationDetail: { statusCode: 'EXECUTED' }
    }))
    operations[79] = {
      ...operations[79],
      id: 'shared-rrn',
      paymentDate: '2026-08-27T16:18:22Z',
      transactionSum: { amount: '-37.18', currency: 'BYN', sign: 'MINUS' },
      operationDetail: { statusCode: 'IN_PROGRESS' }
    }
    const executedVersion = {
      ...operations[79],
      paymentDate: '2026-08-27T16:18:22Z',
      transactionSum: { amount: '-37.18', currency: 'BYN', sign: 'MINUS' },
      operationDetail: {
        statusCode: 'EXECUTED',
        operationDate: '2026-08-31T13:23:05Z',
        authorizationCode: '861817'
      }
    }
    const pages = [
      operations.slice(0, 20),
      operations.slice(20, 40),
      operations.slice(40, 60),
      operations.slice(60, 80),
      [executedVersion, ...operations.slice(80)]
    ]
    for (const page of pages) {
      fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
        status: 200,
        body: { operations: page, totalCount: 88 }
      }, { method: 'POST' })
    }

    const result = await fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z'),
      new Date('2026-09-01T00:00:00Z')
    )

    expect(result).toHaveLength(87)
    expect(result.filter(operation => operation.id === 'shared-rrn')).toEqual([executedVersion])
    const requestOffsets = fetchMock.calls(`${BASE_URL}product-transaction/v1/operations`)
      .map(([, options]) => JSON.parse(options.body).pagination.offset)
    expect(requestOffsets).toEqual([0, 20, 40, 60, 80])
  })

  it('deduplicates an exact repeated row within one page while advancing the raw offset', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    const operation = { id: 'operation-0' }
    const firstPage = [operation, operation, ...Array.from({ length: 18 }, (_, index) => ({ id: `operation-${index + 1}` }))]
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: firstPage, totalCount: 21 }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: [{ id: 'operation-19' }], totalCount: 21 }
    }, { method: 'POST' })

    const result = await fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z'),
      new Date('2026-07-29T00:00:00Z')
    )

    expect(result.map(item => item.id)).toEqual(
      Array.from({ length: 20 }, (_, index) => `operation-${index}`)
    )
    const requestOffsets = fetchMock.calls(`${BASE_URL}product-transaction/v1/operations`)
      .map(([, options]) => JSON.parse(options.body).pagination.offset)
    expect(requestOffsets).toEqual([0, 20])
  })

  it('keeps reused RRN values separate when the card occurrence differs', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    const operations = [
      {
        id: 'shared-rrn',
        idType: 'rrn',
        productId: 'card-1',
        productType: 'CARD',
        paymentDate: '2026-08-27T16:18:22Z',
        transactionSum: { amount: '-37.18', currency: 'BYN', sign: 'MINUS' },
        operationDetail: { statusCode: 'EXECUTED' }
      },
      {
        id: 'shared-rrn',
        idType: 'rrn',
        productId: 'card-1',
        productType: 'CARD',
        paymentDate: '2026-08-28T16:18:22Z',
        transactionSum: { amount: '-12.00', currency: 'BYN', sign: 'MINUS' },
        operationDetail: { statusCode: 'EXECUTED' }
      }
    ]
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations, totalCount: 2 }
    }, { method: 'POST' })

    await expect(fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z'),
      new Date('2026-09-01T00:00:00Z')
    )).resolves.toEqual(operations)
  })

  it('logs and skips conflicting terminal versions of the same card occurrence', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    const makeVersion = statusCode => ({
      id: 'shared-rrn',
      idType: 'rrn',
      productId: 'card-1',
      productType: 'CARD',
      paymentDate: '2026-08-27T16:18:22Z',
      transactionSum: { amount: '-37.18', currency: 'BYN', sign: 'MINUS' },
      operationDetail: { statusCode }
    })
    const validOperation = { id: 'valid-operation', productId: 'card-1', productType: 'CARD' }
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: [makeVersion('EXECUTED'), makeVersion('CANCELLED'), validOperation], totalCount: 3 }
    }, { method: 'POST' })

    await expect(fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z'),
      new Date('2026-09-01T00:00:00Z')
    )).resolves.toEqual([validOperation])
    expect(fetchMock.calls(`${BASE_URL}product-transaction/v1/operations`)).toHaveLength(1)
  })

  it('logs and skips repeated card identifiers that lack fields required to identify an occurrence', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    const makeVersion = statusCode => ({
      id: 'shared-rrn',
      idType: 'rrn',
      productId: 'card-1',
      productType: 'CARD',
      paymentDate: '2026-08-27T16:18:22Z',
      operationDetail: { statusCode }
    })
    const validOperation = { id: 'valid-operation', productId: 'card-1', productType: 'CARD' }
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: [makeVersion('IN_PROGRESS'), makeVersion('EXECUTED'), validOperation], totalCount: 3 }
    }, { method: 'POST' })

    await expect(fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z'),
      new Date('2026-09-01T00:00:00Z')
    )).resolves.toEqual([validOperation])
  })

  it('returns de-duplicated best-effort operations when pages overlap', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    const firstPage = Array.from({ length: 20 }, (_, index) => ({ id: `operation-${index}` }))
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: firstPage, totalCount: 22 }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: [{ id: 'operation-19' }], totalCount: 22 }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: [{ id: 'operation-20' }], totalCount: 22 }
    }, { method: 'POST' })
    const result = await fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z'),
      new Date('2026-07-29T00:00:00Z')
    )

    expect(result.map(operation => operation.id)).toEqual(
      Array.from({ length: 21 }, (_, index) => `operation-${index}`)
    )
    const requestOffsets = fetchMock.calls(`${BASE_URL}product-transaction/v1/operations`)
      .map(([, options]) => JSON.parse(options.body).pagination.offset)
    expect(requestOffsets).toEqual([0, 20, 21])
  })

  it('de-duplicates overlapping ACCOUNT operations when only the volatile UUID suffix changes', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    const stablePrefix = '123456789'
    const firstPage = [
      ...Array.from({ length: 19 }, (_, index) => ({ id: `operation-${index}` })),
      {
        id: `${stablePrefix}_11111111-1111-4111-8111-111111111111`,
        idType: 'actionId',
        productId: 'account-1',
        productType: 'ACCOUNT'
      }
    ]
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: firstPage, totalCount: 21 }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: {
        operations: [{
          id: `${stablePrefix}_22222222-2222-4222-8222-222222222222`,
          idType: 'actionId',
          productId: 'account-1',
          productType: 'ACCOUNT'
        }],
        totalCount: 21
      }
    }, { method: 'POST' })
    const result = await fetchTransactions(
      'access-token',
      [{ id: 'account-1', type: 'checking' }],
      new Date('2026-07-01T00:00:00Z'),
      new Date('2026-07-29T00:00:00Z')
    )

    expect(result).toHaveLength(20)
    expect(result[result.length - 1].id).toBe(`${stablePrefix}_11111111-1111-4111-8111-111111111111`)
    const requestOffsets = fetchMock.calls(`${BASE_URL}product-transaction/v1/operations`)
      .map(([, options]) => JSON.parse(options.body).pagination.offset)
    expect(requestOffsets).toEqual([0, 20])
  })

  it('continues pagination when totalCount changes between pages', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    const firstPage = Array.from({ length: 20 }, (_, index) => ({ id: `operation-${index}` }))
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: firstPage, totalCount: 21 }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: [{ id: 'operation-20' }], totalCount: 22 }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: [{ id: 'operation-21' }], totalCount: 22 }
    }, { method: 'POST' })

    await expect(fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z'),
      new Date('2026-07-29T00:00:00Z')
    )).resolves.toHaveLength(22)
    const requestOffsets = fetchMock.calls(`${BASE_URL}product-transaction/v1/operations`)
      .map(([, options]) => JSON.parse(options.body).pagination.offset)
    expect(requestOffsets).toEqual([0, 20, 21])
  })

  it('returns collected operations when totalCount decreases below the raw row count', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    const firstPage = Array.from({ length: 20 }, (_, index) => ({ id: `operation-${index}` }))
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: firstPage, totalCount: 21 }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: [{ id: 'operation-20' }], totalCount: 20 }
    }, { method: 'POST' })

    await expect(fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z'),
      new Date('2026-07-29T00:00:00Z')
    )).resolves.toHaveLength(21)
    const requestOffsets = fetchMock.calls(`${BASE_URL}product-transaction/v1/operations`)
      .map(([, options]) => JSON.parse(options.body).pagination.offset)
    expect(requestOffsets).toEqual([0, 20])
  })

  it('converges on a later stable synchronization after a best-effort overlapping pass', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    const firstPage = Array.from({ length: 20 }, (_, index) => ({ id: `operation-${index}` }))
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: firstPage, totalCount: 21 }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: [{ id: 'operation-19' }], totalCount: 21 }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: firstPage, totalCount: 21 }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: [{ id: 'operation-20' }], totalCount: 21 }
    }, { method: 'POST' })

    const firstResult = await fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z'),
      new Date('2026-07-29T00:00:00Z')
    )
    const secondResult = await fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z'),
      new Date('2026-07-29T00:00:00Z')
    )

    expect(firstResult).toHaveLength(20)
    expect(secondResult.map(operation => operation.id)).toEqual(
      Array.from({ length: 21 }, (_, index) => `operation-${index}`)
    )
    expect(fetchMock.calls(`${BASE_URL}product-transaction/v1/operations`)).toHaveLength(4)
    const requestOffsets = fetchMock.calls(`${BASE_URL}product-transaction/v1/operations`)
      .map(([, options]) => JSON.parse(options.body).pagination.offset)
    expect(requestOffsets).toEqual([0, 20, 0, 20])
  })

  it.each([undefined, '', '   '])('logs and skips an operation with bank identifier %p', async id => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    const invalidOperation = { id, productId: 'card-1', productType: 'CARD' }
    const validOperation = { id: 'valid-operation', productId: 'card-1', productType: 'CARD' }
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: {
        operations: [invalidOperation, validOperation],
        totalCount: 2
      }
    }, { method: 'POST' })

    await expect(fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z'),
      new Date('2026-07-29T00:00:00Z')
    )).resolves.toEqual([validOperation])
    expect(fetchMock.calls(`${BASE_URL}product-transaction/v1/operations`)).toHaveLength(1)
  })

  it('refreshes an expired bearer token and retries a protected request once', async () => {
    const pluginData = makePluginDataApi({
      auth: { accessToken: 'expired-access-token', refreshToken: 'old-refresh-token', deviceTrustStatus: 'TRUSTED' }
    })
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', brand: 'zenmoney', model: 'Sync', os: { version: '9' } },
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations/products`, {
      status: 401,
      body: { code: 'UNAUTHORIZED' }
    })
    fetchMock.once(`${BASE_URL}user/v1/oauth/refresh`, {
      status: 200,
      body: { accessToken: 'new-access-token', refreshToken: 'new-refresh-token' }
    }, { method: 'POST' })
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations/products`, {
      status: 200,
      body: { cards: [], accounts: [], deposits: [] }
    })

    await expect(fetchAccounts('expired-access-token')).resolves.toEqual({
      cards: [],
      checkingAccounts: [],
      deposits: []
    })

    const productRequests = fetchMock.calls(`${BASE_URL}product-transaction/v1/operations/products`)
    expect(productRequests).toHaveLength(2)
    expect(productRequests[0][1].headers.Authorization).toBe('Bearer expired-access-token')
    expect(productRequests[1][1].headers.Authorization).toBe('Bearer new-access-token')
    expect(pluginData.currentData.auth).toEqual({
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
      deviceTrustStatus: 'TRUSTED'
    })

    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: [], totalCount: 0 }
    }, { method: 'POST' })
    await fetchTransactions(
      'expired-access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z'),
      new Date('2026-07-29T00:00:00Z')
    )
    const [, operationsRequest] = fetchMock.lastCall(`${BASE_URL}product-transaction/v1/operations`)
    expect(operationsRequest.headers.Authorization).toBe('Bearer new-access-token')
    expect(fetchMock.calls(`${BASE_URL}user/v1/oauth/refresh`)).toHaveLength(1)
  })

  it('does not classify a product request INVALID_DATA response as invalid preferences', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 400,
      body: { code: 'INVALID_DATA', userMessage: 'Некорректный фильтр' }
    }, { method: 'POST' })

    const promise = fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z')
    )
    await expect(promise).rejects.toBeInstanceOf(TemporaryError)
    await expect(promise).rejects.not.toBeInstanceOf(InvalidPreferencesError)
  })

  it('classifies the APK incorrect-phone response as invalid preferences', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      readLine: jest.fn(),
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}user/v1/auth/otp`, {
      status: 400,
      body: { code: 'INCORRECT_PHONE_ERROR', userMessage: 'Некорректный номер телефона' }
    }, { method: 'POST' })

    await expect(login({
      phone: '+375000000000',
      identificationNumber: 'TEST123',
      isResident: true
    })).rejects.toBeInstanceOf(InvalidPreferencesError)
    expect(global.ZenMoney.readLine).not.toHaveBeenCalled()
  })

  it('rejects malformed product arrays', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations/products`, {
      status: 200,
      body: { cards: null, accounts: [], deposits: [] }
    })

    await expect(fetchAccounts('access-token')).rejects.toBeInstanceOf(TemporaryError)
  })

  it('imports only deposits exposed by the operations service', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations/products`, {
      status: 200,
      body: { cards: [], accounts: [], deposits: [{ id: 'deposit-1' }] }
    })
    fetchMock.once(`${BASE_URL}deposit/v1/deposits/sync`, {
      status: 200,
      body: { deposits: [{ id: 'deposit-1' }, { id: 'deposit-hidden' }] }
    }, { method: 'POST' })

    await expect(fetchAccounts('access-token')).resolves.toEqual({
      cards: [],
      checkingAccounts: [],
      deposits: [{ id: 'deposit-1' }]
    })
  })

  it.each([
    'FRAUD_BLOCKED_ERROR',
    'MISSING_FATCA_DATA_BLOCKED_ERROR',
    'PHOBOS_BLOCKED_ERROR',
    'USER_AGREEMENTS_BLOCKED_ERROR',
    'USER_AML_BLOCKED_ERROR',
    'USER_FRAUD_BLOCKED_ERROR',
    'USER_MANUAL_BLOCKED_ERROR',
    'USER_OTP_BLOCKED_ERROR'
  ])('reports the %s bank block without exposing its internal service name', async code => {
    const pluginData = makePluginDataApi({
      auth: { accessToken: 'old-access-token', refreshToken: 'old-refresh-token', deviceTrustStatus: 'TRUSTED' }
    })
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      readLine: jest.fn(),
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations/products`, {
      status: 400,
      body: { code, message: 'User blocked by phobos' }
    })

    const promise = fetchAccounts('access-token')
    await expect(promise).rejects.toMatchObject({
      message: expect.stringContaining('Откройте приложение Iskra')
    })
    await expect(promise).rejects.not.toMatchObject({
      message: expect.stringContaining('phobos')
    })
  })

  it('rejects a malformed operations response', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { totalCount: 1 }
    }, { method: 'POST' })

    await expect(fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z')
    )).rejects.toBeInstanceOf(TemporaryError)
  })

  it('rejects a malformed operations total count', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: [], totalCount: 'unknown' }
    }, { method: 'POST' })

    await expect(fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z')
    )).rejects.toBeInstanceOf(TemporaryError)
  })

  it('returns collected operations when the bank returns an empty page before totalCount is reached', async () => {
    const pluginData = makePluginDataApi({})
    global.ZenMoney = {
      device: { manufacturer: 'Zenmoney', model: 'Sync' },
      ...pluginData.methods
    }
    fetchMock.once(`${BASE_URL}product-transaction/v1/operations`, {
      status: 200,
      body: { operations: [], totalCount: 1 }
    }, { method: 'POST' })

    await expect(fetchTransactions(
      'access-token',
      [{ id: 'card-1', type: 'card' }],
      new Date('2026-07-01T00:00:00Z')
    )).resolves.toEqual([])
  })
})
