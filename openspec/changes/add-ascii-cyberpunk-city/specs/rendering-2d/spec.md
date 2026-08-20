# 2.5D Raycaster Delta Specification

## Purpose
The 2.5D renderer is a Wolfenstein-style DDA raycaster that projects the `World` onto a grid
of ASCII glyphs. Characters are the texels: every glyph is chosen by sampling `hash2`, there
are no bitmap textures, and the result is blitted from a pre-rendered glyph atlas.

## ADDED Requirements

### Requirement: One ray per screen column
The renderer SHALL cast exactly one ray per screen column and produce one vertical stack of
glyphs per column.

#### Scenario: Column count matches display width
- **GIVEN** a display of `C` columns
- **WHEN** a frame is rendered
- **THEN** exactly `C` rays are cast, one at `cameraX = (2*x)/C - 1` for each `x` in `[0, C)`

#### Scenario: Ray hits a wall within the step bound
- **GIVEN** a ray that intersects a `solid` cell within `MAX_STEPS` DDA steps
- **THEN** the renderer records the perpendicular (fisheye-corrected) wall distance
- **AND** computes the wall slice's top and bottom screen rows from the cell height and camera eye

#### Scenario: Ray escapes the map
- **GIVEN** a ray that leaves the grid or exhausts `MAX_STEPS` without a solid hit
- **THEN** the column is treated as open sky/floor: no wall slice, floor casting fills from the horizon down

### Requirement: Y-shear from pitch
The renderer SHALL offset each wall slice vertically by the camera pitch (y-shear), so
looking up/down shifts the whole slice without re-casting rays.

#### Scenario: Pitch shifts the slice vertically
- **GIVEN** a camera at the same `(x, y, yaw)` but two different `pitch` values
- **WHEN** the same column is rendered for each
- **THEN** the wall slice's top and bottom screen rows shift by a pitch-proportional offset
- **AND** the glyph content of the slice is unchanged (only its vertical position moves)

#### Scenario: Pitch shear stays within the framebuffer
- **GIVEN** pitch at its clamped maximum
- **WHEN** a tall wall slice is sheared
- **THEN** rows that would fall outside `[0, rows)` are clipped, not wrapped

### Requirement: Textured facade sampling
For each screen row in a wall slice, the renderer SHALL sample a glyph and color from
`hash2(seed, mapX, mapY, wallX, worldZ)`, varying with facade pattern, neon, roof, and edges.

#### Scenario: Window pattern produces varied glyphs
- **GIVEN** a solid cell with a window pattern
- **WHEN** the ray samples multiple rows `worldX` across the facade
- **THEN** the returned glyphs vary between structural (`pipe`) and window (`o`, `dot`, `colon`, `O`) forms according to the pattern and `hash2`
- **AND** the same `(mapX, mapY, wallX, worldZ)` always yields the same glyph

#### Scenario: Wall edges read as structure
- **GIVEN** a ray hitting near a facade edge (`wallX < 0.07` or `wallX > 0.93`)
- **THEN** the glyph is a structural form (`pipe` or `eq`) indicating a building edge or corner

#### Scenario: Side-facing walls are dimmer
- **GIVEN** two rays at the same distance, one hitting a side-0 (east/west) face and one a side-1 (north/south) face
- **THEN** the side-1 color is the dimmed variant of the side-0 color, at equal distance

#### Scenario: Roof ornaments change the top of the slice
- **GIVEN** a cell whose `roof` is a mast, dish, or signboard
- **WHEN** `worldZ` is at or above the building body height
- **THEN** the sampled glyph reflects the ornament (e.g. a signboard shows readable sign text via `packedSign`)

### Requirement: Fisheye correction
The renderer SHALL correct for fisheye distortion so straight walls render as straight
vertical lines, using perpendicular (not Euclidean) wall distance.

#### Scenario: Perpendicular distance keeps walls straight
- **GIVEN** a ray hitting a wall at angle `θ` from the camera's forward axis at Euclidean distance `D`
- **WHEN** the wall distance is recorded
- **THEN** it is `D * cos(θ)` (perpendicular distance), not raw `D`
- **AND** a flat wall spanning multiple columns renders as a straight vertical edge, not curved

### Requirement: Floor casting
Below each wall slice, the renderer SHALL cast the floor: each visible floor row maps to a
world `(fx, fy)` and samples a glyph/color from `hash2` by floor type.

#### Scenario: Floor type selects the ground style
- **GIVEN** a floor row whose world point lands on a park cell
- **THEN** the sampled glyph is a park form (`o`, `star`, `dot`) in green tones
- **AND** the same row landing on a street yields a street form (`dot`, `tilde`, `colon`, `dash`) in cyan/gray tones

#### Scenario: Distance fog applies to floors
- **GIVEN** two floor rows at different distances
- **THEN** the farther row's color is dimmed/tinted toward fog and its glyph degrades (`glyph → dot → space`) more than the nearer row

