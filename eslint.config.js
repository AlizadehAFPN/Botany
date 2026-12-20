// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // server/ is a Cloudflare Worker and panel/ a Next.js app, each with its own tsconfig and lint.
    ignores: ['dist/*', 'src/catalog/generated/*', 'server/*', 'panel/*'],
  },
]);
