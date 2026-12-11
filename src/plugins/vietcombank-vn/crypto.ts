import forge from 'node-forge'

/**
 * VCB Digibank Web payload encryption, mirrored from CryptoService of web client 3.5.20.3:
 * JSON → AES-256-CTR with a random key and IV, `d = base64(iv || ciphertext)`,
 * `k = base64(RSA-PKCS1v1.5(serverKey, base64(aesKey)))`. Responses use the same scheme with the client key.
 */
export interface ClientKeys {
  /** Base64 SubjectPublicKeyInfo without PEM armor, sent as `clientPubKey`. */
  publicKey: string
  privateKey: forge.pki.rsa.PrivateKey
}

export interface EncryptedBody {
  d: string
  k: string
}

export function generateClientKeys (): ClientKeys {
  const keys = forge.pki.rsa.generateKeyPair({ bits: 1024, e: 0x10001 })
  return {
    publicKey: forge.pki.publicKeyToPem(keys.publicKey).replace(/(-|(BEGIN|END) PUBLIC KEY|\r|\n)/gi, ''),
    privateKey: keys.privateKey
  }
}

export function encryptBody (plainText: string, serverPublicKeyPem: string): EncryptedBody {
  const key = forge.random.getBytesSync(32)
  const iv = forge.random.getBytesSync(16)
  const cipher = forge.cipher.createCipher('AES-CTR', key)
  cipher.start({ iv })
  cipher.update(forge.util.createBuffer(forge.util.encodeUtf8(plainText)))
  cipher.finish()
  const serverKey = forge.pki.publicKeyFromPem(serverPublicKeyPem) as forge.pki.rsa.PublicKey
  return {
    d: forge.util.encode64(iv + cipher.output.getBytes()),
    k: forge.util.encode64(serverKey.encrypt(forge.util.encode64(key)))
  }
}

export function decryptBody (body: EncryptedBody, privateKey: forge.pki.rsa.PrivateKey): string {
  const key = forge.util.decode64(forge.util.decodeUtf8(privateKey.decrypt(forge.util.decode64(body.k))))
  const data = forge.util.decode64(body.d)
  const decipher = forge.cipher.createDecipher('AES-CTR', key)
  decipher.start({ iv: data.slice(0, 16) })
  decipher.update(forge.util.createBuffer(data.slice(16)))
  console.assert(decipher.finish(), 'VCB response decryption failed')
  return forge.util.decodeUtf8(decipher.output.getBytes())
}

export function sha256Hex (value: string): string {
  return forge.md.sha256.create().update(value, 'utf8').digest().toHex()
}

/** CRC-16/ARC, as `crc16` of the `crc` package used by the web client for X-Request-ID. */
export function crc16 (value: string): number {
  let crc = 0
  for (const byte of forge.util.encodeUtf8(value)) {
    crc ^= byte.charCodeAt(0)
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 1) !== 0 ? (crc >>> 1) ^ 0xA001 : crc >>> 1
    }
  }
  return crc
}
