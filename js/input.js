import { state } from './state.js';
import { LOOK } from './config.js';
import { keyStates, look, setZoom, setLookSensitivity } from './player.js';
import { shoot, reload } from './weapons.js';
import { toggleTorch } from './torch.js';
import { showFullMap } from './fullmap.js';
import { continueFromCheckpoint } from './landmarks.js';
import {
    setSfxVolume, getSfxVolume, stopFootsteps, pauseAllAudio, resumeAudio,
} from './audio.js';

const $ = (id) => document.getElementById(id);
const blocked = () => !state.worldLoaded || state.isDead || state.dying || state.isGamePaused;

// ---------- Teclado y ratón ----------
document.addEventListener('keydown', (e) => {
    if (e.code === 'Tab') {                    // mantén TAB para ver el mapa
        e.preventDefault();
        if (!blocked()) showFullMap(true);
        return;
    }
    if (blocked()) return;
    keyStates[e.code] = true;
    if (e.code === 'KeyR') reload();
    if (e.code === 'KeyF' && !e.repeat) toggleTorch();   // linterna
});
document.addEventListener('keyup', (e) => {
    keyStates[e.code] = false;
    if (e.code === 'Tab') { e.preventDefault(); showFullMap(false); }
});
window.addEventListener('blur', () => showFullMap(false));

document.body.addEventListener('click', () => {
    if (blocked()) return;
    document.body.requestPointerLock();
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('mousedown', (e) => {
    if (blocked()) return;
    if (e.button === 0) shoot();
    else if (e.button === 2 && document.pointerLockElement === document.body) setZoom(true);
});
document.addEventListener('mouseup', (e) => { if (e.button === 2) setZoom(false); });

document.body.addEventListener('mousemove', (e) => {
    if (blocked() || document.pointerLockElement !== document.body) return;
    look(e.movementX, e.movementY);
});

// ---------- Pausa ----------
const pauseMenu = $('pauseMenu');
const startPrompt = $('startPrompt');
const pauseSlider = $('pauseSfxVolume');
const pauseValue = $('pauseSfxValue');
const lookSlider = $('pauseLookSens');
const lookValue = $('pauseLookValue');
let pausedAt = 0;

function syncSlider() {
    pauseSlider.value = Math.round(getSfxVolume() * 100);
    pauseValue.innerText = pauseSlider.value + '%';
}

// ---------- Sensibilidad del ratón (se recuerda entre partidas) ----------
const LOOK_KEY = 'blackoutLookSens';
const lookDefault = Math.round(((LOOK.default - LOOK.min) / (LOOK.max - LOOK.min)) * 100);

function applyLook(value, save) {
    lookSlider.value = value;
    lookValue.innerText = value + '%';
    setLookSensitivity(value / 100);
    if (save) { try { localStorage.setItem(LOOK_KEY, String(value)); } catch (e) { /* sin almacenamiento */ } }
}
(function initLook() {
    let saved = NaN;
    try { saved = parseInt(localStorage.getItem(LOOK_KEY), 10); } catch (e) { /* sin almacenamiento */ }
    applyLook(Number.isFinite(saved) ? Math.max(0, Math.min(100, saved)) : lookDefault, false);
})();
lookSlider.addEventListener('input', () => applyLook(parseInt(lookSlider.value, 10), true));

function pauseGame() {
    if (state.isGamePaused) return;
    stopFootsteps();
    pauseAllAudio();
    showFullMap(false);
    state.isGamePaused = true;
    pausedAt = performance.now();
    pauseMenu.style.display = 'flex';
    document.exitPointerLock();
    syncSlider();
}

// Pantalla inicial "CLIC PARA JUGAR": deja el juego en espera hasta el primer clic
export function showStartPrompt() {
    state.isGamePaused = true;
    pausedAt = performance.now();
    startPrompt.style.display = 'flex';
}
startPrompt.addEventListener('click', (e) => { e.stopPropagation(); resumeGame(); });

function resumeGame() {
    startPrompt.style.display = 'none';
    state.isGamePaused = false;
    resumeAudio();
    pauseMenu.style.display = 'none';
    if (!state.isDead && !state.dying) document.body.requestPointerLock();
}

document.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape') return;
    e.preventDefault();
    if (!state.worldLoaded || state.isDead || state.dying) return;
    if (startPrompt.style.display === 'flex') return;   // en la pantalla inicial Esc no hace nada
    if (!state.isGamePaused) pauseGame();
    else if (performance.now() - pausedAt > 250) resumeGame();
});

// Al pulsar ESC el navegador suelta el puntero (y a veces no envía el keydown),
// así que también abrimos la pausa cuando se pierde el bloqueo del puntero.
document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === document.body) return;
    setZoom(false);
    if (state.worldLoaded && !state.isDead && !state.dying) pauseGame();
});

pauseSlider.addEventListener('input', () => {
    pauseValue.innerText = pauseSlider.value + '%';
    setSfxVolume(pauseSlider.value / 100);
});
$('pauseResetBtn').addEventListener('click', () => {
    setSfxVolume(0.7);
    syncSlider();
    applyLook(lookDefault, true);
});
$('pauseResumeBtn').addEventListener('click', resumeGame);
$('pauseExitBtn').addEventListener('click', () => {
    pauseAllAudio();
    window.location.href = 'index.html';
});

// ---------- Pantalla de muerte ----------
$('continueButton').addEventListener('click', () => {
    if (continueFromCheckpoint()) document.body.requestPointerLock();
});
$('restartButton').addEventListener('click', () => location.reload());
$('exitButton').addEventListener('click', () => { window.location.href = 'index.html'; });