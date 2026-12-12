import * as THREE from 'three';
import { scene, hemi, sun } from './core.js';
import { FOG, WEATHER } from './config.js';
import { wetMaterials } from './world.js';
import { setRain } from './audio.js';

const lerp = THREE.MathUtils.lerp;
const rand = ([a, b]) => a + Math.random() * (b - a);

// Presets de día y noche (los colores son los mismos que ya tenías)
const DAY = { sky: new THREE.Color(0x778899), hemi: 1.0, sun: 1.2, sunColor: new THREE.Color(0xffffff), fog: FOG.dayDensity };
const NIGHT = { sky: new THREE.Color(0x1a1a2e), hemi: 0.4, sun: 0.5, sunColor: new THREE.Color(0x88aaff), fog: FOG.nightDensity };
const WHITE = new THREE.Color(0xffffff);

const skyColor = DAY.sky.clone();
scene.background = skyColor;
scene.fog = new THREE.FogExp2(skyColor.getHex(), FOG.dayDensity);

// ---------- Estado ----------
let night = 0, nightTarget = 0;   // 0 = día, 1 = noche
let rain = 0, rainTarget = 0;     // 0 = seco, 1 = lluvia fuerte
let nightTimer = 0, rainTimer = 0;
let nextNight = rand(WEATHER.baseChange);
let nextRain = rand(WEATHER.rainChange);
let flash = 0;
let wetApplied = -1;

// Para probar escenarios sin esperar:  game.html?night=1&rain=1
const params = new URLSearchParams(location.search);
if (params.get('night') === '1') { night = nightTarget = 1; nextNight = Infinity; }
if (params.get('rain') === '1') { rain = rainTarget = 1; nextRain = Infinity; }

// ---------- Lluvia (partículas que siguen al jugador) ----------
function makeRainTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 16; canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, 'rgba(140,150,170,0.9)');
    g.addColorStop(0.4, 'rgba(90,100,120,0.7)');
    g.addColorStop(1, 'rgba(50,60,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 16, 64);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(4, 0, 8, 64);
    return new THREE.CanvasTexture(canvas);
}

const RAIN_COUNT = 4000, RAIN_AREA = 80, RAIN_TOP = 25, RAIN_BOTTOM = -12;
const rainPos = new Float32Array(RAIN_COUNT * 3);
const rainSpeed = new Float32Array(RAIN_COUNT);
for (let i = 0; i < RAIN_COUNT; i++) {
    rainPos[i * 3] = (Math.random() - 0.5) * RAIN_AREA;
    rainPos[i * 3 + 1] = RAIN_BOTTOM + Math.random() * (RAIN_TOP - RAIN_BOTTOM);
    rainPos[i * 3 + 2] = (Math.random() - 0.5) * RAIN_AREA;
    rainSpeed[i] = 25 + Math.random() * 10;
}
const rainGeo = new THREE.BufferGeometry();
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rainMat = new THREE.PointsMaterial({
    color: 0x9aabbc, map: makeRainTexture(), size: 0.3,
    transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending,
});
const rainPoints = new THREE.Points(rainGeo, rainMat);
rainPoints.frustumCulled = false;
rainPoints.visible = false;
scene.add(rainPoints);

// ---------- Actualización por frame ----------
export function updateWeather(dt, camPos) {
    // Cambios de día/noche y de lluvia (el intervalo se sortea una sola vez por ciclo)
    nightTimer += dt;
    if (nightTimer >= nextNight) { nightTimer = 0; nightTarget = nightTarget ? 0 : 1; nextNight = rand(WEATHER.baseChange); }
    rainTimer += dt;
    if (rainTimer >= nextRain) { rainTimer = 0; rainTarget = rainTarget ? 0 : 1; nextRain = rand(WEATHER.rainChange); }

    const k = 1 - Math.exp(-dt * 0.8);
    night += (nightTarget - night) * k;
    rain += (rainTarget - rain) * k;
    if (Math.abs(nightTarget - night) < 0.002) night = nightTarget;
    if (Math.abs(rainTarget - rain) < 0.002) rain = rainTarget;

    // Relámpagos
    if (WEATHER.lightning && rain > 0.6 && flash < 0.05 && Math.random() < dt * 0.12) flash = 1;
    flash *= Math.exp(-dt * 7);
    if (flash < 0.01) flash = 0;

    // Cielo y niebla (la niebla toma el color del cielo para fundirse con el horizonte)
    skyColor.copy(DAY.sky).lerp(NIGHT.sky, night)
        .multiplyScalar(1 - rain * 0.25)
        .lerp(WHITE, flash * 0.35);
    scene.fog.color.copy(skyColor);
    scene.fog.density = lerp(DAY.fog, NIGHT.fog, night) + rain * FOG.rainExtra;

    // Luces
    const dark = 1 - rain * 0.5;
    hemi.intensity = lerp(DAY.hemi, NIGHT.hemi, night) * dark + flash * 1.5;
    sun.intensity = lerp(DAY.sun, NIGHT.sun, night) * dark + flash * 1.2;
    sun.color.copy(DAY.sunColor).lerp(NIGHT.sunColor, night);

    // Suelo y paredes mojados
    if (Math.abs(rain - wetApplied) > 0.01) {
        wetApplied = rain;
        const f = 1 - rain * 0.45;
        for (const w of wetMaterials) w.mat.roughness = w.rough * f;
    }

    // Lluvia: partículas y sonido
    setRain(rain);
    rainPoints.visible = rain > 0.01;
    if (rainPoints.visible) {
        rainMat.opacity = 0.7 * rain;
        rainPoints.position.copy(camPos);
        for (let i = 0; i < RAIN_COUNT; i++) {
            const iy = i * 3 + 1;
            rainPos[iy] -= rainSpeed[i] * dt;
            if (rainPos[iy] < RAIN_BOTTOM) {
                rainPos[iy] = RAIN_TOP;
                rainPos[i * 3] = (Math.random() - 0.5) * RAIN_AREA;
                rainPos[i * 3 + 2] = (Math.random() - 0.5) * RAIN_AREA;
            }
        }
        rainGeo.attributes.position.needsUpdate = true;
    }
}