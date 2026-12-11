import forge from 'node-forge'

/**
 * BIDV SmartBanking Web payload encryption, mirrored from the crypto service of web client 3.15.12.75:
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
  console.assert(decipher.finish(), 'BIDV response decryption failed')
  return forge.util.decodeUtf8(decipher.output.getBytes())
}

const alphanumeric = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

/** Random string over `alphabet`, as `randomString` of the web client's helper service. */
export function randomString (length: number, alphabet = alphanumeric): string {
  return Array.from(forge.random.getBytesSync(length), byte => alphabet[byte.charCodeAt(0) % alphabet.length]).join('')
}
