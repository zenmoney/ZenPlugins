// The complete recognition check also verifies bank or card details in the header.
export const matcher = {
  all: [
    /IBAN:\s*KZ/i,
    /from\s+debit\s+card\s+for\s+the\s+period|дебет\s+картасы\s+бойынша|по\s+дебетовой\s+карте\s+за\s+период\s+с|Выписка\s+по\s+банковскому\s+счету|Банктік\s+шот\s+бойынша|Капитализация\s+по\s+вкладу/i
  ]
}
