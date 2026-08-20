// world.ts — seeded, immutable-per-frame city model. Single source of truth.
// Both renderers read this; neither mutates it during a frame.

export interface Span {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  z0: number;
  z1: number;
  kind: number; // 0 = glass skybridge
}

export interface World {
  w: number;
  h: number;
  seed: number;
  solid: Uint8Array;   // 1 = building, 0 = open
  height: Float32Array; // building height (0 if open)
  pal: Uint8Array;     // facade palette id
  pattern: Uint8Array; // facade pattern id (window style)
  floor: Uint8Array;   // floor type per open cell
  roof: Uint8Array;    // roof ornament
  spans: Span[];       // skybridge AABBs (look-only, non-solid)
}

// Floor types
export const FLOOR_STREET = 0;
export const FLOOR_SIDEWALK = 1;
export const FLOOR_PARK = 2;
export const FLOOR_ALLEY = 3;
export const FLOOR_PLAZA = 4;

// Roof ornaments
export const ROOF_NONE = 0;
export const ROOF_MAST = 1;
export const ROOF_DISH = 2;
export const ROOF_SIGNBOARD = 3;

// hash2: deterministic [0,1) float from integer inputs. The ONLY source of
// per-cell detail in the project. 2.5D calls it for glyph+color, 3D calls it
// for window lit state. Same seed + coords => same output in both renderers.
export function hash2(seed: number, a: number, b: number): number {
  let h = seed >>> 0;
  h = Math.imul(h ^ a, 0x27d4eb2d);
  h ^= h >>> 15;
  h = Math.imul(h ^ b, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// 3-arg variant for facade/3D sampling where a third coordinate matters.
export function hash3(seed: number, a: number, b: number, c: number): number {
  return hash2(seed, a, Math.imul(b ^ c, 0x9e3779b1) >>> 0);
}

function floorTypeAt(wx: number, wy: number): number {
  // District bands: central plaza, park blocks, alleys.
  const cx = 16, cy = 16;
  const d = Math.abs(wx - cx) + Math.abs(wy - cy);
  if (d < 3) return FLOOR_PLAZA;
  // Park rings
  if ((wx % 14 === 3 || wx % 14 === 4) && (wy % 14 === 3 || wy % 14 === 4))
    return FLOOR_PARK;
  // Alleys: narrow gaps
  if (wx % 4 === 3 && wy % 3 === 2) return FLOOR_ALLEY;
  return FLOOR_STREET;
}

export function generateWorld(seed: number, w = 32, h = 32): World {
  const n = w * h;
  const solid = new Uint8Array(n);
  const height = new Float32Array(n);
  const pal = new Uint8Array(n);
  const pattern = new Uint8Array(n);
  const floor = new Uint8Array(n);
  const roof = new Uint8Array(n);
  const spans: Span[] = [];

  // Layout: grid of streets every 4 cells with sidewalks, buildings in between.
  const isStreetX = (x: number) => x % 4 === 0 || x % 4 === 1;
  const isStreetY = (y: number) => y % 4 === 0 || y % 4 === 1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (isStreetX(x) || isStreetY(y)) {
        // Street / sidewalk
        solid[i] = 0;
        const isSidewalk = (isStreetX(x) && !isStreetY(y) && x % 4 === 1) ||
                           (isStreetY(y) && !isStreetX(x) && y % 4 === 1);
        floor[i] = isSidewalk ? FLOOR_SIDEWALK : floorTypeAt(x, y);
      } else {
        // Building lot
        solid[i] = 1;
        // Height: taller toward center, varied by hash.
        const cx = w / 2, cy = h / 2;
        const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
        const centerBoost = Math.max(0, 1 - dist / 18);
        const hVar = hash3(seed, x, y, 1);
        const h2 = hash3(seed, x, y, 2);
        const baseH = 2 + centerBoost * 10 + hVar * 6 + h2 * 3;
        height[i] = Math.max(2, baseH);
        pal[i] = Math.floor(hash2(seed, x, y) * 16);
        pattern[i] = Math.floor(hash3(seed, x, y, 3) * 6);
        roof[i] = hash3(seed, x, y, 4) > 0.85
          ? 1 + Math.floor(hash3(seed, x, y, 5) * 3)
          : 0;
      }
    }
  }

  // Skybridges: span streets at height between nearby buildings.
  for (let y = 2; y < h; y += 4) {
    for (let x = 5; x < w - 3; x += 6) {
      if (hash3(seed, x, y, 9) > 0.6) continue;
      const len = 2 + Math.floor(hash3(seed, x, y, 7) * 2);
      const z = 4 + hash3(seed, x, y, 8) * 3;
      spans.push({ x0: x, y0: y - 0.4, x1: x + len, y1: y + 0.4, z0: z, z1: z + 0.6, kind: 0 });
    }
  }

  return { w, h, seed, solid, height, pal, pattern, floor, roof, spans };
}

export function isSolid(world: World, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= world.w || y >= world.h) return true; // OOB solid
  return world.solid[y * world.w + x] === 1;
}

export function heightAt(world: World, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= world.w || y >= world.h) return 1;
  return world.height[y * world.w + x];
}

export function floorAt(world: World, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= world.w || y >= world.h) return 0;
  return world.floor[y * world.w + x];
}

// Parse ?seed= from URL; if absent, pick a random one and rewrite the URL.
export function resolveSeed(): number {
  const params = new URLSearchParams(location.search);
  const raw = params.get('seed');
  if (raw !== null && raw !== '' && !isNaN(Number(raw))) {
    return Number(raw) >>> 0;
  }
  const s = (Math.random() * 0xffffffff) >>> 0;
  params.set('seed', String(s));
  history.replaceState(null, '', '?' + params.toString());
  return s;
}
