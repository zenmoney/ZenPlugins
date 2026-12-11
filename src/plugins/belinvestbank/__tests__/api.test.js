import { createDateIntervals } from '../api'

function toDateRange (intervals) {
  return intervals.map(([fromDate, toDate]) => ([
    [fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate(), fromDate.getHours(), fromDate.getMinutes(), fromDate.getSeconds(), fromDate.getMilliseconds()],
    [toDate.getFullYear(), toDate.getMonth(), toDate.getDate(), toDate.getHours(), toDate.getMinutes(), toDate.getSeconds(), toDate.getMilliseconds()]
  ]))
}

describe('createDateIntervals', () => {
  it('should split history at the 90-day limit without overlapping days', () => {
    expect(toDateRange(
      createDateIntervals(new Date(2026, 0, 1, 20, 45), new Date(2026, 6, 2, 9))
    )).toEqual([
      [[2026, 0, 1, 0, 0, 0, 0], [2026, 2, 31, 23, 59, 59, 999]],
      [[2026, 3, 1, 0, 0, 0, 0], [2026, 5, 29, 23, 59, 59, 999]],
      [[2026, 5, 30, 0, 0, 0, 0], [2026, 6, 2, 23, 59, 59, 999]]
    ])
  })

  it('should not reuse the same formatted day for adjacent UTC-based intervals', () => {
    expect(toDateRange(
      createDateIntervals(new Date('2026-01-01T00:00:00Z'), new Date('2026-04-02T00:00:00Z'))
    )).toEqual([
      [[2026, 0, 1, 0, 0, 0, 0], [2026, 2, 31, 23, 59, 59, 999]],
      [[2026, 3, 1, 0, 0, 0, 0], [2026, 3, 2, 23, 59, 59, 999]]
    ])
  })
})
