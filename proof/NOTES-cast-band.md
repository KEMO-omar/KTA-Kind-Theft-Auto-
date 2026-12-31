# The dark band across abqarino, rafai and baqal: where it comes from

Status: cause found. It is the delivered glasses' top rim, not a stain and not a
shadow. A texture-only fix does not remove it; that is measured below, not assumed.

## The band is not these things (each ruled out by a frame, same camera and pose)

| test | flags | result |
| --- | --- | --- |
| delivered atlas, no pass | `detail=0` | band present |
| shadows off | `detail=0&shadows=0` | present, pixel-identical -> not a cast shadow |
| map removed, clay | `detail=0&flat=1` | band gone, frame is clean geometry -> not vertex colour |
| atlas background mid-grey | `--grey-bg` bake | no grey anywhere on the face -> not UV bleed |

The grey-background test was the decisive one for bleed: `--grey-bg` fills every
texel no UV island covers with (128,128,128) before painting, so anything that
renders grey is bleed. Nothing on the face turned grey, so the near-black is
genuinely inside an island.

## What it actually is

`--probe` paints every covered near-black texel in the brow band magenta,
whatever part or zone it belongs to. The magenta lands exactly on the top rim of
each pair of glasses. So the near-black texels that draw the band belong to the
frame's top rim, which sits above the lens and faces the camera almost edge-on.
The clay frame confirms the geometry: a raised rectangular rim around each lens,
no band at all when the map is off.

## Why lifting the frame's tone does not fix it

Tried: `out[band] = out[band] * 0.25 + (104, 99, 94) * 0.75`, i.e. near-black 39
lifted to about 104, over the 2745 texels the probe had proved were the band.
Re-baked, re-rendered on the same camera: no visible change. At that grazing angle
the rim's shading dominates its albedo, so its colour is not what makes it read
black. Left out of the bake for that reason; the block is not in the file.

## What would fix it

A geometry or material change, not a texture one: thin the rim, angle its top face
away from the camera, or lift the cast material's response at grazing angles. All
three touch delivered geometry or the shared cast material, so they are a
modelling decision, not part of a finish pass. Worth flagging to whoever owns the
models.

## Reusable diagnostics now in tools/bake_faces.py

- `--probe` marks the brow-band near-black texels magenta so the render says which
  texels draw a feature.
- `--grey-bg` fills uncovered texels mid-grey, to tell UV bleed from a stain.
- `--debug` paints the face patch green and zone-but-not-patch blue.
- `--only a,b,c` bakes named models only (a full bake is about 25 s for three).

Harness: run through `/workspace/batch.sh`. Do not put `pkill -f 'vite --port 3000'`
in a command whose own text contains that pattern: it kills the calling shell.

---

# Item 3, contact shadow: not found in the built game yet

Booting the built game and traversing the scene for objects named `/shadow|blob/i`
returns nothing, so the blob the finish pass builds in the harness
(`blob.name = 'cast-contact-shadow'`, src/game/characterDetail.ts) is not in the
running street. The hero's own tree is the delivered model's skeleton
(CAGE / Root / pelvis / spine_01 ...) and its parent chain does reach a Scene.

Two candidates, in order of cheapness to settle:

1. `kta.scene` is not the root the hero hangs from, so the traverse missed it.
   Settle by walking up from `kta.heroCharacter.root` to the top object and
   traversing that instead. This is one evaluate call.
2. `applyContactShadow` returns early because `getBlobTexture()` gave null, or
   `decorateCast` never ran for the hero. Settle by logging inside
   `decorateCast` in a dev build, or by checking `kta.heroCharacter.root.children`
   for a mesh with a CanvasTexture map.

Do not read the absence as "the shadow is weak": nothing has been measured about
its strength yet. `proof/ingame_shadow2.mjs` is written to shoot the on/off pair
once the blob can be found by name - it hides every match, shoots again, and
restores them.

## Item 3, second pass: where the blob search stands

- Walking up from `kta.heroCharacter.root` reaches the real Scene (`top === kta.scene`,
  1516 children), so the earlier traverse was in the right tree. No object matching
  `/shadow|blob/i` exists anywhere in it.
- The reason for the hero is now known: the player's model is **kimo**, and `kimo` is
  not in `CAST_ATLAS` (src/game/characterDetail.ts), so `decorateCast` returns on its
  first line for the player. That is deliberate - kimo is handled by another agent -
  but it means the player is not a valid subject for checking the contact shadow.
- Of the 12 street NPCs, 0 carry a `cast-contact-shadow` child. The one inspected in
  detail is a Quaternius ped (`Root_Scene` / `CharacterArmature`), not a cast model, so
  for that one the early return is correct.

## Next: the one number that settles it

Print each `npcModels[i]`'s model id and whether it has a blob child. If every street
NPC is a ped, nothing is wrong and the shadow needs a cast character in frame - the
vendor (shopowner) is one, but his feet are behind a counter, so the better subject is
a mission character or a cast look spawned on the street. If a cast-model NPC is on the
street without a blob, that is the finish pass not reaching the game, and it is a bug
worth more than the shadow itself.
