/* tslint:disable */
/* eslint-disable */

export interface VerifiedSeal {
    readonly mode: number;
    readonly modeName: 'direct' | 'single' | 'pair' | 'multi' | 'unknown';
    readonly outputHash: number;
    readonly outputHashName: 'sha256' | 'blake3' | 'unknown';
    readonly exitCode: number;
    readonly outputDigest: Uint8Array;
    readonly elfSha256: Uint8Array;
}

export function initVerifierRuntime(): void;

export function verifyCompressedBytes(proof_bytes: Uint8Array, vk_bytes: Uint8Array): void;

export function verifyCompressedOk(proof_bytes: Uint8Array, vk_bytes: Uint8Array): boolean;

export function verifySeal(
    proof_bytes: Uint8Array,
    vk_bytes: Uint8Array,
    public_bytes?: Uint8Array,
): VerifiedSeal;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly seal_input: (proof_len: number, public_len: number) => number;
    readonly seal_verify: (check_public: 0 | 1) => 0 | 1;
    readonly seal_result: () => number;
    readonly seal_last_error: () => 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

export default function __wbg_init(
    module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>,
): Promise<InitOutput>;
