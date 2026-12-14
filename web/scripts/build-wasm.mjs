import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const webDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(webDir, '..', '..');
const result = spawnSync('wasm-pack', [
  'build', '--release', '--target', 'web', '--out-dir', 'web/src/wasm/pkg', '--out-name', 'neon_core',
], { cwd: repoRoot, stdio: 'inherit' });

if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);
