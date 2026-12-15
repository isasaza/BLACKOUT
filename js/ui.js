import * as THREE from 'three';
import { state } from './state.js';
import { renderer, camera } from './core.js';
import { startLowHealth, stopLowHealth } from './audio.js';

const $ = (id) => document.getElementById(id);
const el = {
    loading: $('loading'),
    loadBar: $('loadBar'),
    loadFill: $('loadFill'),
    loadPct: $('loadPct'),
    healthText: $('healthText'),
    healthFill: $('healthFill'),
    kills: $('killsText'),
    wave: $('waveText'),
    cp: $('cpText'),
    ammo: $('ammo'),
    ammoSmall: $('ammoSmall'),
    timer: $('timer'),
    vignette: $('damageVignette'),
    hud: $('hud'),
    hitmarker: $('hitmarker'),
    crosshair: $('crosshair'),
    wavePopup: $('wavePopup'),
    toast: $('toast'),
    safeBadge: $('safeBadge'),
    death: $('deathScreen'),
    deathWave: $('deathWave'),
    deathTime: $('deathTime'),
    deathKills: $('deathKills'),
    continueBtn: $('continueButton'),
    radar: $('radar'),
};

const formatTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

// ---------- HUD ----------
const last = {};
function setText(key, node, value) {
    if (last[key] !== value) { last[key] = value; node.textContent = value; }
}
function setStyle(key, node, prop, value) {
    if (last[key] !== value) { last[key] = value; node.style[prop] = value; }
}

let lowHealthPlaying = false;

export function updateUI() {
    const hp = Math.max(0, state.health);
    setText('hp', el.healthText, Math.floor(hp));
    setStyle('hpFill', el.healthFill, 'width', hp + '%');
    setText('kills', el.kills, state.kills);
    setText('wave', el.wave, state.wave);
    setText('ammo', el.ammo, state.ammo);
    setText('ammoSmall', el.ammoSmall, '/ ' + state.reserveAmmo);
    setStyle('ammoColor', el.ammo, 'color', state.ammo === 0 ? '#cf0000' : '');

    let activeCp = 0;
    for (const c of state.checkpoints) if (c.active) activeCp++;
    setText('cp', el.cp, activeCp + '/' + state.checkpoints.length);

    const vig = state.health < 40 ? Math.min(1, (40 - state.health) / 40) * 0.8 : 0;
    setStyle('vig', el.vignette, 'opacity', vig);
    const sat = state.health < 20 ? Math.max(0, state.health / 20) : 1;
    setStyle('sat', renderer.domElement, 'filter', `saturate(${sat})`);

    if (state.health < 40 && state.health > 0) {
        if (!lowHealthPlaying) { startLowHealth(); lowHealthPlaying = true; }
    } else if (lowHealthPlaying) {
        stopLowHealth();
        lowHealthPlaying = false;
    }
}

export function setHudTransform(value) {
    setStyle('hudT', el.hud, 'transform', value);
}

export function startTimer() {
    setInterval(() => {
        if (!state.worldLoaded || state.isDead || state.dying || state.isGamePaused) return;
        state.gameSeconds++;
        el.timer.textContent = formatTime(state.gameSeconds);
    }, 1000);
}

// ---------- Carga ----------
// Si el servidor no informa el tamaño total (p. ej. respuesta comprimida), la barra pasa a modo "indeterminado"
export function setLoadProgress(loaded, total) {
    if (!el.loadBar) return;
    if (total > 0 && loaded <= total) {
        const pct = Math.round((loaded / total) * 100);
        el.loadBar.classList.remove('indeterminate');
        el.loadFill.style.width = pct + '%';
        el.loadPct.textContent = pct + '%';
    } else {
        el.loadBar.classList.add('indeterminate');
        el.loadPct.textContent = (loaded / 1048576).toFixed(1) + ' MB';
    }
}
export function hideLoading() { el.loading.style.display = 'none'; }
export function showLoadError(message) {
    el.loading.innerHTML = `<div class="skull">⚠️</div><div style="font-size:20px;max-width:600px;text-align:center;padding:0 20px">${message}</div>`;
}

// ---------- Muerte ----------
export function showDeathScreen() {
    state.isDead = true;
    el.death.style.display = 'flex';
    el.deathWave.innerText = state.wave;
    el.deathTime.innerText = formatTime(state.gameSeconds);
    el.deathKills.innerText = state.kills;
    // Solo se ofrece continuar si activaste algún punto de control
    el.continueBtn.style.display = state.lastCheckpoint ? 'inline-block' : 'none';
    document.exitPointerLock();
}
export function hideDeathScreen() { el.death.style.display = 'none'; }

// ---------- Efectos de UI ----------
let hitTimer = null;
export function showHitmarker() {
    el.crosshair.style.display = 'none';
    el.hitmarker.style.display = 'block';
    clearTimeout(hitTimer);
    hitTimer = setTimeout(() => {
        el.hitmarker.style.display = 'none';
        el.crosshair.style.display = 'block';
    }, 150);
}

let waveTimer = null;
export function showWavePopup(text) {
    el.wavePopup.innerHTML = text;
    el.wavePopup.style.opacity = 1;
    clearTimeout(waveTimer);
    waveTimer = setTimeout(() => { el.wavePopup.style.opacity = 0; }, 2000);
}

// Aviso pequeño arriba (checkpoints, zonas seguras, pistas)
let toastTimer = null;
export function showToast(title, sub = '') {
    el.toast.innerHTML = `<div class="toast-title">${title}</div>` + (sub ? `<div class="toast-sub">${sub}</div>` : '');
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), 3400);
}

export function setSafeBadge(on) {
    el.safeBadge.classList.toggle('on', on);
}

// ---------- Radar ----------
const dots = [];
const forward = new THREE.Vector3();
export function updateRadar(enemies) {
    forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    forward.y = 0; forward.normalize();
    const range = state.map.radarRange;
    const half = 60; // el radar mide 120px
    let n = 0;
    for (const enemy of enemies) {
        const dx = enemy.mesh.position.x - camera.position.x;
        const dz = enemy.mesh.position.z - camera.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > range) continue;
        const angle = Math.atan2(dz, dx) - Math.atan2(forward.z, forward.x);
        let dot = dots[n];
        if (!dot) {
            dot = document.createElement('div');
            dot.className = 'radar-dot';
            el.radar.appendChild(dot);
            dots[n] = dot;
        }
        dot.style.display = 'block';
        dot.style.left = (half + Math.sin(angle) * (dist / range) * half) + 'px';
        dot.style.top = (half - Math.cos(angle) * (dist / range) * half) + 'px';
        n++;
    }
    for (let i = n; i < dots.length; i++) dots[i].style.display = 'none';
}