// camera.ts — renderer-agnostic camera + input. Plain data; no renderer owns it.
import { isSolid } from './world.js';
export function makeCamera(x, y) {
    return { x, y, yaw: 0, pitch: 0, eye: 1.6, plane: 0.66 };
}
// --- Movement constants ---
const WALK_SPEED = 4.0;
const SPRINT_MULT = 2.2;
const PITCH_LIMIT = 0.6; // radians from horizontal
// Resolve desired movement against solid cells with per-axis slide collision:
// each axis is tested independently so sliding along a wall works.
export function moveCamera(cam, world, input, dt) {
    const speed = WALK_SPEED * (input.sprint ? SPRINT_MULT : 1) * dt;
    const sinY = Math.sin(cam.yaw);
    const cosY = Math.cos(cam.yaw);
    // forward = (cos yaw, sin yaw); right = (cos(yaw+90), sin(yaw+90)) = (-sin, cos)... but we want right = strafe+
    // forward vector
    const fx = cosY, fy = sinY;
    // right vector (perpendicular, +strafe turns right)
    const rx = -sinY, ry = cosY;
    let dx = (fx * input.forward + rx * input.strafe) * speed;
    let dy = (fy * input.forward + ry * input.strafe) * speed;
    // Radius for collision (player is a small circle).
    const R = 0.25;
    // Test X axis independently.
    const nx = cam.x + dx;
    if (!collides(world, nx, cam.y, R)) {
        cam.x = nx;
    }
    // Test Y axis independently.
    const ny = cam.y + dy;
    if (!collides(world, cam.x, ny, R)) {
        cam.y = ny;
    }
}
function collides(world, x, y, r) {
    // Sample the four corners of the player's bounding circle.
    return (isSolid(world, Math.floor(x - r), Math.floor(y - r)) ||
        isSolid(world, Math.floor(x + r), Math.floor(y - r)) ||
        isSolid(world, Math.floor(x - r), Math.floor(y + r)) ||
        isSolid(world, Math.floor(x + r), Math.floor(y + r)));
}
// --- Pointer-lock mouse look ---
export function applyLook(cam, dmx, dmy) {
    const YAW_SENS = 0.0025;
    const PITCH_SENS = 0.0025;
    cam.yaw += dmx * YAW_SENS;
    cam.pitch -= dmy * PITCH_SENS;
    if (cam.pitch > PITCH_LIMIT)
        cam.pitch = PITCH_LIMIT;
    if (cam.pitch < -PITCH_LIMIT)
        cam.pitch = -PITCH_LIMIT;
}
// --- Projection helpers consumed by the 2.5D raycaster ---
export function dirVector(cam) {
    return [Math.cos(cam.yaw), Math.sin(cam.yaw)];
}
// Camera plane = perpendicular to dir, scaled by cam.plane (FOV).
export function planeVector(cam) {
    const d = dirVector(cam);
    return [-d[1] * cam.plane, d[0] * cam.plane];
}
// Bind keyboard + pointer-lock mouse. Returns a cleanup function.
export function attachInput(cam, canvases, overlay, onLockChange) {
    const keys = new Set();
    const input = { forward: 0, strafe: 0, sprint: false };
    const recompute = () => {
        input.forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
            (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
        input.strafe = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
            (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
        input.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
    };
    const onKeyDown = (e) => {
        keys.add(e.code);
        recompute();
        // Prevent scroll on arrows/space.
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code))
            e.preventDefault();
    };
    const onKeyUp = (e) => {
        keys.delete(e.code);
        recompute();
    };
    const onClick = () => {
        // Lock whichever canvas is currently visible (active renderer).
        const active = canvases.find((c) => c.style.display !== 'block') === undefined
            ? canvases[0]
            : canvases.find((c) => c.style.display === 'block') || canvases[0];
        active.requestPointerLock();
    };
    const onMouseMove = (e) => {
        if (document.pointerLockElement && canvases.includes(document.pointerLockElement)) {
            applyLook(cam, e.movementX, e.movementY);
        }
    };
    const handleLockChange = () => {
        const locked = document.pointerLockElement !== null &&
            canvases.includes(document.pointerLockElement);
        overlay.style.display = locked ? 'none' : 'flex';
        onLockChange?.(locked);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    for (const c of canvases)
        c.addEventListener('click', onClick);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('pointerlockchange', () => handleLockChange());
    return () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        for (const c of canvases)
            c.removeEventListener('click', onClick);
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('pointerlockchange', handleLockChange);
    };
}
// Fixed-timestep accumulator. Returns the number of ticks to run this frame.
export function fixedStep(dt, acc, step = 1 / 60) {
    acc.value += Math.min(dt, 0.1); // clamp huge stalls
    let ticks = 0;
    while (acc.value >= step) {
        acc.value -= step;
        ticks++;
        if (ticks > 5) {
            acc.value = 0;
            break;
        }
    }
    return ticks;
}
//# sourceMappingURL=camera.js.map