const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
if (!config.resolver.sourceExts.includes('md')) {
  config.resolver.sourceExts.push('md');
}
config.transformer.babelTransformerPath = require.resolve('./metro.md-transformer.js');

module.exports = config;
