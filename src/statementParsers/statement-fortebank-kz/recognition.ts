// PDF exports can separate every glyph, including in the title, with spaces.
const headings = [
  'Выписка по карточному счету', 'Выписка по текущему счету', 'Выписка по сберегательному счету',
  'Card account statement', 'Current account statement', 'Savings account statement',
  'Карталық шоты бойынша үзінді', 'Карточкалық шот бойынша үзінді',
  'Ағымдағы шот бойынша үзінді', 'Жинақ шоты бойынша үзінді'
]

export const matcher = new RegExp(headings.map(heading => heading.replace(/\s/g, '').split('').join('\\s*')).join('|'), 'i')

export function isForteStatement (text: string): boolean {
  if (!matcher.test(text)) return false
  const compact = text.replace(/\s/g, '')
  // Compact exports sometimes omit the bank footer.
  return /ForteBank|forte\.kz|IRTYKZKA/i.test(compact) ||
    /ДетализациявыпискипоДебетовойкарте|ВыплаченноеВознаграждениеРасходыОстатоксредствнаконец/i.test(compact)
}
