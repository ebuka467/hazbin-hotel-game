# Authored model drop zone

The game runs without files in this directory by using its original procedural rigs and synthesized audio.

To integrate cleared `.glb` or `.fbx` characters and modular props, follow [`docs/ASSET_PIPELINE.md`](../../docs/ASSET_PIPELINE.md) and copy `manifest.example.json` into each character folder. Preload assets with `RigAssetLibrary`, then install `setCharacterRigResolver` **before** constructing `Game`.

Required conventions:

- 1 unit = 1 metre; glTF +Y up / +Z forward; soles at Y = 0.
- One armature per character; maximum four normalized skin weights per vertex.
- Semantic clips (`Idle`, `Run`, `Light1`…`Light5`, `Branch1`…`Branch3`, `Heavy`, `Skill`, `Defense`, `Ultimate`, `Hurt`, `Dead`).
- Runtime actions `light0…light4` map to DCC `Light1…Light5`; `Branch1…Branch3` are the cancels after runtime beats 2–4. Older rigs fall back to Light4/Heavy.
- Contact poses: 38% on Light1–3, 46% on Light4–5, 40% on Branch1–3, 44% on Heavy, 37.5% on Skill, 32% on Ultimate.
- `SOCKET_Weapon`, optional `SOCKET_Trail`, `SOCKET_Head`, `SOCKET_Back`.
- Eyes/teeth/screens use glTF extra `hazbinNoInk = true` or a linear ink mask.
- Modular skins must use the identical base bone names and bind pose.
- Default loader uses uncompressed GLB + PNG/JPEG. Wire Draco/KTX2/Meshopt decoders before exporting those formats.

**Legal:** commit and distribute only assets you have permission to use in a free, unofficial fan project. Keep proprietary source art in external storage; do not add ripped show assets, voices, or music.
