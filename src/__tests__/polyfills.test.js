jest.mock('../polyfills/fetch', () => ({}))
jest.mock('../polyfills/crypto', () => ({}))
// Hosts without ZenMoney.fetch get fetch through webpack loaders, which jest does not run.
jest.mock(
  'imports-loader?type=commonjs&imports=single|xhrViaZenApi|{default:XMLHttpRequest}=XMLHttpRequest&' +
    'additionalCode=var%20self%20=%20global;%0Avar%20Blob%20=%20ZenMoney.Blob;!exports-loader?type=commonjs&exports=single|self.fetch!whatwg-fetch',
  () => jest.fn(),
  { virtual: true }
)
jest.mock('../consoleAdapter', () => ({
  isNativeConsoleImplemented: () => false,
  install: () => {},
  shapeNativeConsole: () => {}
}))

const originalZenMoney = global.ZenMoney

function loadPolyfills () {
  jest.isolateModules(() => {
    require('../polyfills')
  })
}

describe('polyfills', () => {
  afterEach(() => {
    global.ZenMoney = originalZenMoney
  })

  it('passes pickDocuments arguments to a promise-based host once, even when loaded twice like under Bootloader', async () => {
    const blobs = [{ size: 1 }]
    const nativePickDocuments = jest.fn(async () => blobs)
    global.ZenMoney = { fetch: jest.fn(), Blob: class {}, features: { webViewCA: true }, pickDocuments: nativePickDocuments }

    loadPolyfills()
    loadPolyfills()

    await expect(ZenMoney.pickDocuments(['application/pdf'], true)).resolves.toBe(blobs)
    expect(nativePickDocuments).toHaveBeenCalledTimes(1)
    expect(nativePickDocuments).toHaveBeenCalledWith({ mimeTypes: ['application/pdf'], allowMultipleSelection: true })
  })

  it('passes pickDocuments and takePicture arguments to a callback-based host once, even when loaded twice', async () => {
    const blobs = [{ size: 1 }]
    const picture = { size: 2 }
    const nativePickDocuments = jest.fn((options, callback) => callback(null, blobs))
    const nativeTakePicture = jest.fn((format, callback) => callback(null, picture))
    global.ZenMoney = { Blob: class {}, features: { webViewCA: true }, pickDocuments: nativePickDocuments, takePicture: nativeTakePicture }

    loadPolyfills()
    loadPolyfills()

    await expect(ZenMoney.pickDocuments(['application/pdf'], false)).resolves.toBe(blobs)
    await expect(ZenMoney.takePicture('jpeg')).resolves.toBe(picture)
    expect(nativePickDocuments).toHaveBeenCalledWith({ mimeTypes: ['application/pdf'], allowMultipleSelection: false }, expect.any(Function))
    expect(nativeTakePicture).toHaveBeenCalledWith('jpeg', expect.any(Function))
  })
})
