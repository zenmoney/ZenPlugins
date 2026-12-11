// Some PDF exports separate every letter with a space.
export const bankName = /Е\s*в\s*р\s*а\s*з\s*и\s*й\s*с\s*к\s*и\s*й\s*Б\s*а\s*н\s*к/i

export const matcher = {
  all: [bankName, /В\s*а\s*л\s*ю\s*т\s*а\s*с\s*ч\s*[её]\s*т\s*а\s*:/i]
}
