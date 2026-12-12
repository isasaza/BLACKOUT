import { state } from './state.js';

const FOLDER = './Audios/';
// OJO: los nombres distinguen mayúsculas en GitHub Pages / Linux
const FILES = {
    gun: 'Disparos.mp3',
    reload: 'Recarga.mp3',
    health: 'Vida.mp3',
    explosion: 'BA.mp3',
    lowHealth: 'perdiendoVida.mp3',
    footsteps: 'Pasos.mp3',
    wave: 'wave.mp3',
    rain: 'Lluvia.mp3',
};
// Mezcla relativa entre sonidos (0..1); el volumen final = mezcla * volumen general
const MIX = { gun: 0.6, reload: 1, health: 1, explosion: 1, lowHealth: 0.75, footsteps: 0.4, wave: 1, rain: 0.6 };
const LOOPS = ['lowHealth', 'footsteps', 'rain'];

const sounds = {};
for (const name of Object.keys(FILES)) {
    const a = new Audio(FOLDER + FILES[name]);
    a.loop = LOOPS.includes(name);
    sounds[name] = a;
}
sounds.footsteps.playbackRate = 2;

let master = 0.7;
let rainLevel = 0;

// Usa el volumen de efectos guardado en el menú principal (index.html)
try {
    const cfg = JSON.parse(localStorage.getItem('zombieAudioConfig'));
    if (cfg && typeof cfg.sfx === 'number') master = cfg.sfx / 100;
} catch (e) { /* no hay configuración guardada */ }

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const ignore = () => { };

function applyVolumes() {
    for (const name of Object.keys(sounds)) sounds[name].volume = clamp01(MIX[name] * master);
    sounds.rain.volume = clamp01(MIX.rain * master * rainLevel);
}
applyVolumes();

function restart(a) { a.currentTime = 0; a.play().catch(ignore); }
function playClone(a) { const s = a.cloneNode(); s.volume = a.volume; s.play().catch(ignore); }

export function setSfxVolume(v) { master = clamp01(v); applyVolumes(); }
export function getSfxVolume() { return master; }

export const playGun = () => playClone(sounds.gun);
export const playReload = () => restart(sounds.reload);
export const playHealth = () => restart(sounds.health);
export const playExplosion = () => playClone(sounds.explosion);
export const playWave = () => restart(sounds.wave);

export function startFootsteps() { if (sounds.footsteps.paused) sounds.footsteps.play().catch(ignore); }
export function stopFootsteps() {
    if (!sounds.footsteps.paused) { sounds.footsteps.pause(); sounds.footsteps.currentTime = 0; }
}

export function startLowHealth() { sounds.lowHealth.play().catch(ignore); }
export function stopLowHealth() { sounds.lowHealth.pause(); sounds.lowHealth.currentTime = 0; }

export function pauseAllAudio() { sounds.footsteps.pause(); sounds.lowHealth.pause(); }
export function resumeAudio() {
    if (state.health < 40 && state.health > 0) sounds.lowHealth.play().catch(ignore);
}

// Sonido de lluvia: level 0..1 (lo llama el sistema de clima cada frame)
let lastRainTry = 0;
export function setRain(level) {
    rainLevel = level;
    sounds.rain.volume = clamp01(MIX.rain * master * level);
    if (level > 0.01) {
        const now = performance.now();
        if (sounds.rain.paused && now - lastRainTry > 1000) {
            lastRainTry = now;
            sounds.rain.play().catch(ignore);
        }
    } else if (!sounds.rain.paused) {
        sounds.rain.pause();
    }
}