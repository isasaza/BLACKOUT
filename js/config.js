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

// Aparición de enemigos (en el mundo grande aparecen en un anillo alrededor de ti)
export const SPAWN = {
    minDistance: 18,      // distancia mínima al jugador (metros)
    maxDistance: 60,      // distancia máxima al jugador (metros)
    attempts: 16,         // intentos para encontrar un punto de calle/bosque válido
    groundTolerance: 2.0, // altura máx. sobre el suelo para contar como "calle" (descarta techos)
    leashDistance: 140,   // si un enemigo queda más lejos que esto, reaparece cerca de ti
};

// Cámara y movimiento
export const LOOK = {
    min: 0.0004,          // sensibilidad del ratón al 0 % del slider (radianes por píxel)
    max: 0.003,           // ... al 100 %
    default: 0.0013,      // valor inicial (antes era 0.002, demasiado rápido)
    zoomFactor: 0.5,      // multiplicador al apuntar con clic derecho
};
export const MOVE = {
    speed: 6.2,           // velocidad máxima caminando (m/s)
    groundResponse: 16,   // qué tan rápido arrancas/frenas en el suelo (más alto = menos resbaladizo)
    airResponse: 3,       // control en el aire
    airDrag: 0.4,         // frenado en el aire cuando no pulsas nada
    jump: 9,              // impulso del salto
};

// Linterna (tecla F)
export const TORCH = {
    color: 0xffc98a,      // luz cálida de antorcha
    intensity: 260,       // potencia del haz (sube/baja a gusto)
    range: 45,            // alcance en metros
    angle: Math.PI / 5.5, // apertura del haz
    penumbra: 0.55,       // suavidad del borde del haz
    glowIntensity: 6,     // halo de luz cerca de ti
    glowRange: 9,
    flicker: 0.07,        // parpadeo de antorcha (0 = luz fija)
};

// Mundo: ciudad + bosque
export const WORLD = {
    forestWidth: 100,     // metros de bosque alrededor de los barrios
    treeSpacing: 5.5,     // separación base entre árboles (m)
    maxTrees: 9000,       // tope de celdas de árboles (rendimiento). Baja a ~5000 si va lento
    bushCount: 1500,      // arbustos decorativos
    clearingRadius: 12,   // claro sin árboles alrededor de los checkpoints
    tileMargin: 5,        // franja sin árboles alrededor de cada barrio
    wallHeight: 40,       // altura de los muros invisibles del borde
    seed: 20260612,       // misma semilla = mismo bosque y mismas posiciones siempre
};

// Puntos de control y zonas seguras
export const LANDMARKS = {
    checkpoints: { city: 3, forest: 4, radius: 3.2, ammoBonus: 60 },
    safeZones:   { city: 2, forest: 3, radius: 10, regenPerSec: 6 },
    minSeparation: 35,    // distancia mínima entre puntos (m)
};
export const LM_COLORS = { pending: '#ffb020', active: '#c8ff66', safe: '#2fe08a' };

// Radar pequeño y mapa grande (Tab)
export const RADAR = { range: 45 };
export const MAP_UI = { enemyRange: 70 };  // enemigos a esta distancia aparecen en el mapa