# Application verification keys

The bundled key identifies the RV64 Ethereum application used for the
[block 25248915 sample](../web/samples/source.json). Pass the complete
32-byte `vk.bin` as the second input to `verifyCompressedBytes`.

| zkDTVM | Application key | Verifier ID |
| --- | --- | --- |
| `v1.1.0-alpha` | [v1.1.0-alpha/vk.bin](v1.1.0-alpha/vk.bin) | `0x5e6e9429abd68bea55f777d84d35fa0da32df279702fdeb91744c48541283bca` |

Pin the key for your application independently of the proof. Each `SealKey`
binds the protocol identity, guest ELF SHA-256 and output hash algorithm
across all four terminal modes (`Direct`, `Single`, `Pair`, `Multi`).
To verify a specific block, use `verifySeal` with an independently obtained
RLP-encoded header as the third argument.

The RV32 verifier and key remain available in
[1.0.0-alpha](https://github.com/AntChainOpenLabs/zkdtvm-wasm-stark-verifier/tree/1.0.0-alpha).
