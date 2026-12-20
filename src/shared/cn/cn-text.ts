// English game text (mod lines, item names) in the official Simplified Chinese wording, from
// src/shared/data/cn/cn-data.json. Text with no known wording comes back unchanged.

interface CnData {
  items: Record<string, string>
  stats: (string | number)[][]
}

export interface CnText {
  mod(en: string): string
  name(en: string): string
}

/** A value as English prints it: "64", "+64", "64(40-60)", a bare tier range "(120-139)", or "#". */
const VALUE = String.raw`([+-]?\d+(?:\.\d+)?(?:\([+-]?[\d.]+-[+-]?[\d.]+\))?|\([+-]?[\d.]+-[+-]?[\d.]+\)|[+-]?#)`
const NOTE = / \((?:augmented|rune|fire|cold|lightning|chaos|crafted|desecrated|implicit)\)$/

export function makeCnText(data: CnData): CnText {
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
  const patterns = [...shown.keys()].map((en) => ({
    en,
    re: new RegExp(`^${en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/#/g, VALUE)}$`),
  }))
  const cache = new Map<string, string>()

  const fill = (zh: string, values: string[]): string => {
    let i = 0
    // Chinese puts a space before a roll's range: "64 (40-60)".
    return zh.replace(/#/g, () => (values[i++] ?? '#').replace(/^([+-]?[\d.]+)\(/, '$1 ('))
  }

  function translate(line: string): string {
    const note = line.match(NOTE)?.[0] ?? ''
    const body = note ? line.slice(0, -note.length) : line
    for (const { en, re } of patterns) {
      const m = re.exec(body)
      if (m?.length === en.split('#').length) return fill(shown.get(en)!.plain ?? en, m.slice(1)) + note
    }
    // The data lists only "increased"/"more"; "reduced"/"less" lines use the negated wording.
    const positive = body.replace(/\breduced\b/, 'increased').replace(/\bless\b/, 'more')
    if (positive !== body) {
      for (const { en, re } of patterns) {
        const zh = shown.get(en)!.negated
        const m = zh ? re.exec(positive) : null
        if (zh && m?.length === en.split('#').length) return fill(zh, m.slice(1)) + note
      }
    }
    return line
  }

  return {
    mod(en) {
      let zh = cache.get(en)
      if (zh === undefined) {
        // A two-line mod is shown as one string joined with " / " or "\n".
        zh = en
          .split(/\n| \/ /)
          .map(translate)
          .join(en.includes('\n') ? '\n' : ' / ')
        cache.set(en, zh)
      }
      return zh
    },
    name: (en) => names.get(en) ?? en,
  }
}
