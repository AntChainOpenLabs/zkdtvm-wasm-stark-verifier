/* @ts-self-types="./dt_wasm_verifier.d.ts" */

const SEAL_KEY_BYTES = 32;
const MAX_SEAL_BYTES = 300_000;
const MAX_RECEIPT_BYTES = 4 * 1024 * 1024;
const MAX_PUBLIC_BYTES = 4 * 1024 * 1024;
const MAX_VK_BYTES = 1024 * 1024;
const RESULT_BYTES = 70;
const RECEIPT_MAGIC = [0x44, 0x54, 0x5f, 0x52, 0x43, 0x50, 0x54, 0x00]; // "DT_RCPT\0"
const SEAL_MODES = ['direct', 'single', 'pair', 'multi'];
const OUTPUT_HASHES = ['sha256', 'blake3'];

let wasmModule;
let wasmInstance;
let wasm;
let runtimeReady = false;

function isUint8Array(value) {
    return (
        value instanceof Uint8Array ||
        Object.prototype.toString.call(value) === '[object Uint8Array]'
    );
}

function isReceipt(bytes) {
    if (bytes.byteLength < RECEIPT_MAGIC.length) return false;
    for (let i = 0; i < RECEIPT_MAGIC.length; i += 1) {
        if (bytes[i] !== RECEIPT_MAGIC[i]) return false;
    }
    return true;
}

function errorFromCode(code) {
    switch (code) {
        case 1:
            return 'DTV_INVALID_INPUT: invalid input or WASM allocation failed';
        case 2:
            return 'DTV_SEAL_KEY_MISMATCH: Seal key does not match the proof';
        case 3:
            return 'DTV_PUBLIC_OUTPUT_MISMATCH: public output does not match the proof';
        case 4:
            return 'DTV_RECEIPT_FORMAT: invalid Seal receipt';
        case 5:
            return 'DTV_CATALOG: invalid embedded Seal AIR catalog';
        case 6:
            return 'DTV_PROOF_INVALID: invalid Seal proof';
        case 7:
            return 'DTV_NONZERO_EXIT: guest exited with nonzero code';
        default:
            return `DTV_VERIFY_ERROR: verification failed with code ${code}`;
    }
}

function requireWasm() {
    if (wasm === undefined) {
        throw new Error('DTV_NOT_INITIALIZED: call init() before using the verifier');
    }
    return wasm;
}

function validateVk(vk) {
    if (!isUint8Array(vk)) {
        throw new Error('DTV_INVALID_INPUT: vk_bytes must be a Uint8Array');
    }
    if (vk.byteLength > MAX_VK_BYTES) {
        throw new Error(`DTV_INPUT_TOO_LARGE: VK exceeds ${MAX_VK_BYTES} bytes`);
    }
    if (vk.byteLength !== SEAL_KEY_BYTES) {
        throw new Error(
            `DTV_VK_FORMAT: expected ${SEAL_KEY_BYTES}-byte SealKey, got ${vk.byteLength} bytes`,
        );
    }
}

function runVerify(proof, vk, publicBytes, allowReceipt) {
    const exports = requireWasm();
    if (!isUint8Array(proof)) {
        throw new Error('DTV_INVALID_INPUT: proof_bytes must be a Uint8Array');
    }
    validateVk(vk);
    if (proof.byteLength === 0) {
        throw new Error('DTV_INVALID_INPUT: proof must not be empty');
    }
    const receipt = isReceipt(proof);
    if (receipt && !allowReceipt) {
        throw new Error('DTV_PROOF_FORMAT: expected bare Seal bytes, got a receipt envelope');
    }
    const maxProof = receipt ? MAX_RECEIPT_BYTES : MAX_SEAL_BYTES;
    if (proof.byteLength > maxProof) {
        throw new Error(`DTV_INPUT_TOO_LARGE: proof exceeds ${maxProof} bytes`);
    }

    const hasPublic = publicBytes !== undefined && publicBytes !== null;
    if (hasPublic) {
        if (!isUint8Array(publicBytes)) {
            throw new Error('DTV_INVALID_INPUT: public_bytes must be a Uint8Array');
        }
        if (publicBytes.byteLength > MAX_PUBLIC_BYTES) {
            throw new Error(`DTV_INPUT_TOO_LARGE: public output exceeds ${MAX_PUBLIC_BYTES} bytes`);
        }
    }
    const publicLen = hasPublic ? publicBytes.byteLength : 0;

    const ptr = exports.seal_input(proof.byteLength, publicLen) >>> 0;
    if (ptr === 0) {
        throw new Error(errorFromCode(exports.seal_last_error() >>> 0));
    }
    const mem = new Uint8Array(exports.memory.buffer, ptr, SEAL_KEY_BYTES + proof.byteLength + publicLen);
    mem.set(vk, 0);
    mem.set(proof, SEAL_KEY_BYTES);
    if (hasPublic && publicLen > 0) {
        mem.set(publicBytes, SEAL_KEY_BYTES + proof.byteLength);
    }

    const ok = exports.seal_verify(hasPublic ? 1 : 0);
    if (ok !== 1) {
        throw new Error(errorFromCode(exports.seal_last_error() >>> 0));
    }
    runtimeReady = true;

    const resPtr = exports.seal_result() >>> 0;
    if (resPtr === 0) {
        throw new Error('DTV_VERIFY_ERROR: missing verification result record');
    }
    const raw = new Uint8Array(exports.memory.buffer, resPtr, RESULT_BYTES);
    const dv = new DataView(exports.memory.buffer, resPtr, RESULT_BYTES);
    const mode = raw[0];
    const outputHash = raw[1];
    const exitCode = dv.getUint32(2, true);
    return {
        mode,
        modeName: SEAL_MODES[mode] ?? 'unknown',
        outputHash,
        outputHashName: OUTPUT_HASHES[outputHash] ?? 'unknown',
        exitCode,
        outputDigest: raw.slice(6, 38),
        elfSha256: raw.slice(38, 70),
    };
}

