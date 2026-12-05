import { ScrapeFunc } from '../../types/zenmoney'
import { fetchBlockNoByTime } from './common'
import { Preferences } from './types'

import { scrape as scrapeTokens } from './tokens'

// Zenmoney has no BNB instrument, so a native BNB account ('bnb') fails the
// whole synchronization with "Could not found instrument bnb", BEP-20 tokens
// included. Load tokens only until the instrument exists; the ./bnb module is
// kept for that moment.

export const scrape: ScrapeFunc<Preferences> = async ({
  fromDate,
  toDate,
  preferences,
  isFirstRun,
  isInBackground
}) => {
  const [startBlock, endBlock] = await Promise.all([
    fetchBlockNoByTime(preferences, {
      timestamp: Math.floor(fromDate.valueOf() / 1000)
    }),
    fetchBlockNoByTime(preferences, {
      timestamp: Math.floor((toDate ?? new Date()).valueOf() / 1000)
    })
  ])

  return await scrapeTokens({
    preferences,
    startBlock,
    endBlock,
    isFirstRun,
    isInBackground
  })
}
