// main.ts — boot, fixed-timestep loop, 2.5D↔3D toggle wiring.
import { generateWorld, resolveSeed } from './world.js';
import { attachInput, fixedStep, makeCamera, moveCamera, type InputState } from './camera.js';
import { Raycaster } from './raycaster.js';
import { Scene3D } from './scene3d.js';

type Mode = '2d' | '3d';

const app = document.getElementById('app')!;
const canvas2d = document.getElementById('canvas2d') as HTMLCanvasElement;
const canvas3d = document.getElementById('canvas3d') as HTMLCanvasElement;
const overlay = document.getElementById('overlay')!;
const hudMode = document.getElementById('hud-mode')!;
const hudSeed = document.getElementById('hud-seed')!;
const hudPos = document.getElementById('hud-pos')!;
const hudFps = document.getElementById('hud-fps')!;

const ctx2d = canvas2d.getContext('2d')!;

// Logical render resolution (glyph cells). Canvas upscales via CSS.
let COLS = 120;
let ROWS = 56;

function fitCanvas(): void {
  const rect = app.getBoundingClientRect();
  const cellW = 8, cellH = 14;
  COLS = Math.max(60, Math.floor(rect.width / cellW));
  ROWS = Math.max(30, Math.floor(rect.height / cellH));
  canvas2d.width = COLS * cellW;
  canvas2d.height = ROWS * cellH;
  canvas3d.width = rect.width;
  canvas3d.height = rect.height;
}

fitCanvas();

// World + camera (single source of truth).
const seed = resolveSeed();
const world = generateWorld(seed);
const cam = makeCamera(2, 2);

// Renderers.
const raycaster = new Raycaster();
raycaster.resize(COLS, ROWS);
const scene3d = new Scene3D(canvas3d);
scene3d.build(world);
scene3d.resize(canvas3d.width, canvas3d.height);

// Mode state.
let mode: Mode = '2d';
function setMode(m: Mode): void {
  mode = m;
  canvas2d.style.display = m === '2d' ? 'block' : 'none';
  canvas3d.style.display = m === '3d' ? 'block' : 'none';
  hudMode.textContent = 'mode: ' + (m === '2d' ? '2.5D' : '3D');
}
setMode('2d');

hudSeed.textContent = 'seed: ' + seed;

// Input.
const input: InputState = { forward: 0, strafe: 0, sprint: false };
attachInput(cam, [canvas2d, canvas3d], overlay, (locked) => {
  if (!locked) {
    input.forward = 0; input.strafe = 0; input.sprint = false;
  }
});

// Toggle key (Tab). Both canvases listen; swap active renderer, same camera.
window.addEventListener('keydown', (e) => {
  if (e.code === 'Tab') {
    e.preventDefault();
    setMode(mode === '2d' ? '3d' : '2d');
  }
});

// Night pulse oscillators.
let time = 0;
function nightState(t: number): { breath: number; buzz: number } {
  return {
    breath: 0.5 + 0.5 * Math.sin(t * 0.7),
    buzz: 0.5 + 0.5 * Math.sin(t * 3.3 + 1.0),
  };
}

// Fixed-timestep accumulator.
const acc = { value: 0 };
let last = performance.now();
let fpsAccum = 0;
let fpsFrames = 0;
let fps = 0;

function frame(now: number): void {
  const dt = (now - last) / 1000;
  last = now;
  time += dt;

  // Fixed-timestep update (movement + pulse).
  const ticks = fixedStep(dt, acc);
  const { breath, buzz } = nightState(time);
  raycaster.setNight(breath, buzz);
  scene3d.setNight(breath, buzz);
  for (let i = 0; i < ticks; i++) {
    moveCamera(cam, world, input, 1 / 60);
  }

  // Render active renderer only.
  if (mode === '2d') {
    raycaster.render(ctx2d, world, cam);
  } else {
    scene3d.render(cam);
  }

  // HUD.
  fpsAccum += dt;
  fpsFrames++;
  if (fpsAccum >= 0.5) {
    fps = Math.round(fpsFrames / fpsAccum);
    fpsAccum = 0;
    fpsFrames = 0;
    hudFps.textContent = 'fps: ' + fps;
  }
  hudPos.textContent = 'pos: ' + cam.x.toFixed(1) + ',' + cam.y.toFixed(1) +
                       ' yaw ' + cam.yaw.toFixed(1);

  requestAnimationFrame(frame);
}

window.addEventListener('resize', () => {
  fitCanvas();
  raycaster.resize(COLS, ROWS);
  scene3d.resize(canvas3d.width, canvas3d.height);
});

requestAnimationFrame(frame);
