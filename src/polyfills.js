import { isDebug } from './common/utils'
import * as consoleAdapter from './consoleAdapter'
import { IncompatibleVersionError } from './errors'

if (ZenMoney.fetch && ZenMoney.Blob) {
  global.Blob = ZenMoney.Blob
} else {
  global.Blob = null
  require('./polyfills/blob')
  ZenMoney.Blob = global.Blob
}
global.fetch = null
if (ZenMoney.fetch) {
  require('./polyfills/fetch')
} else {
  // eslint-disable-next-line import/no-webpack-loader-syntax
  global.fetch = require('imports-loader?type=commonjs&imports=single|xhrViaZenApi|{default:XMLHttpRequest}=XMLHttpRequest' + '&' +
    'additionalCode=var%20self%20=%20global;%0A' +
    'var%20Blob%20=%20ZenMoney.Blob;' + '!' +
    'exports-loader?type=commonjs&exports=single|self.fetch!whatwg-fetch')
}
global.Blob = ZenMoney.Blob

if (!('self' in global)) {
  global.self = global
}

require('./polyfills/crypto')

if (!('device' in ZenMoney)) {
  ZenMoney.device = {
    id: 'PKQ1.180917.001',
    manufacturer: 'Zenmoney',
    model: 'Sync',
    brand: 'zenmoney',
    os: {
      name: 'android',
      version: '9'
    }
  }
}

if (isDebug() && consoleAdapter.isNativeConsoleImplemented()) {
  consoleAdapter.shapeNativeConsole()
} else {
  consoleAdapter.install()
}
global.assert = console.assert

if (!('isAccountSkipped' in ZenMoney)) {
  ZenMoney.isAccountSkipped = (accountId) => false
}

if (!('features' in ZenMoney)) {
  ZenMoney.features = {}
}

if (!('readLine' in ZenMoney)) {
  ZenMoney.readLine = async (message, options = {}) => {
    if (typeof message !== 'string') {
      throw new Error('message must be string')
    }
    const {
      imageUrl = null,
      image = null,
      ...rest
    } = options
    if (image && !ZenMoney.features?.readLineWithImage) {
      throw new IncompatibleVersionError()
    }
    if (image && imageUrl) {
      throw new Error('imageUrl and image cannot be used together')
    }
    return ZenMoney.retrieveCode(message, image || imageUrl, rest)
  }
}
if (!('clearCookies' in ZenMoney)) {
  ZenMoney.clearCookies = async () => {
    const cookies = await ZenMoney.getCookies()
    if (cookies) {
      for (const cookie of cookies) {
        await ZenMoney.setCookie(isDebug() ? 'localhost' : cookie.domain, cookie.name, null)
      }
    }
  }
}

const ADAPTED = '__zpAdapted'

// The Bootloader plugin runs these polyfills itself and then evaluates the plugin bundle, which runs them again:
// adapting an already adapted method would hand the native one nested arguments.
function adaptHostMethod (name, adapt) {
  if (ZenMoney[name]?.[ADAPTED]) {
    return
  }
  const adapted = adapt(ZenMoney[name])
  adapted[ADAPTED] = true
  ZenMoney[name] = adapted
}

if (!ZenMoney.fetch) {
  adaptHostMethod('pickDocuments', pickDocuments => async (mimeTypes, allowMultipleSelection) => {
    return new Promise((resolve, reject) => {
      if (typeof pickDocuments !== 'function') {
        return reject(new IncompatibleVersionError())
      }
      pickDocuments.call(ZenMoney, { mimeTypes, allowMultipleSelection }, (err, blobs) => {
        if (err) {
          reject(err)
        } else {
          resolve(blobs)
        }
      })
    })
  })
} else {
  adaptHostMethod('pickDocuments', pickDocuments => async (mimeTypes, allowMultipleSelection) => {
    return pickDocuments.call(ZenMoney, { mimeTypes, allowMultipleSelection })
  })
}

if (!ZenMoney.fetch) {
  adaptHostMethod('takePicture', takePicture => async (format) => {
    return new Promise((resolve, reject) => {
      if (typeof takePicture !== 'function') {
        return reject(new IncompatibleVersionError())
      }
      takePicture.call(ZenMoney, format, (err, blob) => {
        if (err) {
          reject(err)
        } else {
          resolve(blob)
        }
      })
    })
  })
}

if (!ZenMoney.locale) {
  ZenMoney.locale = ZenMoney.user?.locale
    ? ZenMoney.user.locale.replace('_', '-')
    : 'ru'
}

if (!ZenMoney.logEvent) {
  ZenMoney.logEvent = () => {}
}

if (ZenMoney.features?.networkCallbacks && (
  !ZenMoney.application?.platform ||
  (ZenMoney.application?.platform === 'ios' && !(parseInt(ZenMoney.application?.build) >= 489)) ||
  (ZenMoney.application?.platform === 'android' && !(parseInt(ZenMoney.application?.build) >= 875)))) {
  ZenMoney.features.networkCallbacks = false
}

if (!ZenMoney.trustCertificates) {
  ZenMoney.trustCertificates = () => {
    throw new IncompatibleVersionError()
  }
} else if (!ZenMoney.features?.webViewCA) {
  let hasTrustedCertificates = false
  const trustCertificates = ZenMoney.trustCertificates.bind(ZenMoney)
  const openWebView = ZenMoney.openWebView.bind(ZenMoney)
  ZenMoney.trustCertificates = function (certs) {
    if (certs && certs.length > 0) {
      hasTrustedCertificates = true
    }
    return trustCertificates.apply(ZenMoney, arguments)
  }
  ZenMoney.openWebView = function (url, headers, intercept, callback, options) {
    if (hasTrustedCertificates || options?.tls) {
      throw new IncompatibleVersionError()
    }
    return openWebView.apply(ZenMoney, arguments)
  }
}
