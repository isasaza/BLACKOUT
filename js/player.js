import * as THREE from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { camera, worldOctree } from './core.js';
import { state } from './state.js';
import { GRAVITY, LOOK, MOVE } from './config.js';
import { startFootsteps, stopFootsteps } from './audio.js';
import { updateUI, showDeathScreen, setHudTransform } from './ui.js';

// ---------- Jugador ----------
export const keyStates = {};
export const playerCollider = new Capsule(new THREE.Vector3(0, 0.35, 0), new THREE.Vector3(0, 1, 0), 0.35);
export const playerVelocity = new THREE.Vector3();
const playerDirection = new THREE.Vector3();
let playerOnFloor = false;
let spawnPoint = { x: 0, y: 0, z: 0 };

// ---------- Cámara ----------
let targetYaw = 0, targetPitch = 0, previousTargetYaw = 0;
const cameraPositionTarget = new THREE.Vector3();
const cameraPositionCurrent = new THREE.Vector3();
const ROTATION_SMOOTH = 0.12, POSITION_SMOOTH = 0.2;
let currentRoll = 0, smoothedAngularVelocity = 0;
const ROLL_INERTIA = 0.92, ROLL_STRENGTH = 2.5;
let bobbingPhase = 0;
const BOB_SPEED = 8.0, BOB_Y = 0.03, BOB_X = 0.015;
let isZoomed = false;
const NORMAL_FOV = 75, ZOOM_FOV = 45;
let lookSens = LOOK.default;     // sensibilidad del ratón (se cambia en el menú de pausa)
let recoilOffset = 0;
const RECOIL_STRENGTH = 0.025, RECOIL_DECAY = 10.0;

// ---------- Muerte ----------
const cameraVelocity = new THREE.Vector3();
const cameraCollider = new THREE.Sphere(new THREE.Vector3(), 0.2);
let deathTimer = 0;
const DEATH_DELAY = 3.0;

// ---------- API pública ----------
export function spawnAt(x, groundY, z) {
    spawnPoint = { x, y: groundY, z };
    respawn();
}

// Cambia dónde reapareces (p. ej. al activar un checkpoint) sin moverte
export function setSpawnPoint(x, y, z) {
    spawnPoint = { x, y, z };
}

export function respawnPlayer() { respawn(); }

function respawn() {
    const { x, y, z } = spawnPoint;
    playerCollider.start.set(x, y + 0.35, z);
    playerCollider.end.set(x, y + 1, z);
    playerVelocity.set(0, 0, 0);
    cameraPositionTarget.copy(playerCollider.end);
    cameraPositionCurrent.copy(playerCollider.end);
    camera.position.copy(playerCollider.end);
    camera.rotation.set(targetPitch, targetYaw, 0);   // endereza la cámara tras la animación de muerte
    previousTargetYaw = targetYaw;
    currentRoll = 0;
    smoothedAngularVelocity = 0;
    deathTimer = 0;
    isZoomed = false;
}

export function look(dx, dy) {
    const sens = isZoomed ? lookSens * LOOK.zoomFactor : lookSens;
    targetYaw -= dx * sens;
    targetPitch = Math.max(-Math.PI / 2.5, Math.min(Math.PI / 2.5, targetPitch - dy * sens));
}
// t va de 0 a 1 (el slider de la pausa)
export function setLookSensitivity(t) {
    lookSens = LOOK.min + Math.max(0, Math.min(1, t)) * (LOOK.max - LOOK.min);
}
export function getLookSensitivity01() {
    return (lookSens - LOOK.min) / (LOOK.max - LOOK.min);
}
export function setZoom(value) { isZoomed = value; }
export function addRecoil() { recoilOffset = Math.min(0.2, recoilOffset + RECOIL_STRENGTH); }

export function damagePlayer(amount) {
    if (state.dying || state.isDead || amount <= 0) return;
    state.health -= amount;
    updateUI();
    if (state.health <= 0) startDying();
}

export function healPlayer(amount) {
    state.health = Math.min(100, state.health + amount);
    updateUI();
}

export function startDying() {
    if (state.dying || state.isDead) return;
    state.dying = true;
    state.health = 0;
    updateUI();
    stopFootsteps();
    cameraVelocity.copy(playerVelocity);
    cameraVelocity.y += 2;
    cameraCollider.center.copy(camera.position);
    cameraPositionTarget.copy(camera.position);
    cameraPositionCurrent.copy(camera.position);
    deathTimer = 0;
    isZoomed = false;
}

// ---------- Movimiento ----------
function getForwardVector() {
    camera.getWorldDirection(playerDirection);
    playerDirection.y = 0; playerDirection.normalize();
    return playerDirection;
}
function getSideVector() {
    camera.getWorldDirection(playerDirection);
    playerDirection.y = 0; playerDirection.normalize();
    playerDirection.cross(camera.up);
    return playerDirection;
}

