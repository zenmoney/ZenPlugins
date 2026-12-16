import type { ParseStatements } from '..'
import type { manifest } from './ZenmoneyManifest'
import { createParser } from './parser'

export const parseStatements: ParseStatements<typeof manifest> = createParser()
