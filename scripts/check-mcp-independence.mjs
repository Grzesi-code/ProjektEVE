#!/usr/bin/env node
// EVE — MCP independence check (docs/MCP-INDEPENDENCE.md).
// Fails when core packages/app depend on MCP, when anything outside the adapter
// imports @opencode/client, or when the app reaches outside loopback hosting.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const errors = [];

const SKIP_DIRS = new Set([
  'node_modules', '.git', 'android', 'ios', 'dist', 'build', '.expo', 'coverage', '.gradle',
]);

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, files);
    else if (/\.(ts|tsx|js|jsx|mjs|cjs|json|kt|java|gradle|toml|ya?ml)$/.test(entry)) files.push(full);
  }
  return files;
}

const files = [
  ...walk(join(root, 'packages')),
  ...walk(join(root, 'apps')),
  join(root, 'package.json'),
];

const MCP_DEP = /@modelcontextprotocol\/|["']?mcp[-_]?sdk/i;
const FORBIDDEN_HOSTING = /eve[-_]?cloud|api\.eve\.(app|ai|dev)|telemetry\.eve/i;

for (const file of files) {
  const rel = relative(root, file).replaceAll('\\', '/');
  const text = readFileSync(file, 'utf8');

  // 1. No MCP dependencies anywhere in the product code.
  if (rel.endsWith('package.json') && rel !== 'package.json') {
    const pkg = JSON.parse(text);
    const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
    for (const dep of Object.keys(deps)) {
      if (dep.startsWith('@modelcontextprotocol/') || /^mcp[-_]/.test(dep)) {
        errors.push(`${rel}: MCP dependency "${dep}" is not allowed in 0.1`);
      }
    }
  }
  if (MCP_DEP.test(text) && rel !== 'scripts/check-mcp-independence.mjs') {
    errors.push(`${rel}: references MCP SDK — core must stay MCP-independent`);
  }

  // 2. Only packages/opencode-adapter may import @opencode/client.
  if (!rel.startsWith('packages/opencode-adapter/') && rel.endsWith('package.json') && rel !== 'package.json') {
    const pkg = JSON.parse(text);
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    if (deps['@opencode/client']) {
      errors.push(`${rel}: only packages/opencode-adapter may depend on @opencode/client`);
    }
  }
  if (!rel.startsWith('packages/opencode-adapter/') && /from\s+['"]@opencode\/client/.test(text)) {
    errors.push(`${rel}: imports @opencode/client outside packages/opencode-adapter`);
  }
  if (/@opencode\/client\/service/.test(text)) {
    errors.push(`${rel}: @opencode/client/service is Node-only and forbidden`);
  }

  // 3. No EVE hosting / telemetry endpoints.
  if (FORBIDDEN_HOSTING.test(text)) {
    errors.push(`${rel}: references forbidden EVE hosting/telemetry endpoint`);
  }
}

if (errors.length > 0) {
  console.error('MCP-independence check FAILED:\n' + errors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
console.log(`MCP-independence check OK (${files.length} files scanned)`);
