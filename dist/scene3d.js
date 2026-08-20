// scene3d.ts — Three.js renderer. Second projection of the shared World.
import * as THREE from 'three';
import { hash2, hash3 } from './world.js';
export class Scene3D {
    constructor(canvas) {
        this.world = null;
        this.meshGroup = new THREE.Group();
        this.emissiveMaterials = [];
        this.breath = 0.5;
        this.buzz = 0.5;
        this.fogColor = new THREE.Color(0x001018);
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
        this.renderer.setPixelRatio(1);
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x00080a);
        this.camera = new THREE.PerspectiveCamera(70, 1, 0.1, 200);
        this.scene.add(this.meshGroup);
        // Ambient + a key light so unlit faces aren't pure black.
        this.scene.add(new THREE.AmbientLight(0x223344, 0.6));
        const key = new THREE.DirectionalLight(0x88aacc, 0.4);
        key.position.set(1, 2, 1);
        this.scene.add(key);
    }
    resize(w, h) {
        this.renderer.setSize(w, h, false);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
    }
    setNight(breath, buzz) {
        this.breath = breath;
        this.buzz = buzz;
    }
    // Fog params mirror the 2.5D raycaster's zone fog.
    applyZoneFog(cam) {
        const world = this.world;
        const mx = Math.min(world.w - 1, Math.max(0, Math.floor(cam.x)));
        const my = Math.min(world.h - 1, Math.max(0, Math.floor(cam.y)));
        const fl = world.floor[my * world.w + mx];
        let fogStart = 4, fogEnd = 36, tint = 0x001018;
        if (fl === 3) {
            fogStart = 2;
            fogEnd = 11;
            tint = 0x3a002a;
        } // alley magenta
        else if (fl === 4) {
            fogStart = 3;
            fogEnd = 14;
            tint = 0x2a1a00;
        } // plaza amber
        else if (fl === 2) {
            fogStart = 4;
            fogEnd = 24;
            tint = 0x001a0a;
        } // park green
        this.scene.fog = new THREE.Fog(tint, fogStart, fogEnd);
        this.fogColor.set(tint);
    }
    // Build extruded geometry once per world.
    build(world) {
        this.world = world;
        // Clear previous.
        this.meshGroup.clear();
        this.emissiveMaterials = [];
        // 16-color palette matching the 2.5D atlas (hex ints).
        const pal = [0x001018, 0x003b4a, 0x006b74, 0x00a3a3, 0x25f5e0, 0x004d2e, 0x00b84a, 0xd8ff3a,
            0x7a2a00, 0xff7a1a, 0xff2a6d, 0xff5ab0, 0x7a2bff, 0xc08bff, 0xe8e8e8, 0x080808];
        const seed = world.seed;
        for (let y = 0; y < world.h; y++) {
            for (let x = 0; x < world.w; x++) {
                const i = y * world.w + x;
                if (world.solid[i] !== 1)
                    continue;
                const hgt = world.height[i];
                const geo = new THREE.BoxGeometry(1, hgt, 1);
                const palIdx = world.pal[i] % 16;
                const baseColor = pal[palIdx];
                const mat = new THREE.MeshStandardMaterial({
                    color: baseColor,
                    emissive: new THREE.Color(baseColor).multiplyScalar(0.15),
                    roughness: 0.7,
                    metalness: 0.3,
                });
                const mesh = new THREE.Mesh(geo, mat);
                mesh.position.set(x + 0.5, hgt / 2, y + 0.5);
                this.meshGroup.add(mesh);
                // Emissive neon strip near the base (matches 2.5D neon strip).
                const neonGeo = new THREE.PlaneGeometry(1.02, 0.18);
                const neonMat = new THREE.MeshStandardMaterial({
                    color: 0xff2a6d,
                    emissive: 0xff2a6d,
                    emissiveIntensity: 1.0,
                    side: THREE.DoubleSide,
                });
                this.emissiveMaterials.push(neonMat);
                const neon = new THREE.Mesh(neonGeo, neonMat);
                neon.position.set(x + 0.5, 0.4, y + 0.51);
                this.meshGroup.add(neon);
                // Window emissive cells on the +z face via small planes.
                const pattern = world.pattern[i] % 6;
                const cols = pattern % 3 === 0 ? 6 : pattern % 3 === 1 ? 4 : 3;
                const rows = Math.max(2, Math.floor(hgt * 1.5));
                for (let cx = 0; cx < cols; cx++) {
                    for (let ry = 0; ry < rows; ry++) {
                        const lit = hash2(seed, x * 31 + cx, y * 17 + ry) > 0.6 && hash3(seed, x, y, cx * 13 + ry) > 0.4;
                        if (!lit)
                            continue;
                        const wGeo = new THREE.PlaneGeometry(0.08, 0.12);
                        const wMat = new THREE.MeshStandardMaterial({
                            color: 0x25f5e0,
                            emissive: 0x25f5e0,
                            emissiveIntensity: 1.0,
                        });
                        this.emissiveMaterials.push(wMat);
                        const wp = new THREE.Mesh(wGeo, wMat);
                        wp.position.set(x + 0.1 + (cx / cols) * 0.8, 0.8 + (ry / rows) * (hgt - 1.0), y + 0.501);
                        this.meshGroup.add(wp);
                    }
                }
            }
        }
    }
    render(cam) {
        if (!this.world)
            return;
        this.applyZoneFog(cam);
        // Drive Three.js camera from the shared struct.
        this.camera.position.set(cam.x + 0.5, cam.eye, cam.y + 0.5);
        const dirX = Math.cos(cam.yaw);
        const dirY = Math.sin(cam.yaw);
        const lookAt = new THREE.Vector3(this.camera.position.x + dirX, this.camera.position.y + cam.pitch * 6, this.camera.position.z + dirY);
        this.camera.lookAt(lookAt);
        // Night pulse: scale emissive intensity in sync with 2.5D thresholds.
        const intensity = this.breath > 0.45 ? 1.0 + this.buzz * 0.5 : 0.25;
        for (const m of this.emissiveMaterials) {
            m.emissiveIntensity = intensity;
        }
        this.renderer.render(this.scene, this.camera);
    }
}
//# sourceMappingURL=scene3d.js.map