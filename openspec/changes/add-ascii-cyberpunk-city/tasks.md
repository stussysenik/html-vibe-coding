# Implementation Tasks

## 1. World model

- [x] 1.1 Implement `hash2(seed, a, b)` → deterministic `[0,1)` float (integer hash, no `Math.random`).
- [x] 1.2 Define the `World` struct: typed arrays `solid`, `height`, `pal`, `pattern`, `floor`, `roof` over `w×h`; `spans[]`; `seed`. Expose `isSolid(x,y)`, `heightAt(x,y)`, `floorAt(x,y)`.
- [x] 1.3 Implement seeded generation for a 32×32 downtown: avenues, side streets, lots, a plaza, parks, alleys, neon strips, roof ornaments. Deterministic from `seed`; omit ⇒ random seed.
- [x] 1.4 Add `?seed=` URL param wiring (read on boot, write random seed into URL if omitted).

## 2. Camera + input

- [x] 2.1 Define the renderer-agnostic `Camera {x, y, yaw, pitch, eye, plane}` struct.
- [x] 2.2 Implement WASD/arrows movement on the XZ plane with slide collision against `solid` + unstick; Shift = sprint.
- [x] 2.3 Implement mouse-look via pointer lock (yaw + pitch); Esc releases.
- [x] 2.4 Derive 2.5D `dir`/`plane` vectors from `yaw`/`plane`; derive 3D position/lookAt from `x,y,yaw,pitch,eye`.

## 3. 2.5D raycaster

- [x] 3.1 Implement DDA per-column march with perpendicular-distance correction and `MAX_STEPS` bound; store per-column depth.
- [x] 3.2 Implement `sampleWall`: textured facade via `hash2` — window patterns, neon strips, roof ornaments, signboards, edge detection, foliage; return packed `(char<<8)|color`.
- [x] 3.3 Implement `sampleFloor`: floor-type glyph/color via `hash2` (street puddles, sidewalk grids, park tufts, plaza inlays, alley ripples).
- [x] 3.4 Implement distance fog with zone overrides (alleys/plazas tighter band); apply to color (dim/tint) and char (degrade `glyph→dot→space`).
- [x] 3.5 Implement bounded corner re-march (≤8 extra wall hits per column) for seeing down avenues.
- [x] 3.6 Implement the glyph atlas (95 chars × 16 colors) and blit path (`drawImage`, skip spaces); rebuild atlas only on cell-size change.
- [x] 3.7 Thread the night pulse (`breath`, `buzz`) through wall/floor sampling as brightness thresholds.

## 4. 3D renderer

- [x] 4.1 Build extruded box geometry from `solid`×`height` once per world; instance by `(pal, pattern)` where possible.
- [x] 4.2 Apply `pal` base color + `pattern`/`hash2`-driven emissive window atlas; neon strips as emissive planes.
- [x] 4.3 Configure Three.js fog with the same `fogStart`/`fogEnd` and zone tint as the 2.5D path.
- [x] 4.4 Drive the Three.js camera from the shared `Camera` struct each frame.
- [x] 4.5 Feed `breath`/`buzz` as emissive-intensity uniforms matching the 2.5D brightness thresholds.

## 5. Toggle + loop

- [x] 5.1 Implement the boot/loop in `main.ts`: fixed-timestep update, render the active renderer.
- [x] 5.2 Wire the 2.5D↔3D toggle key to swap the active renderer; hand it the same `Camera` — continuous view, no re-seek.
- [x] 5.3 Render the inactive renderer's last frame underneath (or clear cleanly) so the swap has no blank flash.

## 6. Verify

- [x] 6.1 `openspec validate add-ascii-cyberpunk-city --strict`.
- [ ] 6.2 Manual: same seed renders a recognizably identical city in both projections; toggle preserves pose; WASD+mouse works; 60fps at glyph resolution.
- [ ] 6.3 Manual: alleys/plazas show tighter fog than streets; night pulse flickers neon in both projections in sync.
