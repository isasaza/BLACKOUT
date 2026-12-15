import * as THREE from 'three';
import { scene, camera, worldOctree } from './core.js';
import { state } from './state.js';
import { LANDMARKS, LM_COLORS, SPAWN, AMMO, WORLD } from './config.js';
import { makeRng } from './forest.js';
import { healPlayer, setSpawnPoint, respawnPlayer } from './player.js';
import { playHealth } from './audio.js';
import { updateUI, showToast, hideDeathScreen, setSafeBadge } from './ui.js';
import { clearEnemies } from './enemies.js';

// ============================================================
//  Puntos de control (checkpoints) y zonas seguras
//  - Checkpoint: al pisarlo se activa, repone salud y algo de munición,
//    y si mueres puedes continuar desde el último activado.
//  - Zona segura: los infectados no pueden entrar y recuperas salud.
// ============================================================

const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
const probe = new THREE.Sphere(new THREE.Vector3(), 0.5);

function insideTile(x, z, boxes, pad = 0) {
    for (const b of boxes) {
        if (x > b.min.x - pad && x < b.max.x + pad && z > b.min.z - pad && z < b.max.z + pad) return true;
    }
    return false;
}

// Comprueba si un punto es suelo abierto y plano (sin edificios, techos ni muros pegados)
function makeSampler(tileBoxes, groundLevel) {
    // Fuera de los barrios el suelo del bosque es plano; dentro usamos el Octree real
    function groundAt(x, z) {
        if (!insideTile(x, z, tileBoxes, 1)) return groundLevel;
        ray.origin.set(x, state.map.yMax, z);
        const hit = worldOctree.rayIntersect(ray);
        if (!hit || hit.position.y > groundLevel + SPAWN.groundTolerance) return null;
        return hit.position.y;
    }
    function clear(x, y, z, r) {
        if (!insideTile(x, z, tileBoxes, 1)) return true;
        probe.center.set(x, y + r + 0.3, z);
        probe.radius = r;
        return !worldOctree.sphereIntersect(probe);
    }
    function openSpot(x, z, ringR) {
        const y = groundAt(x, z);
        if (y === null || !clear(x, y, z, 0.8)) return null;
        for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            const px = x + Math.cos(a) * ringR, pz = z + Math.sin(a) * ringR;
            const gy = groundAt(px, pz);
            if (gy === null || Math.abs(gy - y) > 0.8 || !clear(px, gy, pz, 0.5)) return null;
        }
        return y;
    }
    return { openSpot };
}

function randomInCity(rng, tileBoxes) {
    const b = tileBoxes[Math.floor(rng() * tileBoxes.length)];
    return {
        x: b.min.x + 2 + rng() * (b.max.x - b.min.x - 4),
        z: b.min.z + 2 + rng() * (b.max.z - b.min.z - 4),
    };
}
function randomInForest(rng, bounds, tileBoxes) {
    for (let i = 0; i < 40; i++) {
        const x = bounds.minX + 12 + rng() * (bounds.maxX - bounds.minX - 24);
        const z = bounds.minZ + 12 + rng() * (bounds.maxZ - bounds.minZ - 24);
        if (!insideTile(x, z, tileBoxes, 18)) return { x, z };
    }
    return null;
}

// Elige 'count' puntos bien repartidos (el más lejano de los ya elegidos primero)
function pickPoints(count, region, ringR, taken, rng, sampler, ctx) {
    const candidates = [];
    for (let tries = 0; candidates.length < 40 && tries < 4000; tries++) {
        const p = region === 'city' ? randomInCity(rng, ctx.tileBoxes) : randomInForest(rng, ctx.bounds, ctx.tileBoxes);
        if (!p) continue;
        const y = sampler.openSpot(p.x, p.z, ringR);
        if (y !== null) candidates.push({ x: p.x, y, z: p.z });
    }
    const picked = [];
    while (picked.length < count && candidates.length) {
        let bestI = -1, bestD = -1;
        candidates.forEach((c, i) => {
            let d = Infinity;
            for (const t of taken) d = Math.min(d, Math.hypot(c.x - t.x, c.z - t.z));
            if (d > bestD) { bestD = d; bestI = i; }
        });
        if (bestD < LANDMARKS.minSeparation) break;
        const c = candidates.splice(bestI, 1)[0];
        picked.push(c);
        taken.push(c);
    }
    return picked;
}

