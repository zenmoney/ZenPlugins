const value = (globalThis as { versionInfo?: unknown }).versionInfo
export const version = typeof value === 'string' ? value : ''
