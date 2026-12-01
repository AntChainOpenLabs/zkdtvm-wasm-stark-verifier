import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

const defaultProof = path.join(root, 'web/samples/block_25248915.seal');
const defaultVk = path.join(root, 'zkdtvm_vks/v1.0.0-alpha/vk.bin');

const proofPath = process.argv[2] ?? defaultProof;
const vkPath = process.argv[3] ?? defaultVk;

const wasm = require(path.join(root, 'pkg-node', 'dt_wasm_verifier.js'));
const { initVerifierRuntime, verifyCompressedBytes, verifySeal } = wasm;

initVerifierRuntime();
for (const [inputPath, limit] of [[proofPath, 300_000], [vkPath, 1024 * 1024]]) {
  if (fs.statSync(inputPath).size > limit) {
    throw new Error(`DTV_INPUT_TOO_LARGE: ${inputPath} exceeds ${limit} bytes`);
  }
}
const proof = fs.readFileSync(proofPath);
const vk = fs.readFileSync(vkPath);
console.log('proof', proofPath, proof.length);
console.log('vk', vkPath, vk.length);

try {
  for (let round = 1; round <= 2; round += 1) {
    const t0 = performance.now();
    verifyCompressedBytes(proof, vk);
    const ms = (performance.now() - t0).toFixed(2);
    console.log(`verify #${round} OK (${ms} ms)`);
  }
  const info = verifySeal(proof, vk);
  console.log(
    `seal mode=${info.modeName} hash=${info.outputHashName} exit=${info.exitCode} elf=${Buffer.from(info.elfSha256).toString('hex')} output_digest=${Buffer.from(info.outputDigest).toString('hex')}`,
  );
} catch (err) {
  console.error('FAIL', err);
  process.exit(1);
}
