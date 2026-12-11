import type { AllPurchasesScope, CategoryScope, MccList, MccScope } from '../../types/cashback'

function readMccList (text: string): MccList {
  const codes = new Set<number>()
  for (const item of text.split(',')) {
    const match = /^(\d{4})(?:\s*[-–]\s*(\d{4}))?$/.exec(item.trim())
    if (match === null) throw new Error('Банк вернул некорректный перечень MCC в программе «Взаимно»')
    const first = Number(match[1])
    const last = Number(match[2] ?? match[1])
    if (first === 0 || last < first) throw new Error('Банк вернул некорректный диапазон MCC в программе «Взаимно»')
    for (let code = first; code <= last; code++) codes.add(code)
  }
  return [...codes] as MccList
}

export function readCategoryScope (id: string, title: string, description: string): MccScope | CategoryScope | AllPurchasesScope {
  const included = /Перечень MCC-кодов:[ \t]*([^.\r\n]*)/i.exec(description)?.[1]
  if (included !== undefined) return { type: 'mcc', mcc: readMccList(included) }

  if (/не относятся к другим выбранным категориям/i.test(description)) {
    const excluded = /Не учитываются операции с MCC-кодами[ \t]+([^.\r\n]*)/i.exec(description)?.[1]
    return excluded === undefined
      ? { type: 'all_purchases' }
      : { type: 'all_purchases', exclude: [{ type: 'mcc', mcc: readMccList(excluded) }] }
  }

  return { type: 'category', category: { externalId: id, title } }
}
