// A line of its own that looks like a picture but points to a video becomes a player.

import { render, screen } from '@testing-library/react'
import { TopicBody } from '@/src/pages/Docs'

it('shows a YouTube line as an embedded player, between the text around it', () => {
  const { container } = render(<TopicBody content={'Before\n\n![How to use it](https://youtu.be/abc_DEF-123)\n\nAfter'} />)
  const frame = screen.getByTitle('How to use it')
  expect(frame.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/abc_DEF-123')
  // Without a referrer YouTube answers with error 153 instead of the video.
  expect(frame.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin')
  // The Markdown renderer is a stub here: it keeps its text in the `content` attribute.
  const parts = [...container.children].map((e) => e.getAttribute('content')?.trim() ?? e.tagName)
  expect(parts).toEqual(['Before', 'IFRAME', 'After'])
  expect(container.querySelector('img')).toBeNull()
})

it('still plays a local file in a video element', () => {
  render(<TopicBody content="![The steps](/guide/x/demo.mp4)" />)
  expect(screen.getByLabelText('The steps').getAttribute('src')).toBe('/guide/x/demo.mp4')
})

it('leaves any other address alone', () => {
  const { container } = render(<TopicBody content="![Elsewhere](https://example.org/abc_DEF-123)" />)
  expect(container.querySelector('iframe')).toBeNull()
})
