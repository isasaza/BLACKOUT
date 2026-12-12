import * as THREE from 'three';
import { scene, camera } from './core.js';
import { healPlayer } from './player.js';
import { playHealth } from './audio.js';

const PICKUP_LIFETIME = 15, PICKUP_RADIUS = 1.5, HEAL_AMOUNT = 25;
export const DROP_CHANCE_BASE = 0.05;

const heartTexture = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.font = '50px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('❤️', 32, 32);
    return new THREE.CanvasTexture(canvas);
})();

const pickups = [];

export function createHealthPickup(position) {
    const material = new THREE.SpriteMaterial({ map: heartTexture, color: 0x00ff88, depthTest: false, depthWrite: false });
    const sprite = new THREE.Sprite(material);
    sprite.position.copy(position);
    sprite.scale.set(0.8, 0.8, 0.8);
    scene.add(sprite);
    pickups.push({ sprite, age: 0, pulsePhase: Math.random() * Math.PI * 2 });
}

function removePickup(index) {
    const p = pickups[index];
    scene.remove(p.sprite);
    p.sprite.material.dispose();
    pickups.splice(index, 1);
}

export function updatePickups(dt) {
    for (let i = pickups.length - 1; i >= 0; i--) {
        const p = pickups[i];
        p.age += dt;
        if (p.age >= PICKUP_LIFETIME) { removePickup(i); continue; }
        const pulse = 1 + Math.sin(p.age * 5 + p.pulsePhase) * 0.1;
        p.sprite.scale.set(0.8 * pulse, 0.8 * pulse, 1);
        if (p.sprite.position.distanceTo(camera.position) < PICKUP_RADIUS) {
            healPlayer(HEAL_AMOUNT);
            playHealth();
            removePickup(i);
        }
    }
}