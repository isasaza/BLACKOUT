import { AMMO } from './config.js';

// Estado compartido del juego (un solo objeto que todos los módulos leen/escriben)
export const state = {
    worldLoaded: false,
    isDead: false,
    dying: false,
    isGamePaused: false,

    health: 100,
    kills: 0,
    wave: 1,
    ammo: AMMO.mag,
    reserveAmmo: AMMO.startReserve,
    gameSeconds: 0,

    enemiesToSpawn: 5,
    enemiesSpawned: 0,
    enemiesKilledThisWave: 0,

    // Puntos de control y zonas seguras (los rellena landmarks.js)
    checkpoints: [],
    safeZones: [],
    lastCheckpoint: null,
    inSafeZone: false,

    // Datos del mundo para dibujar el mapa grande (los rellena world.js)
    layout: { tiles: [], trees: [] },

    // Se rellena al cargar el mapa (ver world.js)
    map: {
        boundary: 24,
        minX: -24, maxX: 24, minZ: -24, maxZ: 24,
        yMin: -10,
        spawnY: 3,
        groundY: 0,
        yMax: 50,
        radarRange: 45,
    },
};