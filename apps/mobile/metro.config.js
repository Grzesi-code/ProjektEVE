const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Monorepo: watch the workspace so packages/* resolve, but never crawl native build dirs.
config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.join(projectRoot, 'node_modules'),
  path.join(workspaceRoot, 'node_modules'),
];
config.resolver.blockList = [
  /[\\/]packages[\\/]runtime[\\/]eve-runtime[\\/]android[\\/].*/,
  /[\\/]apps[\\/]mobile[\\/]android[\\/].*/,
  /[\\/]\.git[\\/].*/,
  /[\\/]docs[\\/].*/,
];

module.exports = config;
