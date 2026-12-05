// Manual mock for @nakamura196/react-ui (design system).
//
// The real package ships source TS + CSS; in tests we only need trivial
// stand-ins and the buttonClass helper.
const React = require('react')

const buttonClass = (...parts) => parts.filter(Boolean).join(' ')
const proseClass = (...parts) => parts.filter(Boolean).join(' ')

const passthrough = (tag) => {
  const Comp = ({ children, ...props }) => React.createElement(tag, props, children)
  return Comp
}

// Small stand-ins for the page components that keep the text and links, so page tests can check them.
const h = React.createElement
const link = (L, target, extra = {}) =>
  target ? h(L || 'a', { href: target.href, ...extra }, target.label) : null

const PageTitle = ({ title, lead, meta, back, LinkComponent }) =>
  h('header', null, back && h('p', null, link(LinkComponent, back)), meta, h('h1', null, title), lead && h('p', null, lead))

const NewsList = ({ items, emptyText = '—', LinkComponent }) =>
  items.length === 0
    ? h('p', null, emptyText)
    : h(
        'ul',
        null,
        items.map((item, i) =>
          h(
            'li',
            { key: i },
            h('time', { dateTime: item.dateTime || item.date }, item.date),
            item.href ? h(LinkComponent || 'a', { href: item.href }, item.title) : item.title,
          ),
        ),
      )

const NewsArticle = ({ date, title, back, older, newer, LinkComponent, children }) =>
  h(
    'article',
    null,
    h(PageTitle, { title, back, LinkComponent, meta: h('time', { dateTime: date }, date) }),
    children,
    (older || newer) &&
      h('nav', null, link(LinkComponent, older, { rel: 'prev' }), link(LinkComponent, newer, { rel: 'next' })),
  )

const PageContainer = ({ children }) => h('div', null, children)

module.exports = {
  __esModule: true,
  buttonClass,
  proseClass,
  Button: passthrough('button'),
  Footer: passthrough('footer'),
  Header: passthrough('header'),
  ThemeToggle: passthrough('button'),
  LanguageSwitcher: passthrough('div'),
  News: passthrough('div'),
  SectionHeading: passthrough('h2'),
  VideoEmbed: passthrough('div'),
  Prose: passthrough('div'),
  MarkdownContent: passthrough('div'),
  PageContainer,
  PAGE_FRAME: 'container mx-auto px-4',
  PageToc: () => null,
  PageTitle,
  NewsList,
  NewsArticle,
}
