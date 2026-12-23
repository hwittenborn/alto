const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Kysely's loader for migrations in a folder imports files by name, which
// Hermes can't even parse. Alto's migrations are part of the bundle.
config.resolver.resolveRequest = (context, moduleName, platform) =>
  moduleName === './file-migration-provider.js'
    ? { type: 'empty' }
    : context.resolveRequest(context, moduleName, platform);

module.exports = config;