### Requirement: Distance fog with zone overrides
The renderer SHALL apply distance fog whose start/end distances depend on the player's
current floor zone (alleys andplazas use a tighter band than streets).

#### Scenario: Alley fog is tighter than street fog
- **GIVEN** the player stands in an alley cell
- **WHEN** fog is computed
- **THEN** `fogEnd` is the alley fog end (~11), shorter than the street fog end (~36)
- **AND** a wall at distance 15 is fully fogged out in an alley but still partially visible in a street

#### Scenario: Fog degrades glyphs with distance
- **GIVEN** a bright glyph (`H`, `M`, `O`, `X`, `8`) beyond the near fog threshold
- **THEN** `fogChar` degrades it through `colon` and finally to `dot`/`space` as distance approaches `fogEnd`

#### Scenario: Zone fog tints by district
- **GIVEN** deep fog in an alley vs. a plaza
- **THEN** the alley fog tends toward magenta and the plaza fog toward amber/gold

### Requirement: Corner re-march for see-around-corner
After the primary wall hit, the renderer SHALL continue the DDA march for up to 8
additional solid hits per column so the player can see down avenues.

#### Scenario: Second building becomes visible
- **GIVEN** a ray that hits a wall, with a taller building one cell further along the same ray
- **THEN** the re-march hits the farther building and paints its visible portion above/around the nearer wall

#### Scenario: Re-march is bounded
- **GIVEN** a long open avenue
- **WHEN** the re-march steps through open cells
- **THEN** it stops after 8 additional solid hits or when the next hit exceeds `fogEnd`, whichever comes first

### Requirement: Glyph atlas blit
The renderer SHALL draw the framebuffer by blitting from a pre-rendered glyph atlas using
`drawImage`, never `fillText`, and SHALL skip space glyphs.

#### Scenario: Atlas covers charset × palette
- **GIVEN** a 95-character set and a 16-color palette
- **WHEN** the atlas is built
- **THEN** it contains one pre-rendered glyph image for every (char, color) pair except space

#### Scenario: Spaces are not blitted
- **GIVEN** a framebuffer where `chars[i] === 32`
- **WHEN** the frame is presented
- **THEN** no `drawImage` call is issued for that cell

#### Scenario: Atlas rebuilds only on cell-size change
- **GIVEN** the display cell size `(pixelW, pixelH)` is unchanged across resizes
- **THEN** the atlas is not rebuilt
- **AND** a change in cell size triggers exactly one rebuild before the next present

### Requirement: Night pulse oscillators
The renderer SHALL advance two oscillator values, `breath` and `buzz`, from a single time
base. Both are global (shared with the 3D renderer), deterministic, and bounded.

#### Scenario: Oscillators are bounded and deterministic
- **GIVEN** a time `t`
- **WHEN** `breath` and `buzz` are computed
- **THEN** both are in `[0, 1)`, depend only on `t` (not frame rate), and the same `t` always yields the same pair

#### Scenario: Pulse is shared with the 3D renderer
- **GIVEN** a single animation time `t`
- **WHEN** the 2.5D and 3D renderers each compute the night pulse
- **THEN** they use the same `t` and the same oscillator function, so flicker is in sync across both projections

### Requirement: Night pulse drives sampling
The renderer SHALL thread `breath` and `buzz` through wall and floor sampling as brightness
thresholds that make neon flicker and windows buzz.

#### Scenario: Neon brightness tracks breath
- **GIVEN** `breath` above the neon-on threshold
- **THEN** neon glyphs render in their bright palette color
- **AND** when `breath` falls below the threshold, the same cells render in the dimmed variant

#### Scenario: Wet asphalt reflects at high buzz
- **GIVEN** `buzz` above the bounce threshold on a street floor
- **THEN** floor glyphs render as bright `eq` (reflection) at the streak positions

### Requirement: Framebuffer layout and lifecycle
The renderer SHALL maintain a `Uint16Array` of glyph codes, a `Uint8Array` of color indices,
and a `Float32Array` of per-column depth, reallocated only when the display size changes.

#### Scenario: Framebuffers reallocate on resize
- **GIVEN** the display column/row count changes (window resize)
- **WHEN** the next frame is rendered
- **THEN** all three buffers are reallocated to the new size and the atlas cell size is recomputed
- **AND** no stale data from the previous size is displayed

#### Scenario: Depth buffer drives sprite/3D occlusion
- **GIVEN** a per-column depth buffer populated during the DDA march
- **WHEN** a sprite or 3D overlay is composited
- **THEN** it is drawn only where its distance is less than the column's wall depth

#### Scenario: Framebuffer is fully rewritten each frame
- **GIVEN** the previous frame left glyphs in the buffer
- **WHEN** a new frame renders a column whose wall slice is shorter than the prior frame's
- **THEN** every cell the renderer touches is overwritten (no leftover glyphs from the previous frame)
- **AND** cells not touched this frame (e.g. sky above all walls) are cleared or left transparent so the page background shows
