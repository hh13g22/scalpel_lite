import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import pkg from './package.json'

const resolveAlias = {
  '@shared': resolve(__dirname, 'src/shared'),
  '@main': resolve(__dirname, 'src/main'),
  '@renderer': resolve(__dirname, 'src/renderer/src'),
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ exclude: ['@scalpel/item-data'] })],
    resolve: { alias: resolveAlias },
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          // utilityProcess child hosting the SMTC natives; forked by
          // handlers/plugin-media.ts (WinRT must stay off the main thread).
          'media-host': resolve(__dirname, 'src/main/handlers/media-host.ts'),
        },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: resolveAlias },
  },
  renderer: {
    resolve: { alias: resolveAlias },
    plugins: [react()],
    // The renderer server also serves transparent, click-through game windows.
    // Keep hot reload and console errors without a full-screen panel over PoE.
    server: { hmr: { overlay: false } },
    define: {
      // What the app shows. pkg.version stays the upstream base: the update notice and plugin
      // compatibility compare against it.
      __APP_VERSION__: JSON.stringify(pkg.forkVersion),
    },
    build: {
      rollupOptions: {
        input: {
          overlay: resolve(__dirname, 'src/renderer/index.html'),
          app: resolve(__dirname, 'src/renderer/app.html'),
          cheatSheetsGrid: resolve(__dirname, 'src/renderer/cheat-sheets-grid.html'),
          cheatSheetPreview: resolve(__dirname, 'src/renderer/cheat-sheet-preview.html'),
          secondaryOverlayCanvas: resolve(__dirname, 'src/renderer/secondary-overlay-canvas.html'),
          regexRemote: resolve(__dirname, 'src/renderer/regex-remote.html'),
          pinnedZone: resolve(__dirname, 'src/renderer/pinned-zone.html'),
          pluginOverlay: resolve(__dirname, 'src/renderer/plugin-overlay.html'),
          pluginAnnotationOverlay: resolve(__dirname, 'src/renderer/plugin-annotation-overlay.html'),
          templeSolver: resolve(__dirname, 'src/renderer/temple-solver.html'),
          radialMenu: resolve(__dirname, 'src/renderer/radial-menu.html'),
        },
      },
    },
  },
})