// ---------- Visuales ----------
const basic = (color, opacity, extra = {}) => new THREE.MeshBasicMaterial({
    color: new THREE.Color(color), transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, ...extra,
});

function makeCheckpoint(p, index, rng) {
    const R = LANDMARKS.checkpoints.radius;
    const group = new THREE.Group();
    group.position.set(p.x, p.y, p.z);

    const ringMat = basic(LM_COLORS.pending, 0.9);
    const discMat = basic(LM_COLORS.pending, 0.12);
    const orbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(LM_COLORS.pending) });
    const beamMat = basic(LM_COLORS.pending, 0.28, { blending: THREE.AdditiveBlending, fog: false });

    const ring = new THREE.Mesh(new THREE.RingGeometry(R - 0.35, R, 48), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.07;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(R - 0.35, 48), discMat);
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.05;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.8, 0.5), new THREE.MeshLambertMaterial({ color: 0x26262c }));
    pillar.position.y = 0.9;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), orbMat);
    orb.position.y = 2.1;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 40, 12, 1, true), beamMat);
    beam.position.y = 20;

    group.add(ring, disc, pillar, orb, beam);
    scene.add(group);
    return {
        type: 'checkpoint', index, x: p.x, y: p.y, z: p.z, radius: R, active: false,
        ring, orb, ringMat, discMat, orbMat, beamMat, phase: rng() * 6.28,
    };
}

function makeSafeZone(p, index, rng) {
    const R = LANDMARKS.safeZones.radius;
    const group = new THREE.Group();
    group.position.set(p.x, p.y, p.z);

    const ring = new THREE.Mesh(new THREE.RingGeometry(R - 0.4, R, 64), basic(LM_COLORS.safe, 0.8));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.07;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(R - 0.4, 64), basic(LM_COLORS.safe, 0.06));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.05;
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 3.5, 48, 1, true), basic(LM_COLORS.safe, 0.07));
    dome.position.y = 1.75;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 2.8, 8), new THREE.MeshLambertMaterial({ color: 0x1f2428 }));
    pole.position.y = 1.4;
    const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(LM_COLORS.safe) });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), lampMat);
    lamp.position.y = 3.0;
    const beamMat = basic(LM_COLORS.safe, 0.16, { blending: THREE.AdditiveBlending, fog: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 18, 12, 1, true), beamMat);
    beam.position.y = 9;

    group.add(ring, disc, dome, pole, lamp, beam);
    scene.add(group);
    return { type: 'safe', index, x: p.x, y: p.y, z: p.z, radius: R, lamp, beamMat, phase: rng() * 6.28 };
}

