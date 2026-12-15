import * as THREE from 'three';
import { WorldCollider } from './collider.js';
import { RENDER } from './config.js';

// ---------- Escena, cámara y renderer ----------
export const scene = new THREE.Scene();

export const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 1000);
camera.rotation.order = 'YXZ';

export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, RENDER.maxPixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = RENDER.toneMappingExposure;
document.body.appendChild(renderer.domElement);

// ---------- Luces ----------
export const hemi = new THREE.HemisphereLight(0x88ccff, 0x444444, 1.0);
export const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.castShadow = true;
sun.shadow.mapSize.set(RENDER.shadowMapSize, RENDER.shadowMapSize);
const d = RENDER.shadowDistance;
Object.assign(sun.shadow.camera, { left: -d, right: d, top: d, bottom: -d, near: 1, far: 200 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.05;
scene.add(hemi, sun, sun.target);

// La "cámara de sombras" sigue al jugador, así el mapa grande tiene sombras nítidas
const SUN_OFFSET = new THREE.Vector3(10, 40, 20);
export function followWithSun(pos) {
    sun.target.position.copy(pos);
    sun.position.copy(pos).add(SUN_OFFSET);
}

// ---------- Colisiones del mundo (ver collider.js) ----------
export const worldOctree = new WorldCollider();

window.addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
});