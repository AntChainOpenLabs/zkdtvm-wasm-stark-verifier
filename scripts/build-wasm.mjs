import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const upstream = 'https://github.com/AntChainOpenLabs/zkDTVM.git';
const tag = 'v1.0.0-alpha';
const revision = 'c2d425aca312207d334a6f556715667d36784931';
const target = 'wasm32-unknown-unknown';
const checkout = mkdtempSync(join(tmpdir(), 'zkdtvm-wasm-'));

try {
  execFileSync('git', ['clone', '--depth', '1', '--branch', tag, upstream, checkout], { stdio: 'inherit' });
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: checkout, encoding: 'utf8' }).trim();
  if (head !== revision) throw new Error(`Expected zkDTVM ${revision}, got ${head}`);

  const output = join(root, 'target');
  execFileSync('cargo', [
    '+1.94.0', 'build', '--locked', '--profile', 'wasm-release', '--target', target,
    '--package', 'zkdtvm-verifier-wasm', '--target-dir', output,
  ], { cwd: checkout, stdio: 'inherit' });

  const wasm = join(output, target, 'wasm-release', 'zkdtvm_verifier_wasm.wasm');
  for (const pkg of ['pkg-node', 'pkg-web']) {
    copyFileSync(wasm, join(root, pkg, 'dt_wasm_verifier_bg.wasm'));
  }
} finally {
  rmSync(checkout, { recursive: true, force: true });
}
