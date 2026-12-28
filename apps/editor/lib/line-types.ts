import type { TEIDocument } from '@/types/tei'

/** One value of `lb/@type` the document's header lists, with the `@subtype` values it allows. */
export interface LineType {
  type: string
  label: string
  subtypes: { subtype: string; label: string }[]
}

export type TypeProblem = 'type' | 'subtype'

const VALUE = /^\s*(type|subtype)\s*=\s*"([^"]*)"\s*[:：]?\s*([\s\S]*)$/

/* eslint-disable @typescript-eslint/no-explicit-any */
const list = (v: any): any[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v])
const textOf = (v: any): string => (typeof v === 'string' ? v : typeof v?._ === 'string' ? v._ : '')

function valueOf(category: any, attribute: 'type' | 'subtype') {
  const m = VALUE.exec(textOf(list(category?.catDesc)[0]))
  return m && m[1] === attribute ? { value: m[2], label: m[3].trim() } : null
}

/** The line types listed in the header (`taxonomy[@xml:id="lb-types"]`); empty when there is no list. */
export function lineTypesOf(header: TEIDocument['originalHeader']): LineType[] {
  const taxonomies = list((header as any)?.encodingDesc)
    .flatMap((e) => list(e?.classDecl))
    .flatMap((c) => list(c?.taxonomy))
  const taxonomy = taxonomies.find((x) => x?.$?.['xml:id'] === 'lb-types')
  return list(taxonomy?.category).flatMap((c) => {
    const type = valueOf(c, 'type')
    if (!type) return []
    return [
      {
        type: type.value,
        label: type.label,
        subtypes: list(c.category).flatMap((s) => {
          const sub = valueOf(s, 'subtype')
          return sub ? [{ subtype: sub.value, label: sub.label }] : []
        }),
      },
    ]
  })
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** What the list does not know about a value; null when it is fine or there is no list to check against. */
export function typeProblem(types: readonly LineType[], type: string, subtype: string | undefined): TypeProblem | null {
  if (types.length === 0) return null
  const known = types.find((x) => x.type === type)
  if (!known) return 'type'
  return !subtype || known.subtypes.some((s) => s.subtype === subtype) ? null : 'subtype'
}

/** "line／dharani" or "line / dharani", pasted into one field; null when it is a single value. */
export function splitTypePair(text: string): { type: string; subtype: string } | null {
  const parts = text.split(/[/／]/).map((s) => s.trim())
  return parts.length === 2 && parts[0] ? { type: parts[0], subtype: parts[1] } : null
}
