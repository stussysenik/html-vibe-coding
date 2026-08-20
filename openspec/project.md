# Project: ASCII Cyberpunk City

## What this is

A walkable first-person ASCII cyberpunk city that runs in the browser. A seeded
downtown is rendered live by a 2.5D raycaster: characters *are* the texels, neon
glyphs on black, no bitmaps. The same world also renders as a true 3D scene — and a
single key toggles between the two while the camera keeps its pose.

The reference behavior is "A Walkable ASCII Cyberpunk City in One HTML File"
(Grow Now! Games), reimplemented from the computational kernel up rather than
copied pixel-for-pixel.

## Core technical premise

The whole thing is a rendering-kernel study. Two insights drive the architecture:

1. **Characters are texels; textures are pure functions.** Every facade glyph is
   produced by sampling an integer hash at `(seed, mapX, mapY, wallX, worldZ)`.
   There are no texture bitmaps — the "texture memory" is the hash seed space.
   Infinite variety, zero storage, fully deterministic from a seed.

2. **One world, two projections.** The city is a single data model. The 2.5D
   raycaster samples it per-column via DDA; the 3D renderer extrudes it into
   geometry. The hash function is the bridge — the same `hash2` that picks a glyph
   in 2.5D lights a window cell in 3D. Same seed, same camera, same scene.

## Scope (this change)

A minimalist essentialist vertical slice that proves the premise in one sitting:

- Seeded 32x32 downtown block (not the full 96x96) — enough to feel like a city.
- 2.5D raycaster: DDA walls, textured facades via hash sampling, floor casting,
  distance fog with zone overrides, night pulse (breath/buzz), y-shear pitch.
- 3D renderer: extruded buildings from the same height map, emissive neon planes,
  shared camera pose and fog.
- One key toggles 2.5D <-> 3D, preserving `{x, y, yaw, pitch, eye}` across the swap.
- WASD + mouse-look, pointer lock.

## Non-goals (this change)

Interiors, day/night cycle, traffic/ped sims, audio, skybridges, 96x96 map, sprite
entities, multiplayer, mobile. Those are real features but they are not the kernel.

## Constraints

- Vanilla TypeScript, one `index.html`, no framework. Canvas 2D for 2.5D, Three.js
  (CDN) for 3D. The raycaster needs Canvas2D `drawImage` glyph-blitting — that is not
  portable to WebGL without losing the "characters are texels" property.
- Deterministic from a numeric seed. Same seed ⇒ same city, in both renderers.
- 60fps at the raycaster's native glyph resolution (~120x56 cells). The fill-rate
  (one `drawImage` per visible glyph) is the ceiling, not the ray math.