// La velocidad se acerca rápido a la que pides (en vez de acumularse y deslizar):
// arrancas y frenas casi al instante, y en diagonal no corres más.
export function controls(dt) {
    let ax = 0, az = 0;
    if (keyStates['KeyW']) az += 1;
    if (keyStates['KeyS']) az -= 1;
    if (keyStates['KeyD']) ax += 1;
    if (keyStates['KeyA']) ax -= 1;
    const hasInput = ax !== 0 || az !== 0;

    let wishX = 0, wishZ = 0;
    if (hasInput) {
        const len = Math.hypot(ax, az);
        ax /= len; az /= len;
        const f = getForwardVector(); const fx = f.x, fz = f.z;
        const s = getSideVector();    const sx = s.x, sz = s.z;
        wishX = (fx * az + sx * ax) * MOVE.speed;
        wishZ = (fz * az + sz * ax) * MOVE.speed;
    }

    if (playerOnFloor) {
        const k = 1 - Math.exp(-MOVE.groundResponse * dt);
        playerVelocity.x += (wishX - playerVelocity.x) * k;
        playerVelocity.z += (wishZ - playerVelocity.z) * k;
    } else if (hasInput) {
        const k = 1 - Math.exp(-MOVE.airResponse * dt);
        playerVelocity.x += (wishX - playerVelocity.x) * k;
        playerVelocity.z += (wishZ - playerVelocity.z) * k;
    } else {
        const drag = Math.exp(-MOVE.airDrag * dt);
        playerVelocity.x *= drag;
        playerVelocity.z *= drag;
    }
    if (playerOnFloor && keyStates['Space']) playerVelocity.y = MOVE.jump;

    if (hasInput && playerOnFloor) startFootsteps();
    else stopFootsteps();
}

function playerCollisions() {
    const result = worldOctree.capsuleIntersect(playerCollider);
    playerOnFloor = false;
    if (result) {
        playerOnFloor = result.normal.y > 0;
        if (!playerOnFloor) playerVelocity.addScaledVector(result.normal, -result.normal.dot(playerVelocity));
        playerCollider.translate(result.normal.multiplyScalar(result.depth));
    }
}

export function updatePlayer(dt) {
    if (state.dying || state.isDead) return;
    if (!playerOnFloor) playerVelocity.y -= GRAVITY * dt;
    playerCollider.translate(playerVelocity.clone().multiplyScalar(dt));
    playerCollisions();
    cameraPositionTarget.copy(playerCollider.end);
}

export function teleportIfOutOfBounds() {
    if (camera.position.y < state.map.yMin - 10) respawn();
}

// ---------- Cámara (rotación suave, inclinación, balanceo, FOV) ----------
export function updateCamera(dt) {
    const rotLerp = 1 - Math.exp(-ROTATION_SMOOTH * dt * 60);
    camera.rotation.y += (targetYaw - camera.rotation.y) * rotLerp;
    camera.rotation.x += (targetPitch - camera.rotation.x) * rotLerp;
    camera.rotation.x += recoilOffset;
    recoilOffset *= Math.exp(-RECOIL_DECAY * dt);
    if (Math.abs(recoilOffset) < 0.0001) recoilOffset = 0;

    const deltaYaw = targetYaw - previousTargetYaw;
    smoothedAngularVelocity += (deltaYaw - smoothedAngularVelocity) * (1 - ROLL_INERTIA);
    const targetRoll = THREE.MathUtils.clamp(smoothedAngularVelocity * ROLL_STRENGTH, -0.15, 0.15);
    const rollLerp = 1 - Math.exp(-0.08 * dt * 60);
    currentRoll += (targetRoll - currentRoll) * rollLerp;
    camera.rotation.z = currentRoll;
    previousTargetYaw = targetYaw;

    const speed = playerVelocity.length();
    const isMoving = speed > 0.5 && playerOnFloor;
    if (isMoving) bobbingPhase += dt * BOB_SPEED * speed;
    else bobbingPhase += dt * 4.0 * (0 - bobbingPhase);
    const bobY = Math.sin(bobbingPhase) * BOB_Y;
    const bobX = Math.cos(bobbingPhase * 0.5) * BOB_X;

    const posLerp = 1 - Math.exp(-POSITION_SMOOTH * dt * 60);
    cameraPositionCurrent.lerp(cameraPositionTarget, posLerp);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    camera.position.copy(cameraPositionCurrent).addScaledVector(right, bobX).addScaledVector(up, bobY);

    const baseFov = NORMAL_FOV + speed * 0.8;
    const finalFov = isZoomed ? ZOOM_FOV : baseFov;
    camera.fov += (finalFov - camera.fov) * 0.1;
    camera.updateProjectionMatrix();

    setHudTransform(`translate(${bobX * 30}px, ${bobY * 40}px) rotate(${currentRoll * 8}deg)`);
}

// ---------- Animación de muerte (la cámara cae y rueda) ----------
export function updateDying(dt) {
    cameraVelocity.y -= GRAVITY * dt;
    const deltaMove = cameraVelocity.clone().multiplyScalar(dt);
    cameraCollider.center.copy(camera.position).add(deltaMove);
    const result = worldOctree.sphereIntersect(cameraCollider);
    if (result) {
        cameraCollider.center.addScaledVector(result.normal, result.depth);
        cameraVelocity.addScaledVector(result.normal, -result.normal.dot(cameraVelocity) * 1.2);
        cameraVelocity.multiplyScalar(0.5);
    }
    camera.position.copy(cameraCollider.center);
    camera.rotation.x += cameraVelocity.length() * dt * 0.5;
    camera.rotation.z += cameraVelocity.x * dt * 2;

    deathTimer += dt;
    if (deathTimer >= DEATH_DELAY) { state.dying = false; showDeathScreen(); }

    camera.fov += (NORMAL_FOV - camera.fov) * 0.1;
    camera.updateProjectionMatrix();
    setHudTransform('translate(0px, 0px) rotate(0deg)');
}