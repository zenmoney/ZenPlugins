// Source: https://support.bankffin.kz/ru/fiz-litsam/urovni-loialnosti-limity-i-razmery-kesbeka?questionId=999
// Bank's published base and tokenized-payment rates; QR at Freedom POS adds 2% at every level; checked 2026-11-20.
export const loyaltyLevels = [
  { title: 'Standard', basePercent: '1', contactlessPercent: '0.5' },
  { title: 'Silver', basePercent: '2', contactlessPercent: '1' },
  { title: 'Gold', basePercent: '3', contactlessPercent: '1.5' },
  { title: 'Platinum', basePercent: '4', contactlessPercent: '2' }
] as const
export const qrPercent = '2'

// Calendar months use Kazakhstan time, independently of the device time zone.
export function cashbackMonth (now: Date): string {
  return new Date(now.getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, 7)
}
