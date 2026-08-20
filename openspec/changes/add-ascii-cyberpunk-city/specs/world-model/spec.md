# World Model Delta Specification

## Purpose
The world model is the single source of truth for the city: a seeded, immutable-during-a-frame
data object that both the 2.5D and 3D renderers read. It carries no rendering state.

## ADDED Requirements

### Requirement: The hash bridge
The system SHALL provide exactly one `hash2(seed, a, b) → [0,1)` function, used by both
renderers as the sole source of per-cell detail. It MUST be a pure integer hash — no
floating-point state, no `Math.random()`.

#### Scenario: hash2 returns a deterministic float in range
- **GIVEN** any integers `seed, a, b`
- **WHEN** `hash2(seed, a, b)` is called repeatedly
- **THEN** it always returns the same float in `[0, 1)`
- **AND** it never returns exactly `1.0` or a negative value

#### Scenario: Distinct inputs produce distinct outputs
- **GIVEN** two input triples that differ in any of `seed, a, b`
- **WHEN** each is hashed
- **THEN** the outputs differ (no collision for adjacent cells — `hash2(s,x,y) ≠ hash2(s,x+1,y)`)

#### Scenario: hash2 is pure and allocation-free
- **GIVEN** a tight frame loop calling `hash2` thousands of times per column
- **WHEN** it executes
- **THEN** it performs no heap allocation, so it does not trigger GC pressure in the hot path

### Requirement: Seeded deterministic generation
The world SHALL generate a city deterministically from a numeric seed, such that the same
seed always produces an identical city across both renderers and across page reloads.

#### Scenario: Same seed yields identical world
- **GIVEN** a numeric seed `S`
- **WHEN** the world is generated twice with seed `S`
- **THEN** every cell of `solid`, `height`, `pal`, `pattern`, `floor`, `roof` is byte-identical between the two generations
- **AND** `spans` is identical

#### Scenario: Omitted seed randomizes and persists
- **GIVEN** no `?seed=` parameter in the URL
- **WHEN** the world is generated
- **THEN** a random seed is chosen and written into the URL
- **AND** reloading that URL reproduces the same city

#### Scenario: Seeded RNG is the sole source of variation
- **GIVEN** the generation code
- **WHEN** any per-cell detail is decided (building height, palette, pattern, floor type, roof ornament)
- **THEN** it is derived from `hash2(seed, ...)` and never from `Math.random()` or wall-clock time

#### Scenario: Seed parsing is robust to malformed input
- **GIVEN** a URL with `?seed=abc` (non-numeric), `?seed=` (empty), or no `?seed=` at all
- **WHEN** the seed is parsed on boot
- **THEN** each case falls back to a random seed, written into the URL, without throwing

#### Scenario: Zero and negative seeds are valid
- **GIVEN** `?seed=0` or `?seed=-42`
- **WHEN** the world is generated
- **THEN** it produces a deterministic, valid city (seed is not rejected as falsy)

#### Scenario: Rebuild fully replaces prior data
- **GIVEN** an existing world generated with seed `S1`
- **WHEN** the world is regenerated with seed `S2` (e.g. via `?seed=` change)
- **THEN** every typed array and `spans` is replaced with freshly generated values for `S2`
- **AND** no stale `S1` data leaks into the new world

### Requirement: Grid data model
The world SHALL expose the city as typed arrays over a `w×h` grid (default 32×32), each
cell independent and queryable by integer coordinates.

#### Scenario: Solid cells block movement and rays
- **GIVEN** a cell where `solid[i] === 1`
- **WHEN** the raycaster marches a ray through it or the player attempts to move into it
- **THEN** the ray reports a wall hit and the player is blocked

#### Scenario: Open cells are walkable and floor-cast
- **GIVEN** a cell where `solid[i] === 0`
- **WHEN** the player stands in it
- **THEN** the floor renderer samples `floor[i]` for the ground glyph/color
- **AND** the cell has a valid floor type (street, sidewalk, park, alley, or plaza)

#### Scenario: Height drives extrusion in both renderers
- **GIVEN** a solid cell with `height[i] = H`
- **WHEN** the 2.5D raycaster projects the wall and the 3D renderer extrudes the box
- **THEN** both render a structure of height `H` world units for that cell

#### Scenario: Out-of-bounds is solid-and-safe
- **GIVEN** a query at `(x,y)` outside `[0,w) × [0,h)`
- **WHEN** any renderer or collision query reads it
- **THEN** it is treated as solid (rays stop, movement is blocked) and never reads out of the typed-array bounds

#### Scenario: Array lengths are consistent
- **GIVEN** a world of size `w×h`
- **WHEN** any typed array (`solid`, `height`, `pal`, `pattern`, `floor`, `roof`) is inspected
- **THEN** each has exactly `w*h` elements, indexed as `i = y*w + x`

#### Scenario: Open cells have zero height
- **GIVEN** a cell where `solid[i] === 0`
- **WHEN** `height[i]` is read
- **THEN** it is `0` (open cells never extrude or cast a wall)

### Requirement: Color and pattern per cell
The world SHALL assign each solid cell a palette id and a facade pattern id that both
renderers consume through the shared hash function.

#### Scenario: Palette id maps to a display color
- **GIVEN** a cell with `pal[i] = P`
- **WHEN** the 2.5D raycaster shades the wall or the 3D renderer tints the box
- **THEN** both use the same color resolved from palette index `P`

#### Scenario: Pattern id drives window layout
- **GIVEN** a cell with `pattern[i] = T`
- **WHEN** facade detail is sampled via `hash2(seed, mapX, mapY, ...)`
- **THEN** the window style (count, spacing, lit state) is consistent for pattern `T` in both renderers

### Requirement: Skybridges are non-solid spans
The world SHALL model skybridges as axis-aligned spans that the 2.5D renderer draws as
glass facades but that neither block movement nor stop rays.

#### Scenario: Rays pass through a skybridge span
- **GIVEN** a span whose AABB the ray intersects
- **WHEN** the DDA march steps through the span's cells
- **THEN** the march does NOT treat the span as a solid hit
- **AND** the span's glass facade is drawn as an overlay at the correct depth if it is the nearest span for that column

### Requirement: Frame-immutability
No renderer SHALL mutate the world's typed arrays or spans during a frame. The only
mutation is full regeneration on a seed change, which happens outside the frame loop.

#### Scenario: Both renderers read the same frame
- **GIVEN** a single animation frame
- **WHEN** the 2.5D raycaster and the 3D renderer each read `solid`/`height`/`pal`/`pattern`/`floor`
- **THEN** they observe identical values, and neither writes to those arrays

#### Scenario: Regeneration is not interleaved with rendering
- **GIVEN** a seed change is requested mid-session
- **WHEN** the world is rebuilt
- **THEN** the rebuild completes (all arrays + spans replaced) before the next frame is rendered
- **AND** no frame ever reads a partially-regenerated world

#### Scenario: The world is safe to regenerate while a renderer holds a reference
- **GIVEN** the 3D renderer built geometry from the previous world's arrays
- **WHEN** the world is regenerated with a new seed
- **THEN** the 3D renderer rebuilds its geometry from the new world before its next draw
- **AND** it never draws stale geometry from the previous seed
