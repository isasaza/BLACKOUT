import * as THREE from 'three';
import { scene, camera } from './core.js';
import { playExplosion } from './audio.js';
import { damagePlayer } from './player.js';

// ---------- Impactos de bala (marca + chispas) ----------
const decalTexture = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(32, 32, 28, 0, Math.PI * 2); ctx.fill();
    const g = ctx.createRadialGradient(32, 32, 24, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(canvas);
})();

const decalGeo = new THREE.PlaneGeometry(0.4, 0.4);
const decalMat = new THREE.MeshBasicMaterial({
    map: decalTexture, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4,
});
const sparkGeo = new THREE.BoxGeometry(0.03, 0.03, 0.12);
const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffaa00 });
const sparks = [];

export function createBulletImpact(position, normal, placeDecal = true) {
    if (placeDecal) {
        const decal = new THREE.Mesh(decalGeo, decalMat);
        decal.position.copy(position).addScaledVector(normal, 0.02);
        decal.lookAt(position.clone().add(normal));
        scene.add(decal);
        setTimeout(() => scene.remove(decal), 10000);
    }
    for (let i = 0; i < 8; i++) {
        const spark = new THREE.Mesh(sparkGeo, sparkMat);
        spark.position.copy(position);
        const dir = new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2).normalize();
        if (dir.dot(normal) < 0.2) dir.reflect(normal).normalize();
        spark.userData = { velocity: dir.multiplyScalar(4 + Math.random() * 5), life: 0.3 + Math.random() * 0.2, age: 0 };
        scene.add(spark);
        sparks.push(spark);
    }
}

export function updateSparks(dt) {
    for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.userData.age += dt;
        if (s.userData.age >= s.userData.life) {
            scene.remove(s);
            sparks.splice(i, 1);
        } else {
            s.position.addScaledVector(s.userData.velocity, dt);
            s.scale.setScalar(1 - s.userData.age / s.userData.life);
        }
    }
}

// ---------- Explosiones ----------
const explosionGeo = new THREE.SphereGeometry(0.7, 16, 16);
const explosions = [];
const EXPLOSION_RADIUS = 5.5;

export function createExplosion(position) {
    playExplosion();
    const material = new THREE.MeshBasicMaterial({ color: 0xff6600, transparent: true, opacity: 0.9, depthWrite: false });
    const mesh = new THREE.Mesh(explosionGeo, material);
    mesh.position.copy(position);
    scene.add(mesh);
    explosions.push({ mesh, age: 0, maxAge: 1.0, radius: 0.7, maxRadius: EXPLOSION_RADIUS });

    const dist = camera.position.distanceTo(position);
    if (dist < EXPLOSION_RADIUS) damagePlayer(Math.max(0, 40 * (1 - dist / EXPLOSION_RADIUS)));
}

export function updateExplosions(dt) {
    for (let i = explosions.length - 1; i >= 0; i--) {
        const e = explosions[i];
        e.age += dt;
        if (e.age >= e.maxAge) {
            scene.remove(e.mesh);
            e.mesh.material.dispose();
            explosions.splice(i, 1);
        } else {
            const t = e.age / e.maxAge;
            e.mesh.scale.setScalar(e.radius + (e.maxRadius - e.radius) * t);
            e.mesh.material.opacity = 0.9 * (1 - t);
        }
    }
}