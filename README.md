# zkdtvm-wasm-stark-verifier

Verify **zkDTVM** Seal proofs for [EthProofs](https://ethproofs.org/) directly in browsers and Node.js.

**Version `1.1.0-alpha` targets [zkDTVM v1.1.0-alpha](https://github.com/AntChainOpenLabs/zkDTVM/tree/v1.1.0-alpha) and RV64IM guests.** Upgrade the JavaScript wrapper, WASM module and trusted application key together. For RV32 proofs, use the [1.0.0-alpha release](https://github.com/AntChainOpenLabs/zkdtvm-wasm-stark-verifier/tree/1.0.0-alpha) with its matching key.

## At a glance

- The **182,257-byte WASM module** embeds the Seal AIR catalog and has zero imports. It needs no npm dependencies.
- A **32-byte `SealKey`** binds the protocol identity, guest ELF SHA-256 and output hash algorithm across all four terminal modes (`Direct`, `Single`, `Pair`, `Multi`).
- The browser ESM package (`pkg-web/`), Node.js CommonJS package (`pkg-node/`) and Web Worker (`web/verify-worker.mjs`) share the same verifier core.

---

## Quick start

Requires Node.js 18+ (tested on Node.js 24). No `npm install` is needed.

### 1. Verify a sample proof in Node.js

```bash
# Verify the bundled Ethereum block sample proof (block 25248915)
node scripts/verify_node.mjs

# Or supply a bare Seal and the trusted 32-byte key for your application
node scripts/verify_node.mjs path/to/proof.seal path/to/vk.bin

# Run the full positive + negative verification test suite
npm test
```

### 2. Try the interactive browser demo

```bash
npm run demo
```

Open `http://127.0.0.1:8788/`, click **Load sample**, then click **Verify**.

---

## Build the WASM target from source

From the verifier repository root, run the following commands with Git, Node.js 18+ and rustup installed.

```bash
rustup toolchain install 1.94.0 --profile minimal
rustup target add wasm32-unknown-unknown --toolchain 1.94.0
npm run build
npm test
```

The build fetches `v1.1.0-alpha`, checks the tag against the [pinned zkDTVM revision](https://github.com/AntChainOpenLabs/zkDTVM/tree/7989c8eeabdb0327d0a98395198b8ef7253310ad) and compiles `zkdtvm-verifier-wasm` with the `wasm-release` profile and locked dependencies. It writes `dt_wasm_verifier_bg.wasm` to both packages. The tests check the files against [the sample manifest](https://github.com/AntChainOpenLabs/zkdtvm-wasm-stark-verifier/blob/1.1.0-alpha/web/samples/source.json) and verify the same Ethereum proof in both packages.

## EthProofs integration

EthProofs uses Base64-encoded bare `.seal` bytes as `proof`. The `verifier_id` is `0x` followed by the 64 lowercase hex characters of the trusted `SealKey`.

The bundled key belongs to the RV64 Ethereum application used for the block 25248915 sample. Pin the expected key independently for your application. A different guest ELF or output hash requires a different key, even with the same verifier version.

### Step 1: Serve static assets

Deploy these three files from your static directory, preserving their paths:

```text
pkg-web/dt_wasm_verifier.js
pkg-web/dt_wasm_verifier_bg.wasm
zkdtvm_vks/v1.1.0-alpha/vk.bin
```

> Serve `.wasm` with `Content-Type: application/wasm` so browsers use streaming compilation (`WebAssembly.instantiateStreaming`).

### Step 2: Initialize once and verify proofs (Browser / ESM)

Load the WASM binary and trusted 32-byte `vk.bin` once, then reuse the initialized runtime for every subsequent proof:

```js
import init, {
  initVerifierRuntime,
  verifyCompressedBytes,
} from '/pkg-web/dt_wasm_verifier.js';

const ready = (async () => {
  await init();
  initVerifierRuntime();
  const response = await fetch('/zkdtvm_vks/v1.1.0-alpha/vk.bin');
  if (!response.ok) throw new Error(`VK download failed: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
})();

export async function verifyEthproofsProof(proofBase64) {
  const vk = await ready;
  const proof = Uint8Array.from(atob(proofBase64), c => c.charCodeAt(0));
  verifyCompressedBytes(proof, vk);
}
```

- A **resolved** call means verification succeeded.
- A **rejected** call (error message prefixed with `DTV_`) means verification failed or the input was malformed.
- Pass only bare `.seal` bytes to `verifyCompressedBytes` — do not pass a receipt envelope or a proof hash.
- To check a specific block, pass the independently obtained RLP-encoded block header to `verifySeal(proof, vk, expectedHeader)`. For the sample, `output_digest` is the SHA-256 of the header and `block_hash` is its Ethereum block hash.

### Step 3: Offload to a Web Worker (Recommended for UIs)

Deploy [web/verify-worker.mjs](https://github.com/AntChainOpenLabs/zkdtvm-wasm-stark-verifier/blob/1.1.0-alpha/web/verify-worker.mjs) alongside `pkg-web/` to keep verification off the main thread:

```js
const worker = new Worker('/web/verify-worker.mjs', { type: 'module' });
worker.onmessage = ({ data }) => {
  if (data.type === 'result') console.log(data.id, data.ok, data.error);
};

// Keep the worker alive to reuse the warmed verifier across requests.
worker.postMessage({ type: 'verify', id: 'proof-1', proof: proofBytes, vk: vkBytes });
```

### Node.js (CommonJS)

```js
const fs = require('fs');
const {
  initVerifierRuntime,
  verifyCompressedBytes,
} = require('./pkg-node/dt_wasm_verifier.js');

initVerifierRuntime();

const proof = fs.readFileSync('web/samples/block_25248915.seal');
const vk = fs.readFileSync('zkdtvm_vks/v1.1.0-alpha/vk.bin');
verifyCompressedBytes(proof, vk);
```

---

## API reference

| Function | Package | Behavior |
| --- | --- | --- |
| `await init(moduleOrPath?)` | `pkg-web` | Loads and instantiates `dt_wasm_verifier_bg.wasm`. Must be called once before verifying in browsers. (`initSync(bytes)` is also available.) |
| `initVerifierRuntime()` | `pkg-web`, `pkg-node` | Decompresses and caches the embedded Seal AIR catalog for reuse. Idempotent; throws on failure. |
| `verifyCompressedBytes(proof, vk)` | `pkg-web`, `pkg-node` | Verifies a bare `.seal` (`<= 300,000 B`) against a 32-byte `SealKey`. Returns `undefined` on success; throws `Error("DTV_...")` on failure. |
| `verifyCompressedOk(proof, vk)` | `pkg-web`, `pkg-node` | Same check as `verifyCompressedBytes`, returning `true` or `false` without throwing. |
| `verifySeal(proof, vk, publicBytes?)` | `pkg-web`, `pkg-node` | Verifies a bare `.seal` or `.receipt` (and optional public output bytes), returning `{ mode, modeName, outputHash, outputHashName, exitCode, outputDigest, elfSha256 }`. |

All byte arguments must be `Uint8Array` (Node `Buffer` is accepted).

---

## Repository layout

```text
pkg-web/                    Browser ESM wrapper + precompiled zero-import .wasm
pkg-node/                   Node.js CommonJS wrapper + precompiled zero-import .wasm
zkdtvm_vks/v1.1.0-alpha/    Trusted 32-byte SealKey (vk.bin)
web/                        Demo page, Web Worker, and sample block .seal proof
scripts/                    Node.js verification, negative test suite, and demo server
```

The sample was generated with [an earlier RV64 revision](https://github.com/AntChainOpenLabs/zkDTVM/commit/9e7e94b7195b1e6ea64f3c67c804dd403c4759b9) and verified with zkDTVM `v1.1.0-alpha`. Both revisions and the file checksums are recorded in [web/samples/source.json](https://github.com/AntChainOpenLabs/zkdtvm-wasm-stark-verifier/blob/1.1.0-alpha/web/samples/source.json).

## License

The JavaScript and TypeScript bindings are licensed under [Apache-2.0](LICENSE). The WASM module is built from [zkDTVM’s verifier crate](https://github.com/AntChainOpenLabs/zkDTVM/tree/v1.1.0-alpha/crates/verifier/wasm).
