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
}
