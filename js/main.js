import * as THREE from 'three';
import { scene, camera, renderer, followWithSun } from './core.js';
import { state } from './state.js';
import { pickMap } from './maps.js';
import { loadWorld } from './world.js';
import { updateWeather } from './weather.js';
import { controls, updatePlayer, updateCamera, updateDying, teleportIfOutOfBounds, spawnAt } from './player.js';
import { enemies, updateEnemies, startSpawner } from './enemies.js';
import { updateBullets } from './weapons.js';
import { updateSparks, updateExplosions } from './effects.js';
import { updatePickups } from './pickups.js';
import { updateUI, updateRadar, startTimer, hideLoading, showLoadError, setLoadProgress } from './ui.js';
import { showStartPrompt } from './input.js';

// ---------- Carga del escenario ----------
const mapKey = pickMap();

loadWorld(mapKey, setLoadProgress)
    .then(({ groundY, spawn }) => {
        spawnAt(spawn.x, groundY, spawn.z);
        state.worldLoaded = true;
        hideLoading();
        startTimer();
        startSpawner();
        showStartPrompt();   // el juego espera un clic antes de empezar
    })
    .catch((err) => {
        console.error(err);
        showLoadError('No se pudo cargar el mapa (' + mapKey + '). Revisa la consola (F12) y que el archivo exista en /Models.');
    });

// ---------- Bucle principal ----------
const clock = new THREE.Clock();

function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, clock.getDelta());
    if (!state.worldLoaded) return;

    updateWeather(dt, camera.position);

    if (!state.isGamePaused) {
        const alive = !state.dying && !state.isDead;
        if (alive) {
            controls(dt);
            updatePlayer(dt);
        }

        updateEnemies(dt);
        updateBullets(dt);
        updateSparks(dt);
        updateExplosions(dt);
        updatePickups(dt);

        if (alive) {
            teleportIfOutOfBounds();
            updateCamera(dt);
        } else if (state.dying) {
            updateDying(dt);
        }

        updateRadar(enemies);
        updateUI();
    }

    followWithSun(camera.position);
    renderer.render(scene, camera);
}
animate();