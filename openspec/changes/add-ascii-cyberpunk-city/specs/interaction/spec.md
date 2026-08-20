# Interaction Delta Specification

## Purpose
Interaction covers the renderer-agnostic camera, player movement with collision, mouse-look,
and the live 2.5D↔3D toggle. The camera is plain data shared by both renderers; no renderer
owns it.

## ADDED Requirements

### Requirement: Renderer-agnostic camera struct
The system SHALL model the camera as `{x, y, yaw, pitch, eye, plane}` — plain data with no
renderer attachment. Both the 2.5D and 3D renderers consume it; neither owns it.

#### Scenario: 2.5D derives projection vectors from the camera
- **GIVEN** a camera with `yaw` and `plane`
- **WHEN** the raycaster renders
- **THEN** `dir = (cos yaw, sin yaw)` and the camera plane is `(-dirY, dirX) * plane`

#### Scenario: 3D derives position and lookAt from the camera
- **GIVEN** a camera with `x, y, yaw, pitch, eye`
- **WHEN** the 3D renderer updates
- **THEN** the camera is positioned at the world point `(x, y, eye)` and aimed along `yaw`/`pitch`

### Requirement: Spawn in open cell
On boot, the system SHALL place the player at a known open cell (not inside a building),
facing a sane default direction.

#### Scenario: Player never spawns inside a wall
- **GIVEN** a freshly generated world
- **WHEN** the spawn position is chosen
- **THEN** the cell at the spawn `(x, y)` is `solid === 0`
- **AND** the spawn point is deterministic for a given seed (so both renderers and reloads agree)

### Requirement: WASD movement with collision and sprint
The player SHALL move on the XZ plane with WASD/arrows, sprint with Shift, and be blocked by
solid cells via slide collision with a circular footprint.

#### Scenario: Player has a collision radius
- **GIVEN** a player with radius `r` approaching a wall
- **WHEN** movement is resolved
- **THEN** the player is blocked when its bounding circle (not just its center) would overlap a solid cell

#### Scenario: Walking into a wall slides along it
- **GIVEN** the player adjacent to a solid cell, pressing into it
- **WHEN** the movement is resolved
- **THEN** the player does not enter the solid cell
- **AND** if input also has a tangential component, the player slides along the wall (one axis is resolved independently)

#### Scenario: Sprint multiplies speed
- **GIVEN** Shift is held while moving
- **THEN** the effective movement speed is a fixed multiple of the walk speed

#### Scenario: Movement stays in bounds
- **GIVEN** movement that would leave the grid
- **THEN** the player is clamped/blocked at the boundary (out-of-bounds is solid)

#### Scenario: Unstick on overlap
- **GIVEN** the player's circle is pushed into a solid cell by collision resolution
- **WHEN** the resolver finishes
- **THEN** it pushes the player out along the minimum-translation axis until the circle no longer overlaps any solid cell
- **AND** the player never rests embedded in a wall

### Requirement: Mouse-look with pointer lock
The player SHALL look around with the mouse when pointer is locked, with yaw and a pitch
clamped to a usable range; Esc releases the lock.

#### Scenario: Mouse X rotates yaw
- **GIVEN** pointer is locked and the mouse moves horizontally
- **THEN** `yaw` changes proportionally to mouse delta X

#### Scenario: Mouse Y changes pitch, clamped
- **GIVEN** pointer is locked and the mouse moves vertically
- **THEN** `pitch` changes proportionally and is clamped so the player cannot look past straight up/down

#### Scenario: Esc releases pointer lock
- **GIVEN** pointer is locked
- **WHEN** Esc is pressed
- **THEN** pointer lock is released and mouse-look stops until the view is clicked again

#### Scenario: Pointer lock unavailable degrades gracefully
- **GIVEN** a browser/context where pointer lock is unavailable or denied
- **WHEN** the user clicks the overlay
- **THEN** the app does not throw, movement still works via keyboard, and a visible hint tells the user mouse-look is unavailable

### Requirement: 2.5D↔3D live toggle
A toggle key SHALL swap the active renderer while preserving the camera pose, so the city
appears continuous across the swap.

#### Scenario: Toggle preserves pose
- **GIVEN** the player at `(x, y, yaw, pitch, eye)` in the 2.5D view
- **WHEN** the toggle key is pressed
- **THEN** the 3D view opens showing the same city from the same pose
- **AND** pressing the toggle again returns to the identical 2.5D view

#### Scenario: Toggle does not reset the world or camera
- **GIVEN** a toggle press
- **THEN** the `World` is not regenerated and the `Camera` struct is not mutated by the toggle itself
- **AND** both renderers remain available (the inactive one retains its GPU resources/scene)

#### Scenario: No blank frame on swap
- **GIVEN** a toggle press
- **THEN** the newly active renderer presents a fully rendered frame for that same animation tick (no single-frame clear or loader)

#### Scenario: Rapid toggling is stable
- **GIVEN** the user presses the toggle key many times in quick succession
- **WHEN** each press is processed
- **THEN** every swap lands on a valid renderer with a correct pose, and no swap is dropped or double-applied
- **AND** the world is not regenerated by any toggle press

### Requirement: Fixed-timestep loop
The system SHALL run a fixed-timestep update (movement, pulse) with an accumulator, and render
the active renderer once per animation frame.

#### Scenario: Updates are deterministic per tick
- **GIVEN** a fixed timestep `dt`
- **WHEN** N ticks elapse
- **THEN** movement and night-pulse advance by exactly `N * dt` regardless of frame rate

#### Scenario: Accumulator prevents spiral of death
- **GIVEN** a long stall (e.g. tab refocus) that makes the real elapsed time large
- **WHEN** the loop resumes
- **THEN** the accumulator is clamped to a maximum number of catch-up ticks, so the simulation fast-forwards a bounded amount instead of running thousands of ticks

#### Scenario: Only the active renderer draws per frame
- **GIVEN** the 2.5D renderer is active
- **THEN** the 3D renderer does not issue draw calls that frame (and vice versa)
- **AND** the inactive renderer's canvas/last frame is hidden or shown without re-render
