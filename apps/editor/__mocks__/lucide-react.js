// Mock for lucide-react icons.
//
// Returns a stub component for *any* icon name so tests don't break when a
// component starts using a new icon. The stub renders nothing but accepts the
// usual props (className, etc.).
const Icon = () => null

module.exports = new Proxy(
  {},
  {
    get: (_target, prop) => {
      if (prop === '__esModule') return true
      if (typeof prop === 'symbol') return undefined
      return Icon
    },
  },
)
