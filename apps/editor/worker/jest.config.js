// Jest config for the API Worker. Node environment, no jsdom, and none of the
// app's global mocks (jest.setup.js replaces crypto / Request / Response).
const nextJest = require('next/jest')

module.exports = nextJest({ dir: require('path').join(__dirname, '..') })({
  rootDir: __dirname,
  testEnvironment: 'node',
  testMatch: ['<rootDir>/test/**/*.test.ts'],
})
