import { formatChargingDuration, formatChargingPeriod, formatChargingSessionComment, joinCommentParts } from './evCharging'

// [model] The formatter receives values already converted by a plugin; dates are built
// in the local zone because comments show local time.
describe('formatChargingSessionComment', () => {
  it('lists every supplied part in the shared order', () => {
    expect(formatChargingSessionComment({
      energyKwh: 18.5,
      pricePerKwh: 0.675,
      discount: 0.5,
      durationSeconds: 1800,
      startedAt: new Date(2026, 7, 2, 12, 30),
      endedAt: new Date(2026, 7, 2, 13, 0),
      station: 'станция №42',
      address: 'пр-т Победителей, 9',
      connector: 'CCS DC'
    }, 'BYN')).toBe('Зарядка · 18.5 кВт·ч по 0.68 BYN/кВт·ч · Скидка 0.50 BYN · 30 мин · 2026-08-02 12:30–13:00 · станция №42 · пр-т Победителей, 9 · CCS DC')
  })

  it('keeps the operation name when the network supplied no session details', () => {
    expect(formatChargingSessionComment({}, 'BYN')).toBe('Зарядка')
  })

  it('shows the tariff alone when the energy is unknown and skips a zero discount', () => {
    expect(formatChargingSessionComment({ pricePerKwh: 0.7, discount: 0 }, 'BYN')).toBe('Зарядка · Тариф 0.70 BYN/кВт·ч')
  })

  it('rejects a non-finite amount instead of printing it', () => {
    expect(() => formatChargingSessionComment({ energyKwh: NaN }, 'BYN')).toThrow('Charged energy must be a finite number')
  })
})

describe('formatChargingDuration', () => {
  it.each([
    [45, '45 сек'],
    [1800, '30 мин'],
    [3600, '1 ч'],
    [3930, '1 ч 6 мин']
  ])('formats %i seconds as %s', (seconds, text) => {
    expect(formatChargingDuration(seconds)).toBe(text)
  })
})

describe('formatChargingPeriod', () => {
  it('repeats the end date only for a session that crosses midnight', () => {
    expect(formatChargingPeriod(new Date(2026, 7, 2, 23, 40), new Date(2026, 7, 3, 0, 20))).toBe('2026-08-02 23:40–2026-08-03 00:20')
  })

  it('shows only the start when the end is unknown', () => {
    expect(formatChargingPeriod(new Date(2026, 7, 2, 12, 30))).toBe('2026-08-02 12:30')
  })
})

describe('joinCommentParts', () => {
  it('drops blank parts and returns null when nothing remains', () => {
    expect(joinCommentParts([' Пополнение баланса ', undefined, '', 'Банковская карта'])).toBe('Пополнение баланса · Банковская карта')
    expect(joinCommentParts([null, ' '])).toBeNull()
  })
})
