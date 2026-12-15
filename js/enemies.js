import * as THREE from 'three';
import { scene, camera, worldOctree } from './core.js';
import { state } from './state.js';
import { GRAVITY, ENEMY_TYPES, CONTACT_DPS, WAVE_SPAWN_MS, WAVE_EXTRA_ENEMIES, AMMO, SPAWN } from './config.js';
import { playerCollider, damagePlayer } from './player.js';
import { createExplosion } from './effects.js';
import { createHealthPickup, DROP_CHANCE_BASE } from './pickups.js';
import { updateUI, showWavePopup } from './ui.js';
import { playWave, stopFootsteps } from './audio.js';

export const enemies = [];

// Geometría y material compartidos por tipo de enemigo
const TYPES = {};
for (const [name, t] of Object.entries(ENEMY_TYPES)) {
    TYPES[name] = {
        ...t,
        geometry: new THREE.SphereGeometry(t.radius, 16, 16),
        material: new THREE.MeshLambertMaterial({ color: t.color }),
    };
}

function pickType() {
    const specialChance = Math.min(0.05 + state.wave * 0.05, 0.3);
    const isSpeedy = Math.random() < specialChance;
    const isTank = !isSpeedy && Math.random() < 0.2;
    return isSpeedy ? TYPES.speedy : isTank ? TYPES.tank : TYPES.normal;
}

// ¿Este punto cae dentro de una zona segura? (los infectados no pueden entrar)
function insideSafeZone(x, z, pad = 0) {
    for (const zone of state.safeZones) {
        if (Math.hypot(x - zone.x, z - zone.z) < zone.radius + pad) return true;
    }
    return false;
}

// Busca un punto de aparición en un anillo alrededor del jugador: ni muy cerca ni muy lejos,
// con suelo debajo, sin techos ni muros encima, dentro del mundo y fuera de las zonas seguras.
const spawnRay = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
const spawnProbe = new THREE.Sphere(new THREE.Vector3(), 0.5);

function findSpawnPoint(radius) {
    const m = state.map;
    const px = camera.position.x, pz = camera.position.z;
    for (let i = 0; i < SPAWN.attempts; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = SPAWN.minDistance + Math.random() * (SPAWN.maxDistance - SPAWN.minDistance);
        const x = px + Math.cos(angle) * dist;
        const z = pz + Math.sin(angle) * dist;
        if (x < m.minX + 2 || x > m.maxX - 2 || z < m.minZ + 2 || z > m.maxZ - 2) continue;
        if (insideSafeZone(x, z, radius + 1)) continue;

        spawnRay.origin.set(x, m.yMax, z);
        const hit = worldOctree.rayIntersect(spawnRay);
        if (!hit || hit.position.y > m.groundY + SPAWN.groundTolerance) continue; // sin suelo, o es un techo

        const y = hit.position.y + radius + 0.3;
        spawnProbe.center.set(x, y, z);
        spawnProbe.radius = radius;
        if (worldOctree.sphereIntersect(spawnProbe)) continue;                    // dentro de un muro o tronco
        return new THREE.Vector3(x, y, z);
    }
    // Plan B: un punto cualquiera del mundo
    return new THREE.Vector3(
        m.minX + 5 + Math.random() * (m.maxX - m.minX - 10),
        m.groundY + radius + 2,
        m.minZ + 5 + Math.random() * (m.maxZ - m.minZ - 10)
    );
}

export function spawnEnemy() {
    if (!state.worldLoaded || state.isDead || state.dying || state.isGamePaused) return;
    const t = pickType();
    const mesh = new THREE.Mesh(t.geometry, t.material);
    mesh.castShadow = true;

    mesh.position.copy(findSpawnPoint(t.radius));

    scene.add(mesh);
    enemies.push({
        mesh,
        velocity: new THREE.Vector3(),
        collider: new THREE.Sphere(mesh.position.clone(), t.radius),
        health: t.health,
        maxSpeed: t.speed,
        isExplosive: !!t.explosive,
        glowMesh: null,
    });
}

function capsuleClosestPointToPoint(capsule, point) {
    const segment = new THREE.Vector3().subVectors(capsule.end, capsule.start);
    const t = Math.max(0, Math.min(1, new THREE.Vector3().subVectors(point, capsule.start).dot(segment) / segment.lengthSq()));
    return new THREE.Vector3().copy(capsule.start).addScaledVector(segment, t);
}

function removeGlow(enemy) {
    if (!enemy.glowMesh) return;
    scene.remove(enemy.glowMesh);
    enemy.glowMesh.geometry.dispose();
    enemy.glowMesh.material.dispose();
    enemy.glowMesh = null;
}

// Quita a todos los enemigos y reinicia el progreso de la oleada (al continuar desde un checkpoint)
export function clearEnemies() {
    for (const enemy of enemies) {
        removeGlow(enemy);
        scene.remove(enemy.mesh);
    }
    enemies.length = 0;
    state.enemiesSpawned = 0;
    state.enemiesKilledThisWave = 0;
}

