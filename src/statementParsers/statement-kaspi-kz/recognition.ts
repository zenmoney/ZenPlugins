// The deposit heading and field labels also identify statements that omit the bank's name.
const brandedStatement = [
  /Kaspi\s+Bank|kaspi\.kz/i,
  /по\s+(?:Kaspi\s+Gold|Депозиту)\s+за\s+период|statement\s+balance\s+for\s+the\s+period|ҮЗІНДІ\s+КӨШІРМЕ/i
]
const depositStatement = [
  /По\s+Депозиту\s+за\s+период/i, /Номер\s+договора/i, /Номер\s+счета/i, /На\s+Депозите/i
]

export const matcher = { any: [{ all: brandedStatement }, { all: depositStatement }] }

export function isKaspiStatement (text: string): boolean {
  return matcher.any.some(group => group.all.every(pattern => pattern.test(text)))
}
