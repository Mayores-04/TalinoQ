const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'web-build/*', '.expo/*'],
  },
  {
    rules: {
      'react/display-name': 'off',
    },
  },
  {
    files: ['app.config.js'],
    languageOptions: { globals: { __dirname: 'readonly' } },
  },
  {
    // These packages install their own dependencies in their own folders.
    files: ['cloudflare/**/*.js', 'functions/**/*.js', 'vitest.config.mjs'],
    rules: {
      'import/no-unresolved': 'off',
    },
  },
]);
