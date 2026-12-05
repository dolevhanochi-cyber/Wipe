const upstream = require('@expo/metro-config/build/babel-transformer');

module.exports.transform = async function transform(args) {
  if (args.filename.endsWith('.md')) {
    const src = `export default ${JSON.stringify(args.src)};\n`;
    return upstream.transform({ ...args, src });
  }
  return upstream.transform(args);
};

module.exports.getCacheKey = upstream.getCacheKey;
