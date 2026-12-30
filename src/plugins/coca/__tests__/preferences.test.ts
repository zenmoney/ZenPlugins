import path from 'path'

const { readPluginPreferencesSchema } = jest.requireActual<{
  readPluginPreferencesSchema: (file: string) => Array<{ key: string, obligatory?: string }>
}>('../../../../scripts/utils')

// COCA supplies the wallet at sign-in. Users only need email and the Zenmoney history start date.
it('[model] requests only email and the required history start date', () => {
  const settings = readPluginPreferencesSchema(path.join(__dirname, '../preferences.xml'))
  expect(settings.map(({ key, obligatory }) => ({ key, obligatory }))).toEqual([
    { key: 'email', obligatory: 'true' },
    { key: 'startDate', obligatory: 'true' }
  ])
})
