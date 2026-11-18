import { base64ToUtf8, utf8ToBase64 } from '@/lib/base64'

describe('base64 helpers (no Buffer)', () => {
  const text = '<TEI>東洋文庫 漢籍 𠮷 — ok</TEI>\n'

  it('round-trips UTF-8, including characters outside the BMP', () => {
    expect(base64ToUtf8(utf8ToBase64(text))).toBe(text)
  })

  it('decodes GitHub-style base64 with line breaks', () => {
    const b64 = utf8ToBase64(text.repeat(20))
    const wrapped = b64.match(/.{1,60}/g)!.join('\n') + '\n'
    expect(base64ToUtf8(wrapped)).toBe(text.repeat(20))
  })

  it('matches Node Buffer output', () => {
    expect(utf8ToBase64(text)).toBe(Buffer.from(text, 'utf8').toString('base64'))
  })
})
