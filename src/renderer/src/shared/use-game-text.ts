import { useEffect, useState } from 'react'
import { type CnText, makeCnText } from '@shared/cn/cn-text'
import { useCurrentLocale } from './locale'

const AS_IS: CnText = { mod: (s) => s, name: (s) => s }
let loaded: CnText | null = null
let loading: Promise<CnText> | null = null

/** The Chinese data is only fetched once someone picks Chinese menus. */
function loadCn(): Promise<CnText> {
  loading ??= import('@shared/data/cn/cn-data.json').then((d) => {
    loaded = makeCnText(d.default)
    return loaded
  })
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
