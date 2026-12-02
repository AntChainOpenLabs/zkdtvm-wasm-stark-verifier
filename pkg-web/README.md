# zkdtvm-wasm-stark-verifier

Verify **zkDTVM** Seal proofs for [EthProofs](https://ethproofs.org/) directly in browsers and Node.js.

**Version `1.0.0-alpha` ships the same verifier as `1.0.0-preview` and adds the option to build the WASM target from the public zkDTVM source.**

## At a glance

- **Bundled zero-import WASM (`182,811 B`)**: Built from the `no_std + alloc` zkDTVM verifier with its Seal AIR catalog embedded — no `wasm-bindgen` runtime, no external JS imports, and zero npm dependencies.
- **Fast cold start**: ~20 ms cold start (`init()` + catalog warmup), ~30 ms per verification, ~8 MiB WASM linear memory.
- **Single 32-byte VK (`SealKey`)**: `vk.bin` is a 32-byte `SealKey` binding the protocol identity, guest ELF SHA-256, output hash algorithm, and all four terminal Seal modes (`Direct`, `Single`, `Pair`, `Multi`).
- **Browser & Node.js ready**: Drop-in ESM package (`pkg-web/`), CommonJS package (`pkg-node/`), and a ready-to-use Web Worker (`web/verify-worker.mjs`).

---

## Quick start

Requires Node.js 18+ (tested on Node.js 24). No `npm install` is needed.

### 1. Verify a sample proof in Node.js

```bash
# Verify the bundled Ethereum block sample proof (block 25248915)
node scripts/verify_node.mjs

# Or verify your own bare .seal file and 32-byte vk.bin
node scripts/verify_node.mjs path/to/proof.seal zkdtvm_vks/v1.0.0-alpha/vk.bin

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

The build fetches the pinned [zkDTVM release](https://github.com/AntChainOpenLabs/zkDTVM/tree/c2d425aca312207d334a6f556715667d36784931), compiles `zkdtvm-verifier-wasm` with its release profile and lockfile, and writes `dt_wasm_verifier_bg.wasm` to both `pkg-web/` and `pkg-node/`. The tests exercise both packages with the bundled Ethereum proof. The checksum in `web/samples/source.json` identifies the bundled WASM.

## EthProofs integration

zkDTVM submits Base64-encoded bare `.seal` bytes as `proof` and identifies the application verification key with `verifier_id` (`0x` followed by the 64 lowercase hex characters of the 32-byte `SealKey`).

### Step 1: Serve static assets

Deploy these three files from your static directory, preserving their paths:

```text
pkg-web/dt_wasm_verifier.js
pkg-web/dt_wasm_verifier_bg.wasm
zkdtvm_vks/v1.0.0-alpha/vk.bin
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
  const response = await fetch('/zkdtvm_vks/v1.0.0-alpha/vk.bin');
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

### Step 3: Offload to a Web Worker (Recommended for UIs)

Deploy [web/verify-worker.mjs](web/verify-worker.mjs) alongside `pkg-web/` to keep verification off the main thread:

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
const vk = fs.readFileSync('zkdtvm_vks/v1.0.0-alpha/vk.bin');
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
zkdtvm_vks/v1.0.0-alpha/    Trusted 32-byte SealKey (vk.bin)
web/                        Demo page, Web Worker, and sample block .seal proof
scripts/                    Node.js verification, negative test suite, and demo server
```

Sample checksums and metadata are recorded in [web/samples/source.json](web/samples/source.json).

## License

JavaScript/TypeScript bindings: [Apache-2.0](LICENSE).
