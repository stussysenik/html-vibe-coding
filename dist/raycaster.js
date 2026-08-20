// raycaster.ts — Wolfenstein-style DDA raycaster. Characters are texels.
import { hash2, hash3, heightAt, isSolid } from './world.js';
import { dirVector, planeVector } from './camera.js';
import { blit, buildAtlas, dimColor } from './glyphs.js';
export class Raycaster {
    constructor() {
        this.cols = 120;
        this.rows = 56;
        this.night = { breath: 0.5, buzz: 0.5 };
        const n = this.cols * this.rows;
        this.chars = new Uint16Array(n);
        this.colors = new Uint8Array(n);
        this.depth = new Float32Array(this.cols);
        this.atlas = buildAtlas(8, 14);
    }
    resize(cols, rows) {
        this.cols = cols;
        this.rows = rows;
        this.chars = new Uint16Array(cols * rows);
        this.colors = new Uint8Array(cols * rows);
        this.depth = new Float32Array(cols);
    }
    setNight(breath, buzz) {
        this.night.breath = breath;
        this.night.buzz = buzz;
    }
    // Zone fog params from the player's floor cell.
    fogFor(world, x, y) {
        // floor types: alley=3 plaza=4 street=0 sidewalk=1 park=2
        const fl = world.floor[Math.min(world.h - 1, Math.max(0, Math.floor(y))) * world.w +
            Math.min(world.w - 1, Math.max(0, Math.floor(x)))];
        if (fl === 3)
            return [2, 11, 10]; // alley: tight, magenta tint idx
        if (fl === 4)
            return [3, 14, 9]; // plaza: tight, amber tint
        if (fl === 2)
            return [4, 24, 5]; // park: medium, green tint
        return [4, 36, 1]; // street/sidewalk: wide, teal tint
    }
    fogChar(ch, t) {
        // Degrade glyph with fog: bright -> colon -> dot -> space.
        if (t < 0.4)
            return ch.charCodeAt(0);
        if (t < 0.7) {
            const code = ch.charCodeAt(0);
            // degrade specific bright chars
            if ([72, 77, 79, 88, 56, 65, 66].includes(code))
                return 58; // colon
            return code;
        }
        if (t < 0.9)
            return 46; // dot
        return 32; // space
    }
    render(ctx, world, cam) {
        const [dirX, dirY] = dirVector(cam);
        const [planeX, planeY] = planeVector(cam);
        const [fogStart, fogEnd, fogTint] = this.fogFor(world, cam.x, cam.y);
        const { breath, buzz } = this.night;
        for (let x = 0; x < this.cols; x++) {
            const cameraX = (2 * x) / this.cols - 1;
            const rayDirX = dirX + planeX * cameraX;
            const rayDirY = dirY + planeY * cameraX;
            let mapX = Math.floor(cam.x);
            let mapY = Math.floor(cam.y);
            const deltaDistX = Math.abs(1 / rayDirX);
            const deltaDistY = Math.abs(1 / rayDirY);
            let stepX, stepY;
            let sideDistX, sideDistY;
            if (rayDirX < 0) {
                stepX = -1;
                sideDistX = (cam.x - mapX) * deltaDistX;
            }
            else {
                stepX = 1;
                sideDistX = (mapX + 1 - cam.x) * deltaDistX;
            }
            if (rayDirY < 0) {
                stepY = -1;
                sideDistY = (cam.y - mapY) * deltaDistY;
            }
            else {
                stepY = 1;
                sideDistY = (mapY + 1 - cam.y) * deltaDistY;
            }
            // DDA march
            let hit = 0;
            let side = 0;
            let steps = 0;
            const MAX_STEPS = 64;
            while (hit === 0 && steps < MAX_STEPS) {
                if (sideDistX < sideDistY) {
                    sideDistX += deltaDistX;
                    mapX += stepX;
                    side = 0;
                }
                else {
                    sideDistY += deltaDistY;
                    mapY += stepY;
                    side = 1;
                }
                if (isSolid(world, mapX, mapY))
                    hit = 1;
                steps++;
            }
            let perpDist;
            if (side === 0)
                perpDist = (sideDistX - deltaDistX);
            else
                perpDist = (sideDistY - deltaDistY);
            if (perpDist < 0.0001)
                perpDist = 0.0001;
            this.depth[x] = perpDist;
            if (hit) {
                const cellH = heightAt(world, mapX, mapY);
                // Project wall slice.
                const lineH = (this.rows * 1.2) / perpDist;
                const half = lineH / 2;
                const pitchOffset = (cam.pitch * this.rows) / 2;
                const eyeOffset = ((cam.eye - 1.6) * this.rows) / perpDist;
                let drawStart = Math.floor(this.rows / 2 - half - pitchOffset + eyeOffset);
                let drawEnd = Math.floor(this.rows / 2 + half - pitchOffset + eyeOffset);
                const clampedStart = Math.max(0, drawStart);
                const clampedEnd = Math.min(this.rows - 1, drawEnd);
                const wallX = side === 0
                    ? cam.y + perpDist * rayDirY
                    : cam.x + perpDist * rayDirX;
                const fx = wallX - Math.floor(wallX);
                for (let y = clampedStart; y <= clampedEnd; y++) {
                    const v = (y - this.rows / 2 + half + pitchOffset - eyeOffset) / lineH;
                    const worldZ = v * cellH;
                    const packed = this.sampleWall(world, mapX, mapY, side, fx, worldZ, perpDist, breath, buzz);
                    const ci = packed & 0xff;
                    let chCode = packed >> 8;
                    // Fog
                    const fogT = Math.max(0, Math.min(1, (perpDist - fogStart) / (fogEnd - fogStart)));
                    chCode = this.fogChar(String.fromCharCode(chCode), fogT);
                    const colorIdx = fogT > 0.85 ? fogTint : ci;
                    const i = y * this.cols + x;
                    this.chars[i] = chCode;
                    this.colors[i] = chCode <= 32 ? ci : colorIdx;
                }
                // Floor casting below the wall slice.
                for (let y = Math.max(0, clampedEnd + 1); y < this.rows; y++) {
                    const rowDist = (0.5 * this.rows) / (y - this.rows / 2 + pitchOffset - eyeOffset);
                    if (rowDist <= 0 || rowDist > fogEnd * 2)
                        continue;
                    const fx2 = cam.x + rowDist * rayDirX;
                    const fy2 = cam.y + rowDist * rayDirY;
                    const packed = this.sampleFloor(world, fx2, fy2, rowDist, breath, buzz, fogStart, fogEnd);
                    const ci = packed & 0xff;
                    let chCode = packed >> 8;
                    const fogT = Math.max(0, Math.min(1, (rowDist - fogStart) / (fogEnd - fogStart)));
                    chCode = this.fogChar(String.fromCharCode(chCode), fogT);
                    const colorIdx = fogT > 0.85 ? fogTint : ci;
                    const i = y * this.cols + x;
                    this.chars[i] = chCode;
                    this.colors[i] = chCode <= 32 ? ci : colorIdx;
                }
            }
            else {
                // Open sky: fill with floor/horizon haze.
                const pitchOffset = (cam.pitch * this.rows) / 2;
                for (let y = Math.floor(this.rows / 2 - pitchOffset); y < this.rows; y++) {
                    const rowDist = (0.5 * this.rows) / (y - this.rows / 2 + pitchOffset);
                    const fx2 = cam.x + rowDist * dirX;
                    const fy2 = cam.y + rowDist * dirY;
                    const packed = this.sampleFloor(world, fx2, fy2, rowDist, breath, buzz, fogStart, fogEnd);
                    const ci = packed & 0xff;
                    let chCode = packed >> 8;
                    const fogT = Math.max(0, Math.min(1, (rowDist - fogStart) / (fogEnd - fogStart)));
                    chCode = this.fogChar(String.fromCharCode(chCode), fogT);
                    const colorIdx = fogT > 0.85 ? fogTint : ci;
                    const i = y * this.cols + x;
                    this.chars[i] = chCode;
                    this.colors[i] = chCode <= 32 ? ci : colorIdx;
                }
            }
        }
        blit(this.atlas, ctx, this.chars, this.colors, this.cols, this.rows);
    }
    // Sample a wall cell at fractional facade position fx and height worldZ.
    // Returns packed (charCode << 8) | colorIndex.
    sampleWall(world, mapX, mapY, side, fx, worldZ, _dist, breath, _buzz) {
        const seed = world.seed;
        const h = heightAt(world, mapX, mapY);
        const pattern = world.pattern[mapY * world.w + mapX] % 6;
        const basePal = world.pal[mapY * world.w + mapX] % 16;
        // Neon-on threshold from breath oscillator.
        const neonOn = breath > 0.45;
        // Roof region: ornaments near the top.
        if (h > 1 && worldZ > h - 0.6) {
            const roof = world.roof[mapY * world.w + mapX];
            if (roof === 1)
                return (42 << 8) | 14; // mast *
            if (roof === 2)
                return (126 << 8) | 11; // dish ~
            if (roof === 3) {
                // signboard: readable-ish glyph from hash
                const s = 65 + Math.floor(hash3(seed, mapX, mapY, 11) * 26);
                return (s << 8) | (neonOn ? 4 : 3);
            }
            return (35 << 8) | 1; // roof edge '#'
        }
        // Facade edges read as structure.
        if (fx < 0.07 || fx > 0.93) {
            return (124 << 8) | (side === 1 ? dimColor(basePal) : basePal); // pipe |
        }
        // Window pattern: structural vs window glyphs.
        const lit = hash2(seed, mapX * 31 + Math.floor(worldZ * 2), mapY * 17) > 0.6;
        let chCode;
        let colorIdx;
        if (pattern % 3 === 0) {
            // Grid windows
            const cell = Math.floor(fx * 6);
            const row = Math.floor((worldZ / h) * 8);
            const isFrame = cell === 0 || row === 0;
            if (isFrame) {
                chCode = 61;
                colorIdx = dimColor(basePal);
            } // eq =
            else if (lit && neonOn) {
                chCode = 111;
                colorIdx = 4;
            } // lit o
            else {
                chCode = 46;
                colorIdx = dimColor(basePal);
            } // dot
        }
        else if (pattern % 3 === 1) {
            // Colon/dot vertical strips
            if (lit && neonOn) {
                chCode = 58;
                colorIdx = 3;
            } // colon
            else if (lit) {
                chCode = 79;
                colorIdx = 9;
            } // O
            else {
                chCode = 45;
                colorIdx = dimColor(basePal);
            } // dash
        }
        else {
            // Sparse bright cells
            if (lit && neonOn) {
                chCode = 88;
                colorIdx = 4;
            } // X
            else {
                chCode = 46;
                colorIdx = dimColor(basePal);
            } // dot
        }
        // Neon strip near base.
        if (worldZ < 0.8 && neonOn) {
            chCode = 95; // underscore strip
            colorIdx = 10; // magenta
        }
        if (side === 1)
            colorIdx = dimColor(colorIdx);
        return (chCode << 8) | colorIdx;
    }
    // Sample floor at world (fx, fy). Returns packed (charCode << 8) | colorIndex.
    sampleFloor(world, fx, fy, dist, _breath, buzz, _fogStart, _fogEnd) {
        const seed = world.seed;
        const mx = Math.floor(fx);
        const my = Math.floor(fy);
        const fl = world.floor[Math.min(world.h - 1, Math.max(0, my)) * world.w +
            Math.min(world.w - 1, Math.max(0, mx))];
        const lx = fx - mx;
        const ly = fy - my;
        let chCode;
        let colorIdx;
        if (fl === 2) {
            // Park: greenery
            const g = hash3(seed, mx, my, 21);
            if (g > 0.85) {
                chCode = 64;
                colorIdx = 6;
            } // @
            else if (g > 0.6) {
                chCode = 111;
                colorIdx = 5;
            } // o
            else {
                chCode = 42;
                colorIdx = 6;
            } // *
        }
        else if (fl === 4) {
            // Plaza inlay
            const cell = (Math.floor(lx * 4) + Math.floor(ly * 4)) % 2;
            chCode = cell ? 43 : 46; // + / .
            colorIdx = 9; // amber
        }
        else if (fl === 3) {
            // Alley ripples
            const r = hash2(seed, mx * 7 + my, Math.floor(dist * 2));
            if (r > 0.8) {
                chCode = 126;
                colorIdx = 3;
            } // ~
            else {
                chCode = 46;
                colorIdx = 1;
            } // dot
        }
        else if (fl === 1) {
            // Sidewalk grid
            const cell = (Math.floor(lx * 3) + Math.floor(ly * 3)) % 2;
            chCode = cell ? 35 : 46; // # / .
            colorIdx = 2;
        }
        else {
            // Street: puddles + wet asphalt reflection at high buzz
            const p = hash3(seed, mx, my, 31);
            const streak = Math.abs(lx - 0.5) < 0.06 && buzz > 0.6;
            if (streak && buzz > 0.6) {
                chCode = 61;
                colorIdx = 4;
            } // eq reflection
            else if (p > 0.9) {
                chCode = 46;
                colorIdx = 1;
            } // dot
            else {
                chCode = 32;
                colorIdx = 0;
            } // space
        }
        // Wet asphalt reflection at high buzz (street only).
        if (fl === 0 && buzz > 0.7 && hash2(seed, mx, my) > 0.85) {
            chCode = 61;
            colorIdx = 4;
        }
        return (chCode << 8) | colorIdx;
    }
}
//# sourceMappingURL=raycaster.js.map