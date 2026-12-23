// English game text (mod lines, item names) in the official Simplified Chinese wording, from
// src/shared/data/cn/cn-data.json. Text with no known wording comes back unchanged.

interface CnData {
  items: Record<string, string>
  stats: (string | number)[][]
}

export interface CnText {
  mod(en: string): string
  name(en: string): string
  /** Either: a mod line or app phrase, else an item name. */
  text(en: string): string
}

/** A value as English prints it: "64", "+64", "64(40-60)", a bare tier range "(120-139)", or "#". */
const VALUE = String.raw`([+-]?\d+(?:\.\d+)?(?:\([+-]?[\d.]+-[+-]?[\d.]+\))?|[+-]?\([+-]?[\d.]+-[+-]?[\d.]+\)|[+-]?#)`
const ANY_VALUE = new RegExp(VALUE, 'g')
/** The same mod whatever the sign of its values or the letter case. */
const keyOf = (en: string) => en.replace(/[+-]?#/g, '#').toLowerCase()
/** The same mod with one or several: "an additional Shrine", "2 additional Shrines". */
const countKeyOf = (en: string) =>
  keyOf(en.replace(/\ban additional\b/gi, '# additional').replace(/\b1\b/g, '#'))
    .replace(/ies\b/g, 'y')
    .replace(/e?s?\b/g, '')
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const NOTES: Record<string, string> = {
  augmented: '增幅',
  rune: '符文',
  fire: '火焰',
  cold: '冰霜',
  lightning: '闪电',
  chaos: '混沌',
  crafted: '工艺',
  desecrated: '渎灵',
  implicit: '基底',
  fractured: '分裂',
  '20 quality': '20 品质',
}
const NOTE = new RegExp(` \\((${Object.keys(NOTES).join('|')})\\)$`, 'i')

/** `ui`: English to Chinese phrases of the app itself, and mods the data lacks. In both, `#` is a
 *  value and `*` any text, translated on its own. */
export function makeCnText(data: CnData, ui: Record<string, string> = {}): CnText {
  const names = new Map<string, string>()
  for (const [zh, en] of Object.entries(data.items)) if (!names.has(en)) names.set(en, zh)

  // English pattern -> the Chinese wording to show, plain and negated ("reduced"/"less").
  const shown = new Map<string, { plain?: string; negated?: string }>()
  for (const [zh, en, negated, pick] of data.stats as [string, string, number, number][]) {
    const entry = shown.get(en) ?? {}
    if (negated) entry.negated ??= zh
    else if (pick || !entry.plain) entry.plain = zh
    shown.set(en, entry)
  }
  const wild: { re: RegExp; order: string[]; zh: string }[] = []
  for (const [en, zh] of Object.entries(ui)) {
    if (en.includes('*')) {
      const re = escape(en).replace(/#/g, VALUE).replace(/\\\*/g, '(.+?)')
      wild.push({ re: new RegExp(`^${re}$`, 'i'), order: en.match(/[#*]/g)!, zh })
    } else shown.set(en, { ...shown.get(en), plain: zh })
  }

  const byKey = new Map([...shown.keys()].map((en) => [keyOf(en), en]))
  const byCount = new Map([...shown].filter(([, s]) => s.plain).map(([en]) => [countKeyOf(en), en]))
  // Wordings with a fixed number: the key above replaces it like any other value.
  const patterns = [...shown.keys()]
    .filter((en) => /\d/.test(en))
    .map((en) => ({ en, re: new RegExp(`^${escape(en).replace(/#/g, VALUE)}$`) }))
  const cache = new Map<string, string>()

  const fill = (zh: string, values: string[]): string => {
    let i = 0
    // Chinese puts a space before a roll's range: "64 (40-60)".
    const spaced = (v: string | undefined) => (v ?? '#').replace(/^([+-]?[\d.]+)\(/, '$1 (')
    return zh
      .replace(/\{(\d+)\}/g, (_, n) => spaced(values[Number(n)]).replace(/#/g, '\0'))
      .replace(/([+-]?)#/g, (_, sign) => {
        // English says "an additional", Chinese "1 additional".
        const v = values.length ? spaced(values[i++]) : '1'
        return /^[+-]/.test(v) ? v : sign + v
      })
      .replace(/\0/g, '#')
  }

  /** The English pattern a line follows, with the line's values. */
  function find(body: string, usable: (en: string) => boolean): { en: string; values: string[] } | undefined {
    const values: string[] = []
    const key = body.replace(ANY_VALUE, (v) => {
      values.push(v)
      return '#'
    })
    const direct = byKey.get(keyOf(key))
    if (direct !== undefined && usable(direct)) return { en: direct, values }
    for (const { en, re } of patterns) {
      const m = usable(en) ? re.exec(body) : null
      if (m?.length === en.split('#').length) return { en, values: m.slice(1) }
    }
    const counted = byCount.get(countKeyOf(key))
    return counted !== undefined && usable(counted) ? { en: counted, values } : undefined
  }

  /** null: no known wording. */
  function translate(line: string): string | null {
    if (/[\u4e00-\u9fff]/.test(line)) return line
    const noted = NOTE.exec(line)
    const note = noted ? ` (${NOTES[noted[1].toLowerCase()]})` : ''
    const body = noted ? line.slice(0, noted.index) : line
    const hit = find(body, (en) => !!shown.get(en)!.plain)
    if (hit) return fill(shown.get(hit.en)!.plain!, hit.values) + note
    // The data lists only "increased"/"more"; "reduced"/"less" lines use the negated wording.
    const positive = body
      .replace(/\breduced\b/, 'increased')
      .replace(/\bless\b/, 'more')
      .replace(/\bslower\b/, 'faster')
    const opposite = positive === body ? undefined : find(positive, (en) => !!shown.get(en)!.negated)
    if (opposite) return fill(shown.get(opposite.en)!.negated!, opposite.values) + note
    for (const { re, order, zh } of wild) {
      const m = re.exec(body)
      if (!m) continue
      const values = m.slice(1).filter((_, i) => order[i] === '#')
      const words = m.slice(1).filter((_, i) => order[i] === '*')
      return fill(zh, values).replace(/\*/g, () => text(words.shift()!)) + note
    }
    return null
  }

  /** A line, or each line, " · " part or sentence of a longer text. */
  function mod(en: string): string {
    let zh = cache.get(en)
    if (zh === undefined) {
      // A two-line mod is shown as one string joined with " / " or "\n". Its wording can cover
      // both lines at once.
      const parts = en.split(/(\n| \/ | · )/)
      const joint = parts[1]
      const whole = translate(joint ? en.split(joint).join('\n') : en)
      if (whole !== null) zh = joint ? whole.replace(/\n/g, joint) : whole
      else if (joint) zh = parts.map((l, i) => (i % 2 ? l : mod(l))).join('')
      else {
        const sentences = en.split(/(?<=[.)]) (?=[A-Z])/)
        const done = sentences.map(translate)
        zh = sentences.length > 1 && done.every((s) => s !== null) ? done.join('') : en
      }
      cache.set(en, zh)
    }
    return zh
  }
  const name = (en: string) => names.get(en) ?? en
  function text(en: string): string {
    const zh = mod(en)
    return zh === en ? name(en) : zh
  }
  return { mod, name, text }
}
