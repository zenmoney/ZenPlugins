import fetchMock from 'fetch-mock'

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { login } = require('../api') as {
  login: (preferences: { passportNumber: string, issueDate: string, isResident: string }, device: { id: string }, auth: null) => Promise<unknown>
}

const registration = 'https://developerhub.alfabank.by:8273/individual/1.0.0/registration/'
const device = { id: 'test-device' }

describe('registration request logs', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'ZenMoney')

  beforeEach(() => {
    Object.defineProperty(globalThis, 'ZenMoney', {
      configurable: true,
      value: { readLine: jest.fn().mockResolvedValue('123456') }
    })
  })

  afterEach(() => {
    fetchMock.restore()
    jest.restoreAllMocks()
    if (previous == null) Reflect.deleteProperty(globalThis, 'ZenMoney')
    else Object.defineProperty(globalThis, 'ZenMoney', previous)
  })

  it('redacts the document number and issue date on failed registration', async () => {
    // Report 253476, build 195. Reduced nonresident request and error, with public-safe document values.
    const debug = jest.spyOn(console, 'debug')
    const url = registration + 'registration'
    fetchMock.postOnce(url, { status: 500, body: { category: 'API_ERROR', code: 0, message: 'Ошибка вызова метода API' } })
    await expect(login({ passportNumber: 'AB1234567', issueDate: '20000102', isResident: 'false' }, device, null))
      .rejects.toThrow('unexpected login step')
    expect(debug).toHaveBeenCalledWith('request', expect.objectContaining({
      url,
      body: { documentNum: '<string[7]>', issueDate: '<string[10]>', deviceId: device.id, isResident: false }
    }))
  })

  it('redacts the SMS code on the confirmation request', async () => {
    // Report 255264, build 195. Retain the observed registration message; stop after the confirmation request.
    const debug = jest.spyOn(console, 'debug')
    const url = registration + 'confirmRegistration'
    fetchMock.postOnce(registration + 'registration', {
      body: { message: 'Данные пользователя приняты, смс с кодом подтверждения выслано пользователю на устройство' }
    })
    const interrupted = new Error('test transport failure')
    fetchMock.postOnce(url, { throws: interrupted })
    await expect(login({ passportNumber: '1234567A123AB1', issueDate: '', isResident: 'true' }, device, null))
      .rejects.toBe(interrupted)
    expect(debug).toHaveBeenCalledWith('request', expect.objectContaining({
      url,
      body: {
        sms: '<string[6]>', login: '<string[20]>', password: '<string[15]>', deviceId: device.id, approve: true
      }
    }))
  })
})
