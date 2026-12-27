import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { ipcMain, protocol, screen, type BrowserWindow } from 'electron'
import type { OverlayAnchor } from '@shared/types'
import { getGameBounds } from './desktop'
import { registerSecondaryOverlay, type SecondaryOverlay } from './windowing'

/** The Temple Solver (github.com/HonorCodes/a-temple-solver) ships unmodified in
 *  src/renderer/public/temple-solver, with temple-solver-skin.css and -drag.mjs on top. It needs an origin of its own: module workers and
 *  saved progress don't work from file://, and there it can't reach Scalpel's IPC. */
export const TEMPLE_SCHEME = 'scalpel-temple'

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
}

// Bundled files only: the page can't load from, or send to, anywhere else.
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'"

/** The bundled file a solver URL names, or null for anything but a plain file name in its two folders. */
export function templeFile(rawUrl: string): string | null {
  const path = new URL(rawUrl).pathname.slice(1)
  return /^(assets\/)?[\w-]+\.\w+$/.test(path) && extname(path) in CONTENT_TYPES ? path : null
}

/** Scalpel's own look goes on top: a style sheet the solver doesn't have, in the active theme's colours and font size. */
const SKIN = 'scalpel-skin.css'
const SKIN_LINK = `<link rel="stylesheet" href="./${SKIN}" /></head>`

export function registerTempleSolverProtocol(theme: () => { vars: Record<string, string>; fontScale: number }): void {
  const base = process.env.ELECTRON_RENDERER_URL
    ? join(process.cwd(), 'src/renderer/public')
    : join(__dirname, '../renderer')
  const root = join(base, 'temple-solver')
  protocol.handle(TEMPLE_SCHEME, async (request) => {
    const file = templeFile(request.url)
    const path = file === SKIN ? join(base, 'temple-solver-skin.css') : file && join(root, file)
    const bytes = path && (await readFile(path).catch(() => null))
    if (!file || !bytes) return new Response('Not found', { status: 404 })
    let body: BodyInit = bytes
    if (file === 'index.html') body = bytes.toString().replace('</head>', SKIN_LINK)
    if (file === 'app.mjs')
      body = `${bytes.toString()}\n${await readFile(join(base, 'temple-solver-drag.mjs'), 'utf8')}`
    if (file === SKIN) {
      const { vars, fontScale } = theme()
      const tokens = Object.entries(vars).map(([name, value]) => `${name}: ${value};`)
      const css = bytes.toString().replace(/(font(?:-size)?: )(\d+)px/g, `$1calc($2px * ${fontScale})`)
      body = `:root { ${tokens.join(' ')} }\n${css}`
    }
    return new Response(body, {
      headers: {
        'content-type': CONTENT_TYPES[extname(file)],
        'content-security-policy': CSP,
        'cache-control': 'no-store',
      },
    })
  })
}

// Room for the solver's full side-by-side layout (it goes compact under 800x760).
const WIDTH = 1240
const HEIGHT = 940

/** Centred on the game: the comfortable size, at least half its width, never wider or taller than it. */
export function templeAnchor(game: { width: number; height: number }): OverlayAnchor {
  const fracW = Math.min(0.96, Math.max(0.5, WIDTH / game.width))
  const fracH = Math.min(0.94, Math.max(0.8, HEIGHT / game.height))
  return { fracX: (1 - fracW) / 2, fracY: (1 - fracH) / 2, fracW, fracH }
}

let overlay: SecondaryOverlay | null = null

/** The open solver window, which reloads its page when the theme or font size changes. */
export const getTempleSolverWindow = (): BrowserWindow | null => overlay?.getWindow() ?? null

/** Registers the window and returns the toggle the radial menu, hotkeys and Extras tab share. */
export function registerTempleSolver(deps: {
  storedAnchor: () => OverlayAnchor | undefined
  onAnchorChanged: (anchor: OverlayAnchor) => void
  beforeShow: () => void
}): () => void {
  const solver = registerSecondaryOverlay({
    id: 'temple-solver',
    htmlEntry: 'temple-solver.html',
    // Esc closes the solver's own dialogs, so it must not also close the window.
    defaultUserPinned: true,
    defaultAnchor: () => templeAnchor(getGameBounds() ?? { width: 1920, height: 1080 }),
    storedAnchor: deps.storedAnchor,
    onAnchorChanged: deps.onAnchorChanged,
    onFirstShow: (win) => {
      // Without the game there is nothing to anchor to and the window would cover the screen.
      if (getGameBounds(win)) return
      const area = screen.getDisplayMatching(win.getBounds()).workArea
      const a = templeAnchor(area)
      win.setBounds({
        x: Math.round(area.x + a.fracX * area.width),
        y: Math.round(area.y + a.fracY * area.height),
        width: Math.round(a.fracW * area.width),
        height: Math.round(a.fracH * area.height),
      })
    },
  })
  overlay = solver
  const toggle = (): void => {
    if (!solver.isVisible()) deps.beforeShow()
    solver.toggle()
  }
  ipcMain.on('temple-solver:toggle', toggle)
  return toggle
}
