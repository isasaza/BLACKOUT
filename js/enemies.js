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

// Busca un punto de calle: lejos del jugador, con suelo debajo y sin techos ni muros encima.
const spawnRay = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
const spawnProbe = new THREE.Sphere(new THREE.Vector3(), 0.5);

function findSpawnPoint(radius) {
    const { boundary, spawnY, groundY, yMax } = state.map;
    for (let i = 0; i < SPAWN.attempts; i++) {
        const x = (Math.random() * 2 - 1) * boundary;
        const z = (Math.random() * 2 - 1) * boundary;
        if (Math.hypot(x - camera.position.x, z - camera.position.z) < SPAWN.minDistance) continue;

        spawnRay.origin.set(x, yMax, z);
        const hit = worldOctree.rayIntersect(spawnRay);
        if (!hit || hit.position.y > groundY + SPAWN.groundTolerance) continue; // sin suelo, o es un techo

        const y = hit.position.y + radius + 0.3;
        spawnProbe.center.set(x, y, z);
        spawnProbe.radius = radius;
        if (worldOctree.sphereIntersect(spawnProbe)) continue;                  // dentro de un muro
        return new THREE.Vector3(x, y, z);
    }
    // Plan B (si el mapa no cumple lo anterior): anillo aleatorio como antes
    const distFactor = 0.5 + Math.random() * 1.5;
    const angle = Math.random() * Math.PI * 2;
    return new THREE.Vector3(Math.cos(angle) * boundary * distFactor, spawnY, Math.sin(angle) * boundary * distFactor);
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

export function updateEnemies(dt) {
    if (!state.worldLoaded || state.isDead || state.isGamePaused) return;
    const playerPos = camera.position.clone();
    const { boundary, yMin, spawnY } = state.map;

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

        // Colisión con el mundo
        const worldResult = worldOctree.sphereIntersect(enemy.collider);
        if (worldResult) {
            enemy.collider.center.addScaledVector(worldResult.normal, worldResult.depth);
            if (worldResult.normal.y < 0.5) { enemy.velocity.x = 0; enemy.velocity.z = 0; }
            else enemy.velocity.y = 0;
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

        // Límites del mapa
        const pos = enemy.collider.center;
        if (pos.x > boundary) { pos.x = boundary; enemy.velocity.x = 0; }
        if (pos.x < -boundary) { pos.x = -boundary; enemy.velocity.x = 0; }
        if (pos.z > boundary) { pos.z = boundary; enemy.velocity.z = 0; }
        if (pos.z < -boundary) { pos.z = -boundary; enemy.velocity.z = 0; }
        if (pos.y < yMin) {
            pos.set((Math.random() - 0.5) * boundary * 2, spawnY, (Math.random() - 0.5) * boundary * 2);
            enemy.velocity.set(0, 0, 0);
        }
        if (Math.hypot(pos.x, pos.z) > boundary * 1.5) {
            pos.set((Math.random() - 0.5) * boundary, spawnY, (Math.random() - 0.5) * boundary);
            enemy.velocity.set(0, 0, 0);
        }
        enemy.mesh.position.copy(pos);

        // Daño por contacto (por segundo, así no depende de los FPS)
        if (!state.dying && !state.isDead &&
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