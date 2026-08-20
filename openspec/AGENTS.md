# AGENTS.md — ASCII Cyberpunk City

## Mandate

Build this as a rendering-kernel study. The point is not "a city demo" — it is to
show that **one data model can drive two fundamentally different projections** (raycast
ASCII vs. extruded 3D) with the hash function as the only shared detail generator.
Every design decision serves that premise. Cut anything that doesn't.

## Non-negotiable invariants

1. **Single source of truth.** The `World` object (`solid`, `height`, `pal`, `pattern`,
   `floor`, `roof`, `spans`, `seed`) is the scene. Neither renderer owns mutation of
   it during a frame. The raycaster reads it; the 3D renderer reads it. If a renderer
   needs derived data (e.g. a mesh), it builds it once at (re)generation, not per
   frame.

2. **The hash is the bridge.** Use one `hash2(seed, a, b)` everywhere. In 2.5D it
   selects glyph + color; in 3D it selects emissive window state. Same inputs ⇒ same
   outputs in both renderers. Do not introduce a second RNG.

3. **Camera is renderer-agnostic.** `{x, y, yaw, pitch, eye, fov}` is plain data. Both
   renderers consume it; neither owns it. The toggle swaps the active renderer and
   hands it the same camera struct.

4. **Characters are texels.** The 2.5D path blits a pre-rendered glyph atlas with
   `drawImage` — never `fillText` in the frame loop. The atlas is 95 chars × 16
   colors, rebuilt only when the cell size changes.

## Performance budget (2.5D — the hot path)

- One ray per screen column (~120). Per ray: a DDA grid march bounded to `MAX_STEPS`,
  then a vertical glyph-sample loop over the wall slice, then floor-casting per visible
  floor row.
- The per-column wall slice costs O(slice height). Near tall walls this dominates; the
  8x "see-around-corner" re-march is bounded so it cannot blow up.
- The real cost is the blit: up to `cols×rows` `drawImage` calls. Keep native resolution
  at glyph cell size; let the canvas upscale. Do not blit spaces (char ≤ 32).
- Framebuffer = two typed arrays: `Uint16Array chars`, `Uint8Array colors`, plus
   `Float32Array depth` for sprite/3D occlusion. Monotonic per-column writes.

## Code style

Vanilla TS, no deps beyond Three.js (CDN, 3D only). Match the kernel's data-oriented
style: plain structs, free functions over the world, no deep inheritance. Keep modules
small and the call graph shallow. Comment the *why* of sampling math, not the *what*.

## Definition of done

A seed renders identically in both projections; the toggle is seamless; WASD+mouse
works; 60fps at glyph resolution on a 2023-class laptop. Then stop.
