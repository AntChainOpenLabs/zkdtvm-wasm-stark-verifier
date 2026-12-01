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
