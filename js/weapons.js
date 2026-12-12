import * as THREE from 'three';
import { scene, camera, worldOctree } from './core.js';
import { state } from './state.js';
import { playGun, playReload } from './audio.js';
import { addRecoil } from './player.js';
import { updateUI, showHitmarker } from './ui.js';
import { enemies, killEnemy } from './enemies.js';
import { createBulletImpact } from './effects.js';

const MAG_SIZE = 30;
const BULLET_SPEED = 70, BULLET_RADIUS = 0.12, STEP_SIZE = 0.2, BULLET_DAMAGE = 50;

const bullets = [];
const bulletGeometry = new THREE.SphereGeometry(0.08, 8, 8);
const bulletMaterial = new THREE.MeshBasicMaterial({ color: 0xffff00 });
const aim = new THREE.Vector3();

export function reload() {
    if (state.ammo === MAG_SIZE) return;
    playReload();
    state.ammo = MAG_SIZE;
    state.reserveAmmo = MAG_SIZE;
    updateUI();
}

export function shoot() {
    if (!state.worldLoaded || state.isDead || state.dying || state.ammo <= 0 || state.isGamePaused) return;
    state.ammo--;
    updateUI();
    playGun();
    addRecoil();

    const mesh = new THREE.Mesh(bulletGeometry, bulletMaterial);
    camera.getWorldDirection(aim);
    mesh.position.copy(camera.position);
    scene.add(mesh);
    bullets.push({ mesh, velocity: aim.clone().multiplyScalar(BULLET_SPEED) });
}

export function updateBullets(dt) {
    if (!state.worldLoaded || state.isDead || state.isGamePaused) return;

    for (let i = bullets.length - 1; i >= 0; i--) {
        const bullet = bullets[i];
        const dir = bullet.velocity.clone().normalize();
        const pos = bullet.mesh.position.clone();
        let remaining = BULLET_SPEED * dt;
        let hit = false, hitEnemy = null;
        const hitPoint = new THREE.Vector3(), hitNormal = new THREE.Vector3();

        // La bala avanza en pasos pequeños para no atravesar paredes ni enemigos
        while (remaining > 0 && !hit) {
            const step = Math.min(STEP_SIZE, remaining);
            pos.addScaledVector(dir, step);
            const sphere = new THREE.Sphere(pos.clone(), BULLET_RADIUS);

            const worldResult = worldOctree.sphereIntersect(sphere);
            if (worldResult) {
                hit = true;
                hitPoint.copy(pos);
                hitNormal.copy(worldResult.normal);
                break;
            }
            for (const enemy of enemies) {
                if (enemy.collider.intersectsSphere(sphere)) {
                    hit = true;
                    hitEnemy = enemy;
                    hitPoint.copy(pos);
                    hitNormal.subVectors(pos, enemy.mesh.position).normalize();
                    break;
                }
            }
            remaining -= step;
        }

        if (hit) {
            if (hitEnemy) {
                showHitmarker();
                hitEnemy.health -= BULLET_DAMAGE;
                createBulletImpact(hitPoint, hitNormal, false);
                if (hitEnemy.health <= 0) killEnemy(hitEnemy);
            } else {
                createBulletImpact(hitPoint, hitNormal, true);
            }
            scene.remove(bullet.mesh);
            bullets.splice(i, 1);
        } else {
            bullet.mesh.position.copy(pos);
            if (pos.distanceTo(camera.position) > 200) {
                scene.remove(bullet.mesh);
                bullets.splice(i, 1);
            }
        }
    }
}