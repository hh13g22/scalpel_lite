import { type RefObject, useEffect, useState } from 'react'
import { type CnText, makeCnText } from '@shared/cn/cn-text'
import { useCurrentLocale } from './locale'

const AS_IS: CnText = { mod: (s) => s, name: (s) => s, text: (s) => s }
let loaded: CnText | null = null
let loading: Promise<CnText> | null = null

/** The Chinese data is only fetched once someone picks Chinese menus. */
function loadCn(): Promise<CnText> {
  loading ??= Promise.all([import('@shared/data/cn/cn-data.json'), import('@shared/data/cn/cn-ui.json')]).then(
    ([data, ui]) => {
      loaded = makeCnText(data.default, ui.default)
      return loaded
    },
  )
  return loading
}

/** Mod lines and item names in the menu language: the game's official Chinese when the menus are
 *  Chinese, otherwise unchanged. */
export function useGameText(): CnText {
  const zh = useCurrentLocale() === 'zh'
  const [, setReady] = useState(loaded !== null)
  useEffect(() => {
    if (zh && !loaded) void loadCn().then(() => setReady(true))
  }, [zh])
  return zh && loaded ? loaded : AS_IS
}

const TEXT_ATTRIBUTES = ['title', 'placeholder', 'aria-label']

/** Shows a plugin's own page in Chinese: plugins write English and have no translations, so what
 *  they put on the page is translated in place, now and as it changes. Unknown text is left alone. */
export function useTranslatedDom(ref: RefObject<HTMLElement>, mounted: unknown): void {
  const gameText = useGameText()
  useEffect(() => {
    const root = ref.current
    if (!root || gameText === AS_IS) return
    const translate = (s: string): string => {
      const en = s.trim()
      return /[A-Za-z]{2}/.test(en) ? s.replace(en, () => gameText.text(en)) : s
    }
    const visit = (node: Node): void => {
      if (node instanceof Text) {
        const zh = translate(node.data)
        if (zh !== node.data) node.data = zh
      } else if (node instanceof Element) {
        // An <option> without a value is identified by its text; <pre> is a log.
        if (node.matches('script, style, pre, option:not([value])')) return
        for (const name of TEXT_ATTRIBUTES) {
          const value = node.getAttribute(name)
          const zh = value && translate(value)
          if (zh && zh !== value) node.setAttribute(name, zh)
        }
        node.childNodes.forEach(visit)
      }
    }
    visit(root)
    const observer = new MutationObserver((changes) => {
      for (const c of changes) {
        if (c.type === 'childList') c.addedNodes.forEach(visit)
        else visit(c.target)
      }
    })
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: TEXT_ATTRIBUTES,
    })
    return () => observer.disconnect()
  }, [ref, gameText, mounted])
}
