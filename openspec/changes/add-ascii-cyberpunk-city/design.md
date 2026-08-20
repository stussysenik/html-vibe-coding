## Technical Design — ASCII Cyberpunk City (2.5D↔3D)

### Architecture

```
World (seed) ──read──▶ Raycaster ──▶ Framebuffer (chars[], colors[])
    │                                            │
    │                                            ▼
    └────────read──▶ Scene3D ◀── Three.js ──▶ Canvas3D
                     (extrude + neon)

Camera {x,y,yaw,pitch,eye}  ◀── Input (WASD+mouse)
        │
        └── Toggle key swaps which renderer owns the visible canvas
```

The `World` is generated once per seed and never mutated during a frame. Both renderers
are pure readers of it. The `Camera` is plain data owned by neither renderer. The toggle
simply swaps which renderer's output is shown and hands it the same camera.

### World model (`world.ts`)

Typed arrays over a `w×h` grid (default 32×32), plus metadata:

- `solid: Uint8Array` — 1 = building cell, 0 = open (street/sidewalk/park).
- `height: Float32Array` — building height in world units (0 if open).
- `pal: Uint8Array` — facade palette id per cell (16-color palette).
- `pattern: Uint8Array` — facade pattern id (window style) per cell.
- `floor: Uint8Array` — floor type per open cell (street/sidewalk/park/alley/plaza).
- `roof: Uint8Array` — roof ornament (none/mast/dish/signboard).
- `spans: Array<{x0,y0,x1,y1,z0,z1,kind}>` — skybridge AABBs (look-only, non-solid).
- `seed: number` — the numeric seed for `hash2`.

Generation is seeded and deterministic: avenues, side streets, lots, a plaza, parks,
alleys, neon strips, roof ornaments — all derived from `hash2(seed, ...)`. Same seed ⇒
identical city.

### The hash bridge (`hash2`)

`hash2(seed, a, b) → [0,1)` float, deterministic. This is the *only* source of
per-cell detail in the whole project:

- **2.5D:** selects facade glyph (`pipe`/`colon`/`dot`/`o`/`O`/`eq`...), window lit
  state, neon color, floor puddle/streak, fog tint.
- **3D:** selects the same window lit state and neon emissive color on the extruded
  building face.

Because both renderers call `hash2(seed, mapX, mapY, ...)` with the same seed and
coordinates, a window that shows as a lit `o` in ASCII is a lit emissive cell in 3D.
That is the entire bridge. No shared textures, no duplicated config.

### 2.5D raycaster (`raycaster.ts`)

Per screen column (≈120):

1. **DDA grid march** (Wolfenstein-style `sideDistX/Y` stepping) until `solid` hit or
   `MAX_STEPS`. Computes perpendicular wall distance (corrected for fisheye).
2. **Textured wall slice:** for each screen row in the slice, `v = (y-wallTop)/span`
   maps to `worldZ`; `sampleWall(world, mapX, mapY, side, wallX, worldZ, dist, night)`
   returns a packed `(char<<8)|color` via `hash2`. Facade pattern, neon strips, roof
   ornaments, signboards — all branches in `sampleWall`.
3. **Floor casting** below the wall: each visible floor row maps to a world `(fx,fy)`;
   `sampleFloor` returns glyph+color via `hash2` (puddles, grids, park tufts, plaza
   inlays).
4. **Fog:** `clamp01((dist-fogStart)/(fogEnd-fogStart))` with zone overrides — alleys
   and plazas use a much tighter band (atmospheric compression). Applied to both color
   (dim toward black/zone tint) and char (glyphs degrade to `dot` → `space`).
5. **Corner re-march:** up to 8 extra wall hits per column using the already-stepped
   DDA state, so you see down avenues. Bounded.

Framebuffer: `Uint16Array chars`, `Uint8Array colors`, `Float32Array depth` (per-column
wall distance, also used for sprite/3D occlusion). Blitted by `glyphs.ts` with one
`drawImage` per non-space glyph from a pre-rendered atlas (95 chars × 16 colors).

**Night pulse:** two floats `breath` and `buzz` (slow oscillators) threaded through
every `sampleWall`/`sampleFloor` as brightness thresholds — neon flickers, windows
buzz, wet asphalt reflects. Global state, local effect.

### 3D renderer (`scene3d.ts`)

- **Geometry:** each `solid` cell extruded to its `height` as a box. Built once per
  world (not per frame). Instanced where possible.
- **Materials:** `pal` drives base color; `pattern` + `hash2` drive an emissive
  window texture (a small per-pattern canvas atlas, regenerated only when the pattern
  palette changes). Neon strips are emissive planes at the facade base.
- **Fog:** Three.js fog with the same `fogStart`/`fogEnd` and zone tint as the 2.5D
  path, so depth reads identically.
- **Night pulse:** `breath`/`buzz` are uniforms; they scale emissive intensity the same
  way the 2.5D path thresholds brightness.
- **Camera:** the shared `{x,y,yaw,pitch,eye}` drives the Three.js camera position and
  look direction directly.

### Interaction (`camera.ts` + `main.ts`)

- Pointer lock on click. WASD/arrows move on the XZ plane; Shift sprints; mouse looks
  (yaw + pitch). Slide collision against `solid` cells; unstick on overlap.
- Camera struct is `{x, y, yaw, pitch, eye, plane}` — the exact struct both renderers
  consume. The 2.5D path derives its `dir`/`plane` vectors from `yaw`/`plane`; the 3D
  path derives position/lookAt from `x,y,yaw,pitch,eye`.
- **Toggle (e.g. `Tab`):** swap `activeRenderer`. The new renderer reads the same camera
  struct, so the view is continuous across the swap. No re-seek, no fade.

### Performance budget

- 2.5D is fill-rate bound at the glyph blit (~120×56 = 6,720 `drawImage` calls worst
  case; spaces skipped). The ray math is cheap by comparison. Target: 60fps at glyph
  native resolution, canvas upscaled via CSS / `image-rendering: pixelated`.
- 3D is fragment bound; a 32×32 grid of low-poly boxes is trivial for any GPU. The
  cost is the emissive window atlas generation — amortized to world (re)build, not per
  frame.
- The toggle is free at runtime (just a branch in the loop); the only cost is that both
  renderers hold GPU/resources, which at this scale is negligible.

### Out of scope (kept out to protect the kernel)

Interiors, day/night sun cycle, traffic/ped sprites, audio, skybridges as solid
geometry, 96×96 map, mobile/touch. Each is real; none is the premise.
