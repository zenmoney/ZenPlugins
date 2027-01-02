import fetchMock from 'fetch-mock'
import { fetchAccountOperations, fetchTriggerLogin } from '../../fetchApi'
import { Session } from '../../models'

// Sources: direct requests to both services on 2027-01-02 with a dummy token, reduced to the fields that affect the result.
// Successful responses are not covered.
describe('rejected token', () => {
  const session: Session = {
    auth: {
      device: { manufacturer: 'Test', model: 'Model' },
      passCode: '',
      privateKey: '',
      extCustomerId: 'test-customer-id',
      extDeviceId: '',
      passcodeAuthToken: ''
    },
    authorizationBearer: '',
    accessToken: 'test-access-token',
    refreshToken: '',
    requestIndex: 0
  }

  afterEach(() => {
    fetchMock.reset()
    jest.restoreAllMocks()
  })

  it('uses the mobile channel host and masks the token and customer id in logs', async () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {})
    fetchMock.get('begin:https://rb-api.bog.ge/rb-middleware-api-connector?', { code: 20, error: 'Invalid keycloak token' })

    await expect(fetchTriggerLogin(session)).rejects.toThrow('Invalid keycloak token')

    const logs = JSON.stringify(debug.mock.calls)
    expect(debug).toHaveBeenCalledTimes(2)
    expect(logs).not.toContain('test-access-token')
    expect(logs).not.toContain('test-customer-id')
    expect(logs).toContain('serviceId=COMMON_TRIGGER_LOGIN_CHANGES')
    expect(logs).toContain('Invalid keycloak token')
  })

  it('does not return an empty history when operations are rejected', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
    fetchMock.get('begin:https://ibank.bog.ge/rest/transactional/statements?', {
      status: 401,
      body: { error: { name: 'INVALID_TOKEN' } }
    })

    await expect(fetchAccountOperations('1', new Date('2026-12-18T00:00:00Z'), new Date('2027-01-02T00:00:00Z'), session))
      .rejects.toThrow('INVALID_TOKEN')
  })
})
