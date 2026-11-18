const nextJest = require('next/jest')

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files in your test environment
  dir: './',
})

// Add any custom config to be passed to Jest
const customJestConfig = {
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testEnvironment: 'jest-environment-jsdom',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
    '^@/components/ui/LanguageSwitcher$': '<rootDir>/__mocks__/components/ui/LanguageSwitcher',
    '^next/server$': '<rootDir>/__mocks__/next/server',
    '^lucide-react$': '<rootDir>/__mocks__/lucide-react',
    '^next-intl$': '<rootDir>/__mocks__/next-intl',
    // Until the move to Vitest (Stage 2): the app now imports use-intl.
    '^use-intl$': '<rootDir>/__mocks__/next-intl',
    '^@nakamura196/ndl-koten-ocr-web$':
      '<rootDir>/__mocks__/@nakamura196/ndl-koten-ocr-web',
    '^tesseract.js$': '<rootDir>/__mocks__/tesseract.js',
    '^@nakamura196/react-ui$': '<rootDir>/__mocks__/@nakamura196/react-ui',
  },
  globals: {
    'ts-jest': {
      tsconfig: 'tsconfig.test.json'
    }
  },
  testMatch: [
    '**/__tests__/**/*.(test|spec).(js|jsx|ts|tsx)',
    '**/*.(test|spec).(js|jsx|ts|tsx)'
  ],
  // Playwright specs under e2e/ run with their own runner, not Jest.
  // The API Worker has its own config (worker/jest.config.js, Node environment).
  testPathIgnorePatterns: ['<rootDir>/node_modules/', '<rootDir>/e2e/', '<rootDir>/worker/'],
  collectCoverageFrom: [
    'app/**/*.{js,jsx,ts,tsx}',
    'lib/**/*.{js,jsx,ts,tsx}',
    '!**/*.d.ts',
    '!**/node_modules/**',
  ],
  transformIgnorePatterns: [
    'node_modules/(?!(next-intl|use-intl)/)',
  ],
}

// createJestConfig is exported this way to ensure that next/jest can load the Next.js config which is async
module.exports = createJestConfig(customJestConfig)