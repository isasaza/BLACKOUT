// Estado compartido del juego (un solo objeto que todos los módulos leen/escriben)
export const state = {
    worldLoaded: false,
    isDead: false,
    dying: false,
    isGamePaused: false,

    health: 100,
    kills: 0,
    wave: 1,
    ammo: 30,
    reserveAmmo: 30,
    gameSeconds: 0,

    enemiesToSpawn: 5,
    enemiesSpawned: 0,
    enemiesKilledThisWave: 0,

    // Se rellena al cargar el mapa (ver world.js)
    map: {
        boundary: 24,
        yMin: -10,
        spawnY: 3,
        radarRange: 30,
    },
};