export function updateEnemies(dt) {
    if (!state.worldLoaded || state.isDead || state.isGamePaused) return;
    const playerPos = camera.position.clone();
    const m = state.map;

    for (const enemy of enemies) {
        if (state.dying) {
            enemy.velocity.multiplyScalar(0.9);
        } else {
            const dir = new THREE.Vector3().subVectors(playerPos, enemy.mesh.position);
            dir.y = 0; dir.normalize();
            const desired = dir.multiplyScalar(enemy.maxSpeed);
            enemy.velocity.x += (desired.x - enemy.velocity.x) * 0.15;
            enemy.velocity.z += (desired.z - enemy.velocity.z) * 0.15;
        }
        enemy.velocity.y -= GRAVITY * dt;
        enemy.collider.center.add(enemy.velocity.clone().multiplyScalar(dt));

        // Colisión con el mundo (paredes, troncos...): resbalan a lo largo del obstáculo en vez de frenarse en seco
        const worldResult = worldOctree.sphereIntersect(enemy.collider);
        if (worldResult) {
            enemy.collider.center.addScaledVector(worldResult.normal, worldResult.depth);
            if (worldResult.normal.y < 0.5) {
                const vn = enemy.velocity.dot(worldResult.normal);
                if (vn < 0) {
                    enemy.velocity.x -= worldResult.normal.x * vn;
                    enemy.velocity.z -= worldResult.normal.z * vn;
                }
            } else {
                enemy.velocity.y = 0;
            }
        }

        // Zonas seguras: no pueden entrar (se deslizan por el borde)
        const pos = enemy.collider.center;
        for (const zone of state.safeZones) {
            const dx = pos.x - zone.x, dz = pos.z - zone.z;
            const dist = Math.hypot(dx, dz);
            const minD = zone.radius + enemy.collider.radius;
            if (dist < minD) {
                const nx = dist > 0.0001 ? dx / dist : 1, nz = dist > 0.0001 ? dz / dist : 0;
                pos.x = zone.x + nx * minD;
                pos.z = zone.z + nz * minD;
                const vn = enemy.velocity.x * nx + enemy.velocity.z * nz;
                if (vn < 0) { enemy.velocity.x -= nx * vn; enemy.velocity.z -= nz * vn; }
            }
        }

        // Colisión con el jugador
        const closest = capsuleClosestPointToPoint(playerCollider, enemy.collider.center);
        const toEnemy = new THREE.Vector3().subVectors(enemy.collider.center, closest);
        const minDist = playerCollider.radius + enemy.collider.radius;
        if (toEnemy.length() < minDist) {
            const normal = toEnemy.normalize();
            enemy.collider.center.copy(closest).addScaledVector(normal, minDist);
            const velDot = enemy.velocity.dot(normal);
            if (velDot < 0) enemy.velocity.addScaledVector(normal, -velDot);
        }

        // Límites del mundo
        if (pos.x > m.maxX - 1) { pos.x = m.maxX - 1; enemy.velocity.x = 0; }
        if (pos.x < m.minX + 1) { pos.x = m.minX + 1; enemy.velocity.x = 0; }
        if (pos.z > m.maxZ - 1) { pos.z = m.maxZ - 1; enemy.velocity.z = 0; }
        if (pos.z < m.minZ + 1) { pos.z = m.minZ + 1; enemy.velocity.z = 0; }

        // Se cayó del mundo, o quedó atascado muy lejos de ti: reaparece cerca
        if (pos.y < m.yMin || Math.hypot(pos.x - playerPos.x, pos.z - playerPos.z) > SPAWN.leashDistance) {
            pos.copy(findSpawnPoint(enemy.collider.radius));
            enemy.velocity.set(0, 0, 0);
        }
        enemy.mesh.position.copy(pos);

        // Daño por contacto (por segundo, así no depende de los FPS). En zona segura no hay daño.
        if (!state.dying && !state.isDead && !state.inSafeZone &&
            enemy.mesh.position.distanceTo(playerPos) < playerCollider.radius + enemy.collider.radius + 0.1) {
            damagePlayer(CONTACT_DPS * dt);
            stopFootsteps();
        }
    }

    // Resaltar a los últimos enemigos de la oleada para encontrarlos
    if (!state.dying && state.enemiesSpawned >= state.enemiesToSpawn) {
        const shouldGlow = enemies.length <= 3 && enemies.length > 0;
        for (const enemy of enemies) {
            if (shouldGlow && !enemy.glowMesh) {
                const geo = new THREE.SphereGeometry(enemy.collider.radius * 1.2, 16, 16);
                const mat = new THREE.MeshBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.4, depthTest: false, depthWrite: false });
                enemy.glowMesh = new THREE.Mesh(geo, mat);
                enemy.glowMesh.renderOrder = 999;
                scene.add(enemy.glowMesh);
            } else if (!shouldGlow) {
                removeGlow(enemy);
            }
            if (enemy.glowMesh) enemy.glowMesh.position.copy(enemy.mesh.position);
        }
    }
}

// ---------- Muerte de enemigos y oleadas ----------
export function killEnemy(enemy) {
    const dropChance = Math.min(0.15, DROP_CHANCE_BASE + state.wave * 0.005);
    if (Math.random() < dropChance) {
        createHealthPickup(enemy.mesh.position.clone().add(new THREE.Vector3(0, 0.5, 0)));
    }
    if (enemy.isExplosive) createExplosion(enemy.mesh.position);
    removeGlow(enemy);
    scene.remove(enemy.mesh);
    enemies.splice(enemies.indexOf(enemy), 1);

    state.kills++;
    state.enemiesKilledThisWave++;
    updateUI();
    if (state.enemiesKilledThisWave >= state.enemiesToSpawn) nextWave();
}

function nextWave() {
    playWave();
    state.wave++;
    state.enemiesToSpawn += WAVE_EXTRA_ENEMIES;
    state.enemiesSpawned = 0;
    state.enemiesKilledThisWave = 0;
    state.reserveAmmo = Math.min(AMMO.maxReserve, state.reserveAmmo + AMMO.perWave); // reabastecimiento
    showWavePopup('WAVE ' + state.wave);
    updateUI();
}

export function startSpawner() {
    setInterval(() => {
        if (!state.worldLoaded || state.isDead || state.dying || state.isGamePaused) return;
        if (state.enemiesSpawned < state.enemiesToSpawn) {
            spawnEnemy();
            state.enemiesSpawned++;
        }
    }, WAVE_SPAWN_MS);
}