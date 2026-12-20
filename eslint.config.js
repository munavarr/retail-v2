const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier');

module.exports = defineConfig([
  globalIgnores([
    '.expo/**',
    '.cache/**',
    '.pnpm-store/**',
    'build/**',
    'dist/**',
    'web-build/**',
    'coverage/**',
    'android/**',
    'ios/**',
    'expo-env.d.ts',
  ]),
  expoConfig,
  prettierConfig,
]);
