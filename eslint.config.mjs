import js from '@eslint/js';
import globals from 'globals';
import hooks from 'eslint-plugin-react-hooks';

export default [
  { ignores: ['**/node_modules/**', '**/dist/**', '**/dist-ssr/**', '**/.expo/**'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } }, globals: globals.node },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-var': 'error',
      'prefer-const': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-eval': 'error',
    },
  },
  {
    files: ['apps/web/src/**', 'apps/mobile/src/**', 'apps/mobile/App.js'],
    plugins: { 'react-hooks': hooks },
    languageOptions: { globals: { ...globals.browser, __SITE_URL__: 'readonly', process: 'readonly', require: 'readonly' } },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error' },
  },
  // Personal details must not reach the server logs. Use utils/logger.js, which removes them.
  { files: ['apps/api/src/**'], ignores: ['apps/api/src/seo/crawl.js', 'apps/api/src/config/env.js', 'apps/api/src/utils/logger.js', 'apps/api/src/utils/mailer.js'], rules: { 'no-console': 'error' } },
];
