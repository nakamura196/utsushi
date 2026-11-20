// Errors from the book view and the genetic editor carry a message key, so the screen can show them in the
// reader's language. The English `message` stays for logs and tests.

export interface ErrorText {
  /** Key under `BookErrors` in messages/{en,ja}.json. */
  key: string
  values?: Record<string, string | number>
}

type Translate = ((key: string, values?: Record<string, string | number>) => string) & { has: (key: string) => boolean }

/** The error as text for the screen: translated when it carries a known key, else its English message. */
export function errorText(error: unknown, t: Translate): string {
  const text = (error as { text?: ErrorText } | null)?.text
  if (text && t.has(text.key)) return t(text.key, text.values)
  return error instanceof Error ? error.message : String(error)
}
