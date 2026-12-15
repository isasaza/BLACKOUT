import * as THREE from 'three';
import { scene, camera, hemi } from './core.js';
import { TORCH } from './config.js';
import { showToast } from './ui.js';

// ============================================================
//  Linterna / antorcha (tecla F)
//  Un haz de luz (SpotLight) + un halo cálido pegados a la cámara.
//  Brilla más cuanto más oscuro está (noche, lluvia) y parpadea un poco.
// ============================================================

const spot = new THREE.SpotLight(TORCH.color, 0, TORCH.range, TORCH.angle, TORCH.penumbra, 2);
spot.position.set(0.25, -0.25, 0.1);
spot.target.position.set(0.05, -0.1, -12);
const glow = new THREE.PointLight(TORCH.color, 0, TORCH.glowRange, 2);
glow.position.set(0.2, -0.3, -0.5);

// Las luces hijas de la cámara solo se dibujan si la cámara está en la escena
camera.add(spot, spot.target, glow);
scene.add(camera);

const indicator = document.getElementById('torchIndicator');
let on = false, level = 0, flick = 1, hinted = false;

function refreshIndicator() {
    if (indicator) indicator.classList.toggle('on', on);
}

export function toggleTorch() {
    on = !on;
    refreshIndicator();
}
export function isTorchOn() { return on; }

export function updateTorch(dt) {
    level += ((on ? 1 : 0) - level) * (1 - Math.exp(-dt * 12));
    if (!on && level < 0.002) level = 0;
    flick += ((1 + (Math.random() - 0.5) * 2 * TORCH.flicker) - flick) * (1 - Math.exp(-dt * 25));

    // 0 = pleno día, 1 = noche cerrada con lluvia (se deduce de la luz ambiente del clima)
    const darkness = THREE.MathUtils.clamp((1.0 - hemi.intensity) / 0.8, 0, 1);
    const power = level * flick * (0.35 + 0.65 * darkness);
    spot.intensity = TORCH.intensity * power;
    glow.intensity = TORCH.glowIntensity * power;

    if (!hinted && !on && darkness > 0.6) {
        hinted = true;
        showToast('ESTÁ ANOCHECIENDO', 'Pulsa F para encender la linterna');
    }
}