/**
 * Warms and validates the embedded Seal AIR catalog for reuse across verifications.
 */
export function initVerifierRuntime() {
    const exports = requireWasm();
    if (runtimeReady) return;
    const ptr = exports.seal_input(1, 0) >>> 0;
    if (ptr === 0) {
        throw new Error(errorFromCode(exports.seal_last_error() >>> 0));
    }
    exports.seal_verify(0);
    const code = exports.seal_last_error() >>> 0;
    if (code === 5) {
        throw new Error(errorFromCode(code));
    }
    runtimeReady = true;
}

/**
 * Verifies a bare zkDTVM Seal proof against a trusted 32-byte SealKey.
 * Throws an Error with a `DTV_` code on failure.
 * @param {Uint8Array} proof_bytes
 * @param {Uint8Array} vk_bytes
 */
export function verifyCompressedBytes(proof_bytes, vk_bytes) {
    runVerify(proof_bytes, vk_bytes, undefined, false);
}

/**
 * Verifies a bare zkDTVM Seal proof against a trusted 32-byte SealKey.
 * @param {Uint8Array} proof_bytes
 * @param {Uint8Array} vk_bytes
 * @returns {boolean}
 */
export function verifyCompressedOk(proof_bytes, vk_bytes) {
    try {
        runVerify(proof_bytes, vk_bytes, undefined, false);
        return true;
    } catch {
        return false;
    }
}

/**
 * Verifies a bare Seal or receipt against a trusted 32-byte SealKey and optional public output bytes,
 * returning the authenticated Seal metadata.
 * @param {Uint8Array} proof_bytes
 * @param {Uint8Array} vk_bytes
 * @param {Uint8Array} [public_bytes]
 */
export function verifySeal(proof_bytes, vk_bytes, public_bytes) {
    return runVerify(proof_bytes, vk_bytes, public_bytes, true);
}

function finalizeInit(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    runtimeReady = false;
    return wasm;
}

async function loadWasm(module) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, {});
            } catch (e) {
                const validResponse =
                    module.type === 'basic' || module.type === 'cors' || module.type === 'default';
                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn(
                        '`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate`. Original error:\n',
                        e,
                    );
                } else {
                    throw e;
                }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, {});
    }

    const result = await WebAssembly.instantiate(module, {});
    if (result instanceof WebAssembly.Instance) {
        return { instance: result, module };
    }
    return result;
}

export function initSync(module) {
    if (wasm !== undefined) return wasm;
    if (module !== undefined && Object.getPrototypeOf(module) === Object.prototype) {
        ({ module } = module);
    }
    const compiled = module instanceof WebAssembly.Module ? module : new WebAssembly.Module(module);
    const instance = new WebAssembly.Instance(compiled, {});
    return finalizeInit(instance, compiled);
}

export default async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;
    if (module_or_path !== undefined && Object.getPrototypeOf(module_or_path) === Object.prototype) {
        ({ module_or_path } = module_or_path);
    }
    if (module_or_path === undefined) {
        module_or_path = new URL('dt_wasm_verifier_bg.wasm', import.meta.url);
    }
    if (
        typeof module_or_path === 'string' ||
        (typeof Request === 'function' && module_or_path instanceof Request) ||
        (typeof URL === 'function' && module_or_path instanceof URL)
    ) {
        module_or_path = fetch(module_or_path);
    }
    const { instance, module } = await loadWasm(await module_or_path);
    return finalizeInit(instance, module);
}
