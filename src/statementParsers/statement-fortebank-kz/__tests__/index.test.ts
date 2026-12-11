import * as fs from 'fs'
import * as path from 'path'
import { AccountType, Transaction } from '../../../types/zenmoney'
import { parseStatements } from '..'
import { relinkInternalTransfers } from '../converters'
import { manifest } from '../ZenmoneyManifest'

describe('ForteBank statement import', () => {
  const folder = path.join(__dirname, 'test_data')

  it.each(fs.readdirSync(folder).filter(file => file.endsWith('.txt')))('routes and imports %s once across two copies', async file => {
    const text = fs.readFileSync(path.join(folder, file), 'utf8')
    expect(manifest.capabilities.parseStatements.matcher.test(text)).toBe(true)
    const document = {
      fileId: 'original',
      blob: new Blob([], { type: 'application/pdf' }),
      parsedContent: { documentParserId: 'pdf-text' as const, text }
    }
    const single = await parseStatements({ documents: [document] })
    expect(single.statementData?.accounts).toHaveLength(1)
    expect(single.statementData?.transactions.length).toBeGreaterThan(0)
    const other = { ...document, fileId: 'other', parsedContent: { ...document.parsedContent, text: '' } }
    await expect(parseStatements({ documents: [document, other, { ...document, fileId: 'copy' }] })).resolves.toEqual({
      fileDecisions: [
        { fileId: 'original', status: 'handled' },
        { fileId: 'other', status: 'notApplicable' },
        { fileId: 'copy', status: 'handled' }
      ],
      statementData: single.statementData
    })
  })

  it('[model] relinks the counterpart movement to the deposit in the same batch', () => {
    // A transfer can refer to an account supplied by a later file.
    const accounts = [
      { id: 'card-1', syncIds: ['KZ000000000000000001'] },
      { id: 'deposit-1', syncIds: ['KZ000000000000000003'] }
    ]

    const transactions: Transaction[] = [{
      date: new Date('2026-04-13T00:00:00.000Z'),
      hold: false,
      merchant: null,
      comment: 'Перевод',
      movements: [
        {
          id: null,
          account: { id: 'card-1' },
          invoice: null,
          sum: -99.98,
          fee: 0
        },
        {
          id: null,
          account: {
            type: AccountType.checking,
            instrument: 'KZT',
            company: null,
            syncIds: ['KZ000000000000000003']
          },
          invoice: null,
          sum: 99.98,
          fee: 0
        }
      ]
    }]

    const [transaction] = relinkInternalTransfers(accounts, transactions)
    expect(transaction.movements[1]?.account).toEqual({ id: 'deposit-1' })
  })
})
