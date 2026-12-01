# Application verification keys

Application `SealKey` for zkDTVM `v1.0.0-alpha` proofs on EthProofs. Pass the
complete 32-byte `vk.bin` as the second input to `verifyCompressedBytes`.

| Version | Application VK (`SealKey`) | Bytes | Verifier ID |
| --- | --- | ---: | --- |
| `v1.0.0-alpha` | [v1.0.0-alpha/vk.bin](v1.0.0-alpha/vk.bin) | 32 | `0x2bf39fd759f2c7a05af260805418e11072fa7cb07685f8640cf273482cdfcaa4` |

Each 32-byte `SealKey` binds the protocol identity, guest ELF SHA-256, output
hash algorithm, and all four terminal Seal modes (`Direct`, `Single`, `Pair`,
`Multi`). The static Seal AIR catalog is embedded in the zero-import WASM binary.
Checksums and sample metadata: [source.json](../web/samples/source.json).