// ---------- Construcción (se llama una vez al cargar el mapa) ----------
// ctx = { tileBoxes, bounds, groundLevel, spawn }
export function buildLandmarks(ctx) {
    const rng = makeRng(WORLD.seed + 7);
    const sampler = makeSampler(ctx.tileBoxes, ctx.groundLevel);
    const taken = [{ x: ctx.spawn.x, z: ctx.spawn.z }];
    const S = LANDMARKS.safeZones, C = LANDMARKS.checkpoints;

    // Primero las zonas seguras (piden más espacio libre), luego los checkpoints
    // Holgura exigida alrededor del punto: en la ciudad las calles son estrechas, así que se pide menos
    // (el refugio es un círculo de 10 m que puede rozar edificios; solo su centro debe estar libre).
    const safePts = [
        ...pickPoints(S.city, 'city', 2.5, taken, rng, sampler, ctx),
        ...pickPoints(S.forest, 'forest', S.radius * 0.55, taken, rng, sampler, ctx),
    ];
    const cpPts = [
        ...pickPoints(C.city, 'city', C.radius, taken, rng, sampler, ctx),
        ...pickPoints(C.forest, 'forest', C.radius, taken, rng, sampler, ctx),
    ].sort((a, b) => Math.hypot(a.x - ctx.spawn.x, a.z - ctx.spawn.z) - Math.hypot(b.x - ctx.spawn.x, b.z - ctx.spawn.z));

    state.safeZones.length = 0;
    state.checkpoints.length = 0;
    safePts.forEach((p, i) => state.safeZones.push(makeSafeZone(p, i + 1, rng)));
    cpPts.forEach((p, i) => state.checkpoints.push(makeCheckpoint(p, i + 1, rng)));

    // Círculos donde el bosque no debe poner árboles
    const clearings = [
        ...state.checkpoints.map((c) => ({ x: c.x, z: c.z, r: WORLD.clearingRadius })),
        ...state.safeZones.map((z) => ({ x: z.x, z: z.z, r: z.radius + 6 })),
    ];
    return { clearings };
}

// ---------- Actualización por frame ----------
let time = 0;

function activateCheckpoint(cp) {
    cp.active = true;
    for (const mat of [cp.ringMat, cp.discMat, cp.orbMat, cp.beamMat]) mat.color.set(LM_COLORS.active);
    state.lastCheckpoint = cp;
    setSpawnPoint(cp.x, cp.y, cp.z);
    healPlayer(100);
    state.reserveAmmo = Math.min(AMMO.maxReserve, state.reserveAmmo + LANDMARKS.checkpoints.ammoBonus);
    playHealth();
    updateUI();
    const done = state.checkpoints.filter((c) => c.active).length;
    showToast(`PUNTO DE CONTROL ${done}/${state.checkpoints.length}`, 'Progreso guardado · salud y munición repuestas');
}

export function updateLandmarks(dt) {
    time += dt;
    const p = camera.position;

    for (const cp of state.checkpoints) {
        const pulse = Math.sin(time * 2 + cp.phase);
        cp.beamMat.opacity = (cp.active ? 0.2 : 0.3) + pulse * 0.06;
        cp.orb.position.y = 2.1 + pulse * 0.1;
        cp.ring.scale.setScalar(1 + pulse * 0.025);
        if (!cp.active && Math.hypot(p.x - cp.x, p.z - cp.z) < cp.radius && Math.abs(p.y - cp.y) < 4) {
            activateCheckpoint(cp);
        }
    }

    let inside = false;
    for (const z of state.safeZones) {
        const pulse = Math.sin(time * 1.6 + z.phase);
        z.beamMat.opacity = 0.16 + pulse * 0.04;
        z.lamp.scale.setScalar(1 + pulse * 0.08);
        if (Math.hypot(p.x - z.x, p.z - z.z) < z.radius) inside = true;
    }
    if (inside !== state.inSafeZone) {
        state.inSafeZone = inside;
        setSafeBadge(inside);
        if (inside) showToast('ZONA SEGURA', 'Los infectados no pueden entrar · recuperas salud');
    }
    if (inside && state.health < 100) healPlayer(LANDMARKS.safeZones.regenPerSec * dt);
}

// ---------- Continuar desde el último checkpoint tras morir ----------
export function continueFromCheckpoint() {
    const cp = state.lastCheckpoint;
    if (!cp) return false;
    clearEnemies();                       // también reinicia el progreso de la oleada actual
    state.health = 100;
    state.ammo = AMMO.mag;
    state.reserveAmmo = Math.max(state.reserveAmmo, AMMO.startReserve);
    state.isDead = false;
    state.dying = false;
    state.inSafeZone = false;
    setSafeBadge(false);
    hideDeathScreen();
    respawnPlayer();
    updateUI();
    showToast('DE VUELTA EN EL PUNTO DE CONTROL', 'La oleada actual se reinicia');
    return true;
}