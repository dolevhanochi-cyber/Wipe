// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'coverage/*', 'node_modules/*', '.expo/*'],
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx', 'src/test/**/*.js'],
    languageOptions: {
      globals: {
        jest: 'readonly',
        require: 'readonly',
      },
    },
  },
]);
