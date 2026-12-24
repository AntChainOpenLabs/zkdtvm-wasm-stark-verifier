import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const wasmNode = require(path.join(root, 'pkg-node/dt_wasm_verifier.js'));
const wasmWeb = await import(path.join(root, 'pkg-web/dt_wasm_verifier.js'));

const sample = require('../web/samples/source.json');
for (const pkg of ['.', 'pkg-node', 'pkg-web']) {
  assert.equal('v' + require(path.join(root, pkg, 'package.json')).version, sample.version);
}
const proofPath = path.join(root, 'web/samples', `block_${sample.block}.seal`);
const vkPath = path.join(root, 'zkdtvm_vks', sample.version, 'vk.bin');
const wasmPath = path.join(root, 'pkg-web/dt_wasm_verifier_bg.wasm');

const proof = fs.readFileSync(proofPath);
const vk = fs.readFileSync(vkPath);
const wasmBytes = fs.readFileSync(wasmPath);

for (const [file, bytes] of [[proofPath, proof], [vkPath, vk], [wasmPath, wasmBytes]]) {
  const expected = sample.files[path.basename(file)];
  assert.equal(bytes.length, expected.bytes, file);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected.sha256, file);
}
assert.equal('0x' + vk.toString('hex'), sample.verifier_id);

// Confirm the shipped WASM core binary has zero external imports.
const compiled = new WebAssembly.Module(wasmBytes);
assert.equal(WebAssembly.Module.imports(compiled).length, 0, 'WASM module must have zero imports');
assert.deepEqual(
  wasmBytes,
  fs.readFileSync(path.join(root, 'pkg-node/dt_wasm_verifier_bg.wasm')),
  'pkg-web and pkg-node WASM binaries must be identical',
);
assert.equal(vk.length, 32);

// Initialize both Node (CJS) and Web (ESM via initSync) wrappers.
wasmNode.initVerifierRuntime();
wasmWeb.initSync(wasmBytes);
wasmWeb.initVerifierRuntime();

let passed = 0;

function valid(api) {
  api.verifyCompressedBytes(proof, vk);
  assert.equal(api.verifyCompressedOk(proof, vk), true);
  const info = api.verifySeal(proof, vk);
  assert.equal(info.modeName, sample.seal_mode);
  assert.equal(info.outputHashName, sample.output_hash);
  assert.equal(info.exitCode, 0);
  assert.equal(Buffer.from(info.outputDigest).toString('hex'), sample.output_digest);
  assert.equal(Buffer.from(info.elfSha256).toString('hex'), sample.program_identity);
}

function rejects(name, p, k = vk, expectedPattern = /DTV_/) {
  for (const [label, api] of [['node', wasmNode], ['web', wasmWeb]]) {
    assert.throws(
      () => api.verifyCompressedBytes(p, k),
      (error) => {
        assert.ok(
          !(error instanceof WebAssembly.RuntimeError),
          `${label}:${name} must reject without trapping WASM`,
        );
        assert.match(String(error), expectedPattern);
        return true;
      },
      `${label}:${name}`,
    );
    assert.equal(api.verifyCompressedOk(p, k), false, `${label}:${name}`);
    valid(api);
  }
  passed += 1;
}

valid(wasmNode);
valid(wasmWeb);

// Truncation and framing boundaries.
for (const size of [0, 1, 8, 12, 43, 44, 256, proof.length - 1]) {
  rejects(`truncation-${size}`, proof.subarray(0, size));
}
rejects('trailing-proof', Buffer.concat([proof, Buffer.from([0])]));
rejects('trailing-vk', proof, Buffer.concat([vk, Buffer.from([0])]), /DTV_VK_FORMAT/);
rejects('short-vk', proof, vk.subarray(0, 31), /DTV_VK_FORMAT/);
rejects('empty-vk', proof, new Uint8Array(0), /DTV_VK_FORMAT/);
rejects('oversize-proof', new Uint8Array(300_001), vk, /DTV_INPUT_TOO_LARGE/);
rejects('oversize-vk', proof, new Uint8Array(1024 * 1024 + 1), /DTV_INPUT_TOO_LARGE/);

// Receipt envelope rejected by verifyCompressedBytes.
const fakeReceipt = Buffer.concat([Buffer.from('DT_RCPT\0'), proof]);
rejects('receipt-rejected', fakeReceipt, vk, /DTV_PROOF_FORMAT/);

// Header and cryptographic tampering.
const wrongMagic = Buffer.from(proof);
wrongMagic[0] ^= 1;
rejects('wrong-magic', wrongMagic);

const wrongVersion = Buffer.from(proof);
wrongVersion.writeUInt16LE(1, 8);
rejects('wrong-version', wrongVersion);

const wrongMode = Buffer.from(proof);
wrongMode[10] = 9;
rejects('wrong-mode', wrongMode);

const wrongElf = Buffer.from(proof);
wrongElf[12] ^= 1;
rejects('wrong-elf', wrongElf, vk, /DTV_SEAL_KEY_MISMATCH/);

const wrongVk = Buffer.from(vk);
wrongVk[0] ^= 1;
rejects('wrong-vk', proof, wrongVk, /DTV_SEAL_KEY_MISMATCH/);

const tamperedMid = Buffer.from(proof);
tamperedMid[Math.floor(proof.length / 2)] ^= 0x80;
rejects('tampered-body', tamperedMid);

const tamperedEnd = Buffer.from(proof);
tamperedEnd[proof.length - 1] ^= 0x01;
rejects('tampered-tail', tamperedEnd);

// Subarray views with non-zero byteOffset must also work cleanly.
const paddedProof = Buffer.concat([Buffer.from([0xaa, 0xbb, 0xcc]), proof, Buffer.from([0xdd])]);
const paddedVk = Buffer.concat([Buffer.from([0x11, 0x22]), vk, Buffer.from([0x33])]);
const subProof = paddedProof.subarray(3, 3 + proof.length);
const subVk = paddedVk.subarray(2, 2 + vk.length);
wasmNode.verifyCompressedBytes(subProof, subVk);
wasmWeb.verifyCompressedBytes(subProof, subVk);

console.log(`PASS ${passed} negative cases across node+web wrappers; valid runtime reused after every rejection`);
