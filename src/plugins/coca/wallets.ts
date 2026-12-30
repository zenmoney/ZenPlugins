// COCA Android 3.15.0 token catalog. Base USDT also appears in Wirex's production
// unified balance table. Do not select assets by a user-controlled token symbol.
export const networks = {
  ethereum: {
    title: 'Ethereum',
    url: 'https://ethereum-rpc.publicnode.com',
    usdt: '0xdac17f958d2ee523a2206206994597c13d831ec7',
    usdc: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
  },
  base: {
    title: 'Base',
    url: 'https://base-rpc.publicnode.com',
    usdt: '0xfde4c96c8593536e31f229ea8f37b2ada2699bb2',
    usdc: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'
  },
  arbitrum: {
    title: 'Arbitrum',
    url: 'https://arbitrum-one-rpc.publicnode.com',
    usdt: '0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9',
    usdc: '0xaf88d065e77c8cc2239327c5edb3a432268e5831'
  },
  polygon: {
    title: 'Polygon',
    url: 'https://polygon-bor-rpc.publicnode.com',
    usdt: '0xc2132d05d31c914a87c6611c10748aeb04b58e8f',
    usdc: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359'
  },
  bsc: {
    title: 'BNB Smart Chain',
    url: 'https://bsc-rpc.publicnode.com',
    usdt: '0x55d398326f99059ff775485246999027b3197955',
    usdc: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d'
  },
  avalanche: {
    title: 'Avalanche C-Chain',
    url: 'https://avalanche-c-chain-rpc.publicnode.com',
    usdt: '0x9702230a8ea53601f5cd2dc00fdbc13d4df4a8c7',
    usdc: '0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e'
  },
  solana: {
    title: 'Solana',
    url: 'https://api.mainnet-beta.solana.com',
    usdt: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
    usdc: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
  },
  tron: {
    title: 'TRON',
    url: 'https://api.trongrid.io/v1/accounts/',
    usdt: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'
  }
} as const

export type Network = keyof typeof networks
export interface Wallet {
  network: Network
  address: string
}

export type Preferences = Partial<Record<Network, string>> & { email?: string }

export interface WalletResult extends Wallet {
  response: unknown
}
