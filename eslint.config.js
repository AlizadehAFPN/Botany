// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // server/ is a Cloudflare Worker with its own tsconfig (see server/sync/README.md).
    ignores: ['dist/*', 'src/catalog/generated/*', 'server/*'],
  },
]);
