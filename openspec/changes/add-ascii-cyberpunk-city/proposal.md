## Why

"A Walkable ASCII Cyberpunk City in One HTML File" (Grow Now! Games) demonstrates a
striking premise: a first-person cyberpunk city rendered entirely as ASCII glyphs via a
2.5D raycaster, no bitmaps, running in one HTML file. The visual effect is the product
of a clean computational kernel — DDA grid march, hash-sampled facade texturing,
per-column floor casting, distance fog — not of assets.

We want to (a) rebuild that kernel 1:1 from first principles rather than fork it, and
(b) prove a stronger thesis on top of it: **one world model, two projections.** The same
seeded city, rendered simultaneously as ASCII *and* as extruded 3D, toggled live while
the camera holds its pose. The hash function is the only shared detail generator —
`hash2(seed, mapX, mapY, ...)` picks a glyph in 2.5D and lights a window cell in 3D.

The performance angle is the point. Both renderers are fill-rate bound for different
reasons (glyph blit vs. fragment shading), share one camera and one data model, and are
constrained to 60fps at the raycaster's native ~120×56 glyph resolution. The engineering
question is how cheaply the bridge between the two can run.

## What Changes

- **Add a `world-model` capability.** A seeded, immutable-per-frame `World` data object
  (`solid`, `height`, `pal`, `pattern`, `floor`, `roof`, `spans`, `seed`) plus a seeded
  hash RNG. This is the single source of truth both renderers read. No renderer mutates
  it during a frame.
- **Add a `rendering-2d` capability.** A Wolfenstein-style DDA raycaster that samples
  the world per-column, textures facades through `hash2`, casts floors, applies
  distance fog with zone overrides (alleys/plazas get tighter fog bands), and blits a
  pre-rendered glyph atlas to a Canvas2D framebuffer. One ray per screen column, a
  bounded re-march for seeing around corners.
- **Add a `rendering-3d` capability.** A Three.js renderer that extrudes buildings from
  the same `height`/`solid` grid, applies emissive neon via the same `hash2` (window
  cells, sign text), and shares the camera pose and fog parameters with the 2.5D path.
- **Add an `interaction` capability.** WASD + mouse-look with pointer lock, a
  renderer-agnostic camera struct, and a live 2.5D↔3D toggle that swaps the active
  renderer while preserving `{x, y, yaw, pitch, eye}`.

## Impact

- **Specs added:** `world-model`, `rendering-2d`, `rendering-3d`, `interaction`.
- **Code (new):**
  - `world.ts` — seeded generation + `World` struct + `hash2`.
  - `raycaster.ts` — DDA, textured walls, floors, fog, night pulse.
  - `glyphs.ts` — glyph atlas build + blit (`display.ts` equivalent).
  - `scene3d.ts` — Three.js extrude + neon + fog.
  - `camera.ts` — renderer-agnostic camera + input.
  - `main.ts` — boot, loop, toggle wiring.
- **No existing code modified** (greenfield).

## Notes

- The 2.5D path is locked to Canvas2D `drawImage` glyph-blitting; that is intrinsic to
  the "characters are texels" property and is not portable to WebGL without losing it.
- The 3D path uses Three.js via CDN — it is the one external dependency, justified
  because hand-writing a WebGL extrude+neon pipeline would dwarf the rest of the project.
- Scope is a 32×32 downtown slice, not the full 96×96 — enough to prove both
  projections and the toggle, finishable in one sitting.
