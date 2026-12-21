function readTable (table: HTMLTableElement): string[][] {
  return Array.from(table.rows, row => Array.from(row.cells, cell => cell.innerText.replace(/\s+/g, ' ').trim()))
}

function readInvoice (doc: Document): unknown {
  const tables = doc.querySelectorAll('table')
  // Only the single-page METRO layout has been observed. Never export the
  // buyer tables or the card and authorization fields following the payment.
  if (tables.length !== 10 || tables[6].rows[0]?.cells[3]?.innerText.trim() !== 'Artikel Tanımı') {
    throw new Error('Unsupported e-Arşiv invoice layout')
  }
  const note = readTable(tables[9])[0]?.[0] ?? ''
  return {
    seller: readTable(tables[0]),
    branch: readTable(tables[1]),
    invoice: readTable(tables[2]),
    identity: readTable(tables[3]),
    items: readTable(tables[6]),
    totals: readTable(tables[8]),
    payment: note.split('Kart No:')[0].trim()
  }
}

export default async function waitForInvoice (displayUrl: string): Promise<unknown> {
  const frame = document.querySelector<HTMLIFrameElement>('iframe#faturaFrame')
  if (frame === null) throw new Error('Missing e-Arşiv invoice frame')

  // The provider replaces about:blank after the buyer confirms the CAPTCHA.
  // Subscribe before checking readyState in case confirmation already completed.
  return await new Promise((resolve, reject) => {
    const read = (): void => {
      try {
        const doc = frame.contentDocument
        if (doc?.URL === 'about:blank' || doc?.readyState === 'loading') return
        if (doc?.URL !== displayUrl) throw new Error('Unexpected e-Arşiv invoice page')
        resolve(readInvoice(doc))
      } catch (error) {
        reject(error)
      }
    }
    frame.addEventListener('load', read)
    read()
  })
}
