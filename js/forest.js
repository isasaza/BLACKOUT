import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene } from './core.js';
import { WORLD } from './config.js';

// Generador pseudoaleatorio con semilla: el bosque y los puntos son siempre los mismos
export function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ---------- Textura del suelo (hierba, tierra y hojarasca; se repite sin costuras) ----------
function makeGroundTexture(rng) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#2d4729';
    ctx.fillRect(0, 0, size, size);

    function speck(x, y, r, color) {
        ctx.fillStyle = color;
        for (const dx of [-size, 0, size]) {
            for (const dy of [-size, 0, size]) {
                const px = x + dx, py = y + dy;
                if (px < -r || px > size + r || py < -r || py > size + r) continue;
                ctx.beginPath();
                ctx.arc(px, py, r, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }
    for (let i = 0; i < 1500; i++) {
        const g = 55 + Math.floor(rng() * 55);
        speck(rng() * size, rng() * size, 1 + rng() * 3,
            `rgba(${30 + Math.floor(rng() * 35)}, ${g}, ${24 + Math.floor(rng() * 30)}, ${0.25 + rng() * 0.35})`);
    }
    for (let i = 0; i < 260; i++) {
        speck(rng() * size, rng() * size, 0.8 + rng() * 2,
            `rgba(${70 + Math.floor(rng() * 40)}, ${50 + Math.floor(rng() * 25)}, 28, ${0.25 + rng() * 0.3})`);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}

// ---------- Triángulos de colisión (el Octree solo necesita posiciones) ----------
// Orienta (a,b,c) para que su normal apunte hacia 'want'. El Octree empuja siempre en la
// dirección de la normal, así que el sentido del triángulo importa.
function pushTri(out, a, b, c, want) {
    const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
    const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    if (nx * want[0] + ny * want[1] + nz * want[2] < 0) out.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
    else out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
}
function pushQuad(out, p0, p1, p2, p3, want) {
    pushTri(out, p0, p1, p2, want);
    pushTri(out, p0, p2, p3, want);
}
function pushTrunk(out, x, z, y0, y1, r, sides) {
    for (let i = 0; i < sides; i++) {
        const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2, am = (a0 + a1) / 2;
        const p0b = [x + Math.cos(a0) * r, y0, z + Math.sin(a0) * r];
        const p1b = [x + Math.cos(a1) * r, y0, z + Math.sin(a1) * r];
        const p0t = [p0b[0], y1, p0b[2]], p1t = [p1b[0], y1, p1b[2]];
        const want = [Math.cos(am), 0, Math.sin(am)];
        pushTri(out, p0b, p1b, p1t, want);
        pushTri(out, p0b, p1t, p0t, want);
    }
}

function inRects(x, z, rects) {
    for (const r of rects) if (x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ) return true;
    return false;
}
function inCircles(x, z, circles) {
    for (const c of circles) {
        const dx = x - c.x, dz = z - c.z;
        if (dx * dx + dz * dz < c.r * c.r) return true;
    }
    return false;
}

// ---------- Bosque completo: suelo, árboles, arbustos y colisiones ----------
// ctx = { bounds, groundLevel, tileBoxes, clearings }
// Devuelve { colliders, treePositions }: 'colliders' se añade al worldOctree desde world.js
export function createForest(ctx) {
    const { bounds, groundLevel, tileBoxes, clearings } = ctx;
    const rng = makeRng(WORLD.seed);
    const W = bounds.maxX - bounds.minX, H = bounds.maxZ - bounds.minZ;
    const cx = (bounds.minX + bounds.maxX) / 2, cz = (bounds.minZ + bounds.maxZ) / 2;
    const groundY = groundLevel - 0.03;   // un pelín por debajo del suelo de los barrios (evita parpadeos)

    // --- Suelo visible ---
    const groundTex = makeGroundTexture(rng);
    groundTex.repeat.set(W / 14, H / 14);
    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(W, H),
        new THREE.MeshLambertMaterial({ map: groundTex })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(cx, groundY, cz);
    ground.receiveShadow = true;
    scene.add(ground);

    // --- Colisiones: suelo en celdas + muros invisibles en el borde ---
    const col = [];
    const up = [0, 1, 0];
    const cell = 25;
    for (let x = bounds.minX; x < bounds.maxX; x += cell) {
        for (let z = bounds.minZ; z < bounds.maxZ; z += cell) {
            const x1 = Math.min(x + cell, bounds.maxX), z1 = Math.min(z + cell, bounds.maxZ);
            pushQuad(col, [x, groundY, z], [x1, groundY, z], [x1, groundY, z1], [x, groundY, z1], up);
        }
    }
    const y0 = groundLevel - 10, y1 = groundLevel + WORLD.wallHeight;
    const { minX, maxX, minZ, maxZ } = bounds;
    pushQuad(col, [minX, y0, minZ], [minX, y1, minZ], [minX, y1, maxZ], [minX, y0, maxZ], [1, 0, 0]);    // oeste
    pushQuad(col, [maxX, y0, minZ], [maxX, y1, minZ], [maxX, y1, maxZ], [maxX, y0, maxZ], [-1, 0, 0]);   // este
    pushQuad(col, [minX, y0, minZ], [minX, y1, minZ], [maxX, y1, minZ], [maxX, y0, minZ], [0, 0, 1]);    // norte
    pushQuad(col, [minX, y0, maxZ], [minX, y1, maxZ], [maxX, y1, maxZ], [maxX, y0, maxZ], [0, 0, -1]);   // sur

    // --- Dónde van los árboles: malla con desplazamiento, grupos y claros naturales ---
    const margin = 4;
    const area = (W - 2 * margin) * (H - 2 * margin);
    const spacing = Math.max(WORLD.treeSpacing, Math.sqrt(area / WORLD.maxTrees));
    const rects = tileBoxes.map((b) => ({
        minX: b.min.x - WORLD.tileMargin, maxX: b.max.x + WORLD.tileMargin,
        minZ: b.min.z - WORLD.tileMargin, maxZ: b.max.z + WORLD.tileMargin,
    }));
    const trees = [];
    for (let gz = minZ + margin; gz < maxZ - margin; gz += spacing) {
        for (let gx = minX + margin; gx < maxX - margin; gx += spacing) {
            const x = gx + (rng() - 0.5) * spacing * 0.8;
            const z = gz + (rng() - 0.5) * spacing * 0.8;
            if (x < minX + margin || x > maxX - margin || z < minZ + margin || z > maxZ - margin) continue;
            if (inRects(x, z, rects) || inCircles(x, z, clearings)) continue;
            const density = 0.5 + 0.25 * Math.sin(x * 0.021 + 1.3) + 0.25 * Math.cos(z * 0.017 - 0.7) + 0.15 * Math.sin((x + z) * 0.043);
            if (rng() > density * 0.95) continue;
            trees.push({ x, z, s: 0.8 + rng() * 0.8, rot: rng() * Math.PI * 2, tall: 0.9 + rng() * 0.25 });
        }
    }

    // --- Geometría de un árbol low poly (tronco + 3 conos) ---
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.27, 2.6, 6, 1, true);
    trunkGeo.translate(0, 1.3, 0);
    const cone = (r, h, baseY) => new THREE.ConeGeometry(r, h, 6).translate(0, baseY + h / 2, 0);
    const foliageGeo = mergeGeometries([cone(1.75, 2.8, 1.7), cone(1.35, 2.4, 3.1), cone(0.9, 1.9, 4.5)]);

    const trunkMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const foliageMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
    const foliage = new THREE.InstancedMesh(foliageGeo, foliageMat, trees.length);
    trunks.frustumCulled = foliage.frustumCulled = false;

    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
    const yAxis = new THREE.Vector3(0, 1, 0), color = new THREE.Color();
    const treePositions = new Float32Array(trees.length * 2);
    trees.forEach((t, i) => {
        q.setFromAxisAngle(yAxis, t.rot);
        pos.set(t.x, groundLevel, t.z);
        scl.set(t.s, t.s * t.tall, t.s);
        m.compose(pos, q, scl);
        trunks.setMatrixAt(i, m);
        foliage.setMatrixAt(i, m);
        trunks.setColorAt(i, color.setHSL(0.07 + rng() * 0.03, 0.35, 0.16 + rng() * 0.06));
        foliage.setColorAt(i, color.setHSL(0.27 + rng() * 0.07, 0.42 + rng() * 0.15, 0.15 + rng() * 0.10));
        pushTrunk(col, t.x, t.z, groundLevel, groundLevel + 3, 0.3 * t.s, 6);
        treePositions[i * 2] = t.x;
        treePositions[i * 2 + 1] = t.z;
    });
    trunks.instanceMatrix.needsUpdate = foliage.instanceMatrix.needsUpdate = true;
    if (trees.length) trunks.instanceColor.needsUpdate = foliage.instanceColor.needsUpdate = true;
    scene.add(trunks, foliage);

    // --- Arbustos decorativos (sin colisión) ---
    const bushes = new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(0.7, 0),
        new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }),
        WORLD.bushCount
    );
    bushes.frustumCulled = false;
    let nb = 0;
    for (let tries = 0; nb < WORLD.bushCount && tries < WORLD.bushCount * 6; tries++) {
        const x = minX + margin + rng() * (W - 2 * margin);
        const z = minZ + margin + rng() * (H - 2 * margin);
        if (inRects(x, z, rects) || inCircles(x, z, clearings)) continue;
        const s = 0.6 + rng() * 0.9;
        q.setFromAxisAngle(yAxis, rng() * Math.PI * 2);
        pos.set(x, groundLevel + 0.22 * s, z);
        scl.set(s * (1 + rng() * 0.4), s * 0.75, s);
        m.compose(pos, q, scl);
        bushes.setMatrixAt(nb, m);
        bushes.setColorAt(nb, color.setHSL(0.25 + rng() * 0.08, 0.38, 0.10 + rng() * 0.08));
        nb++;
    }
    bushes.count = nb;
    bushes.instanceMatrix.needsUpdate = true;
    if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
    scene.add(bushes);

    // --- Malla de colisión (no se dibuja; world.js la mete al Octree) ---
    const colGeo = new THREE.BufferGeometry();
    colGeo.setAttribute('position', new THREE.Float32BufferAttribute(col, 3));
    const colliders = new THREE.Group();
    colliders.add(new THREE.Mesh(colGeo));

    return { colliders, treePositions, treeCount: trees.length };
}