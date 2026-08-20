# 3D Renderer Delta Specification

## Purpose
The 3D renderer projects the same `World` as extruded geometry using Three.js. It is the
second projection of the shared world model: the same seed, the same `hash2`, the same
camera, and the same fog parameters as the 2.5D path.

## ADDED Requirements

### Requirement: Extruded geometry from the world grid
The renderer SHALL build one extruded box per solid cell using that cell's `height`, once
per world (not per frame).

#### Scenario: Solid cell becomes a box of the right height
- **GIVEN** a solid cell at `(mapX, mapY)` with `height[i] = H`
- **WHEN** the scene geometry is built
- **THEN** a box of height `H` occupies that cell's footprint
- **AND** an open cell produces no geometry

#### Scenario: Geometry is built once per world
- **GIVEN** the world is generated or rebuilt
- **WHEN** the 3D scene is (re)built
- **THEN** geometry is regenerated from the current `solid`/`height` arrays
- **AND** subsequent frames render the existing geometry without rebuilding it

#### Scenario: Out-of-bounds is not rendered
- **GIVEN** cells outside the grid
- **WHEN** geometry is built
- **THEN** no boxes are created for out-of-bounds coordinates

### Requirement: Shared palette table
Both renderers SHALL resolve a palette index to a color from one shared palette table, so
`pal[i] = P` yields an identical RGB value in 2.5D and 3D.

#### Scenario: Palette id resolves to the same color as 2.5D
- **GIVEN** a cell with `pal[i] = P`
- **WHEN** the 3D box is shaded and the 2.5D wall is shaded for the same cell
- **THEN** both use the same color resolved from palette index `P`

#### Scenario: The palette is a single shared constant
- **GIVEN** the 2.5D renderer's 16-color palette and the 3D renderer's palette
- **WHEN** both are inspected
- **THEN** they are the same table (not two copies that could drift)

### Requirement: Palette and pattern drive appearance
Each box's base color SHALL come from its cell's `pal`, and its window/emissive detail from
its `pattern` sampled through the shared `hash2`.

#### Scenario: Window lit state matches the 2.5D glyph
- **GIVEN** a cell and a `worldZ`/height fraction that in 2.5D yields a lit window glyph
- **WHEN** the 3D renderer samples the same cell at the same relative height via `hash2(seed, mapX, mapY, ...)`
- **THEN** the corresponding window cell is emissive (lit), so the lit/unlit pattern matches the ASCII view

#### Scenario: Neon strips are emissive
- **GIVEN** a cell flagged for neon in `pattern`/`pal`
- **WHEN** the facade is rendered
- **THEN** a neon band near the facade base is emissive in the palette's bright color

#### Scenario: Emissive window atlas matches 2.5D pattern
- **GIVEN** a facade pattern `T` with a defined window layout
- **WHEN** the 3D renderer builds its emissive window atlas for `T`
- **THEN** the lit/unlit window grid is derived from the same `hash2` inputs the 2.5D `sampleWall` uses for that pattern
- **AND** the atlas is regenerated only when the pattern palette changes, not per frame

### Requirement: Ground plane
The 3D renderer SHALL render a ground plane matching the world's open cells, at the same
scale as the extruded buildings, so the city sits on a floor in the 3D view.

#### Scenario: Ground plane matches world scale
- **GIVEN** a `w×h` world
- **WHEN** the ground plane is built
- **THEN** it spans the full `w×h` footprint at the buildings' base height (y = 0)

### Requirement: Camera FOV from camera plane
The 3D renderer SHALL derive the Three.js camera field-of-view from the shared camera's
`plane` value, so the 3D view's angular span matches the 2.5D raycaster's.

#### Scenario: plane maps to vertical FOV
- **GIVEN** a camera with `plane = p`
- **WHEN** the Three.js camera's FOV is set
- **THEN** it is derived from `p` (e.g. `2 * atan(p / dirLen)`) so the visible angular range matches the 2.5D projection

#### Scenario: FOV stays consistent across toggle
- **GIVEN** the player toggles 2.5D → 3D → 2.5D without moving
- **WHEN** each view renders
- **THEN** the angular extent of the scene is identical in both projections (no zoom jump)

### Requirement: Scene teardown and rebuild
The 3D renderer SHALL fully dispose of prior geometry and GPU resources before rebuilding
on a seed change, with no resource leak.

#### Scenario: Old geometry is disposed on rebuild
- **GIVEN** the 3D scene was built for seed `S1`
- **WHEN** the world regenerates with seed `S2` and the 3D scene rebuilds
- **THEN** the previous frame's geometries and materials are disposed (GPU memory freed)
- **AND** no geometry from `S1` remains in the scene graph

#### Scenario: Empty world produces no geometry
- **GIVEN** a degenerate world where every cell is open (`solid` all zero)
- **WHEN** the 3D scene is built
- **THEN** no box geometry is created, the ground plane still renders, and the frame draws without error

### Requirement: Shared fog parameters
The 3D renderer SHALL use the same `fogStart`, `fogEnd`, and zone tint as the 2.5D renderer
so depth reads identically across the two projections.

#### Scenario: Alley fog matches between projections
- **GIVEN** the player is in an alley cell
- **WHEN** the 3D renderer configures fog
- **THEN** `fogEnd` equals the 2.5D alley fog end (~11) and the fog color tends magenta

### Requirement: Camera pose is shared
The 3D camera SHALL be driven each frame from the shared `Camera {x, y, yaw, pitch, eye}`
struct so its pose is identical to the 2.5D raycaster's.

#### Scenario: Position and heading match after toggle
- **GIVEN** the player is at `(x, y)` looking along `yaw` in the 2.5D view
- **WHEN** the toggle switches to 3D
- **THEN** the Three.js camera is positioned at the equivalent world point and aimed along the same heading and pitch
- **AND** the visible scene is the same city from the same viewpoint

### Requirement: Night pulse drives emissive intensity
The renderer SHALL feed `breath` and `buzz` as uniforms that scale emissive intensity,
matching the 2.5D brightness thresholds.

#### Scenario: Emissive intensity tracks breath
- **GIVEN** `breath` rises above the neon-on threshold
- **THEN** neon and lit-window emissive intensity increases to the bright level
- **AND** when `breath` falls below the threshold, emissive intensity drops to the dim level, in sync with the 2.5D flicker

### Requirement: The 3D renderer reads but never mutates the world
During a frame, the 3D renderer SHALL only read `World` arrays; it SHALL NOT write to them.

#### Scenario: Concurrent reads are stable
- **GIVEN** a frame where the 3D renderer reads geometry driven by `solid`/`height`
- **THEN** those arrays are unchanged for the duration of the frame
- **AND** the 2.5D renderer, if it also reads them that frame, sees identical values
