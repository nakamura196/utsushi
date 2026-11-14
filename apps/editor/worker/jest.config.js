// Jest config for the API Worker. Node environment, no jsdom, and none of the
// app's global mocks (jest.setup.js replaces crypto / Request / Response).
const nextJest = require('next/jest')

// Octokit and its dependencies ship as ES modules only; let SWC compile them.
const ESM = ['@octokit', 'universal-user-agent', 'before-after-hook', 'fast-content-type-parse', 'toad-cache', 'json-with-bigint']
  .map((p) => p.replace('/', '\\/'))
  .join('|')

const build = nextJest({ dir: require('path').join(__dirname, '..') })({
  rootDir: __dirname,
  testEnvironment: 'node',
  testMatch: ['<rootDir>/test/**/*.test.ts'],
  // For tests that drive the browser-side save code (lib/github-routes.ts).
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/../$1' },
})

module.exports = async () => {
  const config = await build()
  // next/jest puts its own node_modules ignore rules first; replace them.
  config.transformIgnorePatterns = [`/node_modules/(?!\\.pnpm)(?!(${ESM})(/|\\+))`, `/node_modules/\\.pnpm/(?!(${ESM.replace(/\\\//g, '\\+')})[+@])`]
  return config
}
