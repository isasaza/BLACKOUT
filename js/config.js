// ============================================================
//  Ajustes rápidos del juego. Cambia valores aquí sin tocar
//  el resto del código.
// ============================================================

export const GRAVITY = 30;

// Render / sombras
export const RENDER = {
    toneMappingExposure: 0.9,  // más bajo = más oscuro
    shadowMapSize: 2048,       // calidad de las sombras (1024 / 2048 / 4096)
    shadowDistance: 40,        // radio alrededor del jugador donde se dibujan sombras
    maxPixelRatio: 1.5,        // baja a 1 si va lento en pantallas retina
};

// Niebla (FogExp2: la densidad va de 0 a ~0.1)
export const FOG = {
    dayDensity: 0.022,
    nightDensity: 0.035,
    rainExtra: 0.012,          // niebla extra cuando llueve
};

// Clima
export const WEATHER = {
    baseChange: [30, 70],      // segundos entre día <-> noche
    rainChange: [40, 100],     // segundos entre lluvia <-> sin lluvia
    lightning: true,           // relámpagos durante la lluvia fuerte
};

// Enemigos
export const ENEMY_TYPES = {
    normal: { color: 0xff0000, radius: 0.5,  speed: 4.5, health: 100 },
    speedy: { color: 0x00ff00, radius: 0.35, speed: 6.0, health: 200 },
    tank:   { color: 0x0066ff, radius: 0.7,  speed: 2.5, health: 300, explosive: true },
};
export const CONTACT_DPS = 12;      // daño por segundo por cada enemigo que te toca
export const WAVE_SPAWN_MS = 1200;  // un enemigo nuevo cada X ms
export const WAVE_EXTRA_ENEMIES = 8;

// Munición
export const AMMO = {
    mag: 30,            // balas por cargador
    startReserve: 90,   // balas de reserva al empezar
    perWave: 90,        // reserva que recibes al empezar cada oleada
    maxReserve: 240,    // tope de reserva
};

// Aparición de enemigos
export const SPAWN = {
    minDistance: 18,      // distancia mínima al jugador (metros)
    attempts: 16,         // intentos para encontrar un punto de calle válido
    groundTolerance: 2.0, // altura máx. sobre el suelo para contar como "calle" (descarta techos)
};