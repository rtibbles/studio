// Babel config for Jest — extends the project config with import.meta support.
// import.meta.url is used in pipeline/index.js for Worker instantiation.
// In Jest/jsdom there are no real Workers, so we replace import.meta with
// a stub object. The pipeline's _initWorkers try/catch handles the failure.

const base = require('kolibri-build/babel.config');

/** Inline plugin: replaces `import.meta` with `{ url: '' }` */
function importMetaPlugin() {
  return {
    visitor: {
      MetaProperty(path) {
        path.replaceWithSourceString("({ url: '' })");
      },
    },
  };
}

module.exports = {
  ...base,
  plugins: [...(base.plugins || []), importMetaPlugin],
};
