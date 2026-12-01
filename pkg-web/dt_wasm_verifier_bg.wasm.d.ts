/* tslint:disable */
/* eslint-disable */
export const memory: WebAssembly.Memory;
export const seal_input: (proof_len: number, public_len: number) => number;
export const seal_verify: (check_public: 0 | 1) => 0 | 1;
export const seal_result: () => number;
export const seal_last_error: () => 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
