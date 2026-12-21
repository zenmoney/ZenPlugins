import { WebView, type WebViewInstance } from '../../common/webView'
import type waitForInvoice from './invoice.webview'
import script from './invoice.webview.ts?format=iife&globalName=WebViewScript&bundle'

// eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval
const readInvoice = new Function('url', `${script}\nreturn WebViewScript.default(url)`) as typeof waitForInvoice

export async function fetchInvoice (url: string): Promise<unknown> {
  const displayUrl = url.replace('/goruntule.jsp?', '/earsivDisplay//?') + '&goruntulemeTipi=2'
  const page = new WebView()
  let onClose!: () => void
  const closed = new Promise<never>((_resolve, reject) => {
    onClose = () => { reject(new Error('Invoice viewer closed before loading the invoice')) }
  })
  let failed = false
  try {
    page.navigationPolicy = WebView.createNavigationPolicy(({ url: target }) =>
      target === url || target === displayUrl || target === 'about:blank'
        ? WebView.NavigationAction.LOAD
        : WebView.NavigationAction.BLOCK, {
      sanitizeRequestLog: {
        headers: { Authorization: true, Cookie: true, 'Set-Cookie': true, Referer: true }
      }
    })
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    console.assert(await page.url() === url, 'Unexpected e-Arşiv viewer URL')
    page.on('close', onClose)
    await Promise.race([page.show(), closed])
    return await Promise.race([page.evaluate(readInvoice, displayUrl), closed])
  } catch (error) {
    failed = true
    throw error
  } finally {
    page.off('close', onClose)
    await closeViewer(page, failed)
  }
}

async function closeViewer (page: WebViewInstance, failed: boolean): Promise<void> {
  try {
    if (!await page.isClosed()) await page.close()
  } catch (error) {
    if (!failed) throw error
    console.warn('Failed to close e-Arşiv viewer after an earlier failure')
  }
}
