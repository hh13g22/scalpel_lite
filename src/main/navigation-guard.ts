import type { App, Shell, WebContents } from 'electron'
import { isSafeExternalUrl } from '@shared/external-link'

/** True for Scalpel's own pages: the bundled files, or the dev server in `npm run dev`. */
export function isAppPage(url: string, devServerUrl = process.env.ELECTRON_RENDERER_URL): boolean {
  if (url.startsWith('file:')) return true
  return !!devServerUrl && url.startsWith(devServerUrl)
}

/** Every app window carries the preload and its IPC API, and a window it opens would
 *  inherit it. So an app page may neither navigate away nor open a window: https links
 *  go to the default browser, anything else is dropped. Remote windows the app opens on
 *  purpose (the pathofexile.com login and trade pages, which have no preload) keep
 *  their normal behaviour. */
export function guardAppPage(
  contents: Pick<WebContents, 'on' | 'getURL' | 'setWindowOpenHandler'>,
  shell: Pick<Shell, 'openExternal'>,
): void {
  contents.setWindowOpenHandler(({ url }) => {
    if (isAppPage(contents.getURL())) {
      if (isSafeExternalUrl(url)) void shell.openExternal(url)
      return { action: 'deny' }
    }
    return { action: 'allow' }
  })
  contents.on('will-navigate', (event, url) => {
    const from = contents.getURL()
    if (!isAppPage(from) || isAppPage(url)) return
    event.preventDefault()
    if (isSafeExternalUrl(url)) void shell.openExternal(url)
  })
}

/** Install before any window exists. */
export function installNavigationGuard(app: App, shell: Pick<Shell, 'openExternal'>): void {
  app.on('web-contents-created', (_event, contents) => guardAppPage(contents, shell))
}
