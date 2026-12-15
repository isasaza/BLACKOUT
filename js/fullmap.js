import * as THREE from 'three';
import { state } from './state.js';
import { camera } from './core.js';
import { enemies } from './enemies.js';
import { MAP_UI, LM_COLORS } from './config.js';

// ============================================================
//  Mapa grande (mantén TAB): mundo completo, puntos de control,
//  zonas seguras y enemigos cercanos.
// ============================================================

const overlay = document.getElementById('mapOverlay');
const canvas = document.getElementById('mapCanvas');
const info = document.getElementById('mapInfo');
const ctx = canvas.getContext('2d');

let visible = false;
let view = null;          // { scale, w, h, dpr, minX, minZ }
let staticLayer = null;   // fondo ya dibujado (bosque, barrios, cuadrícula)
let lastInfo = '';
const dir = new THREE.Vector3();

export function isMapVisible() { return visible; }

export function showFullMap(show) {
    if (show === visible) return;
    visible = show;
    overlay.style.display = show ? 'flex' : 'none';
    if (show) { buildStatic(); draw(); }
}

export function updateFullMap() {
    if (visible) draw();
}

const sx = (x) => (x - view.minX) * view.scale;
const sy = (z) => (z - view.minZ) * view.scale;

function buildStatic() {
    const m = state.map;
    const W = m.maxX - m.minX, H = m.maxZ - m.minZ;
    const maxPx = Math.floor(Math.min(innerHeight * 0.72, innerWidth * 0.92));
    const scale = maxPx / Math.max(W, H);
    const w = Math.round(W * scale), h = Math.round(H * scale);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    view = { scale, w, h, dpr, minX: m.minX, minZ: m.minZ };

    staticLayer = document.createElement('canvas');
    staticLayer.width = canvas.width;
    staticLayer.height = canvas.height;
    const s = staticLayer.getContext('2d');
    s.scale(dpr, dpr);

    s.fillStyle = '#0f1f18';                       // suelo del bosque
    s.fillRect(0, 0, w, h);

    s.fillStyle = 'rgba(80, 150, 100, 0.5)';       // árboles
    const t = state.layout.trees;
    for (let i = 0; i < t.length; i += 2) s.fillRect(sx(t[i]) - 1, sy(t[i + 1]) - 1, 2, 2);

    s.strokeStyle = 'rgba(255, 255, 255, 0.07)';   // cuadrícula cada 100 m
    s.lineWidth = 1;
    for (let x = Math.ceil(m.minX / 100) * 100; x < m.maxX; x += 100) {
        s.beginPath(); s.moveTo(sx(x), 0); s.lineTo(sx(x), h); s.stroke();
    }
    for (let z = Math.ceil(m.minZ / 100) * 100; z < m.maxZ; z += 100) {
        s.beginPath(); s.moveTo(0, sy(z)); s.lineTo(w, sy(z)); s.stroke();
    }

    for (const b of state.layout.tiles) {          // barrios / ciudad
        s.fillStyle = '#3a3e47';
        s.fillRect(sx(b.minX), sy(b.minZ), (b.maxX - b.minX) * scale, (b.maxZ - b.minZ) * scale);
        s.strokeStyle = '#9aa0ad';
        s.lineWidth = 1.5;
        s.strokeRect(sx(b.minX), sy(b.minZ), (b.maxX - b.minX) * scale, (b.maxZ - b.minZ) * scale);
    }

    s.strokeStyle = 'rgba(255, 255, 255, 0.35)';   // borde del mundo
    s.lineWidth = 2;
    s.strokeRect(1, 1, w - 2, h - 2);

    s.fillStyle = 'rgba(255, 255, 255, 0.8)';      // escala de 100 m
    s.font = '11px Orbitron, Arial, sans-serif';
    s.fillRect(12, h - 18, 100 * scale, 3);
    s.fillText('100 m', 12, h - 24);
    s.fillText('N', w / 2 - 3, 14);
}

function drawDiamond(x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y);
    ctx.closePath();
}

function draw() {
    if (!view) return;
    const now = performance.now() / 1000;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.w, view.h);
    ctx.drawImage(staticLayer, 0, 0, view.w, view.h);

    // Zonas seguras
    for (const z of state.safeZones) {
        const r = z.radius * view.scale;
        ctx.beginPath(); ctx.arc(sx(z.x), sy(z.z), r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(47, 224, 138, 0.2)'; ctx.fill();
        ctx.strokeStyle = LM_COLORS.safe; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = LM_COLORS.safe;                      // cruz de "refugio"
        ctx.fillRect(sx(z.x) - 1.5, sy(z.z) - 5, 3, 10);
        ctx.fillRect(sx(z.x) - 5, sy(z.z) - 1.5, 10, 3);
    }

    // Puntos de control
    let nearest = Infinity, activeCount = 0;
    const p = camera.position;
    ctx.font = 'bold 10px Orbitron, Arial, sans-serif';
    ctx.textAlign = 'center';
    for (const cp of state.checkpoints) {
        const x = sx(cp.x), y = sy(cp.z);
        const pulse = cp.active ? 0 : Math.sin(now * 3 + cp.index) * 1.5;
        drawDiamond(x, y, 8 + pulse);
        if (cp.active) {
            activeCount++;
            ctx.fillStyle = LM_COLORS.active; ctx.fill();
            ctx.strokeStyle = '#0b1a10'; ctx.lineWidth = 2; ctx.stroke();
            ctx.fillStyle = '#0b1a10';
        } else {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'; ctx.fill();
            ctx.strokeStyle = LM_COLORS.pending; ctx.lineWidth = 2.5; ctx.stroke();
            ctx.fillStyle = LM_COLORS.pending;
            nearest = Math.min(nearest, Math.hypot(p.x - cp.x, p.z - cp.z));
        }
        ctx.fillText(String(cp.index), x, y + 3.5);
    }

    // Enemigos cercanos (con el color de su tipo)
    const range = MAP_UI.enemyRange;
    let near = 0;
    for (const e of enemies) {
        const dx = e.mesh.position.x - p.x, dz = e.mesh.position.z - p.z;
        if (dx * dx + dz * dz > range * range) continue;
        near++;
        ctx.beginPath();
        ctx.arc(sx(e.mesh.position.x), sy(e.mesh.position.z), 2 + e.collider.radius * 4, 0, Math.PI * 2);
        ctx.fillStyle = '#' + e.mesh.material.color.getHexString();
        ctx.fill();
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)'; ctx.lineWidth = 1; ctx.stroke();
    }

    // Tú: anillo del alcance de detección + flecha de dirección
    const px = sx(p.x), py = sy(p.z);
    ctx.beginPath(); ctx.arc(px, py, range * view.scale, 0, Math.PI * 2);
    ctx.setLineDash([5, 5]); ctx.strokeStyle = 'rgba(0, 255, 255, 0.35)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.setLineDash([]);

    camera.getWorldDirection(dir);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.atan2(dir.x, -dir.z));          // 0 = apunta arriba (norte, -Z)
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath();
    ctx.fillStyle = '#00ffff'; ctx.fill();
    ctx.strokeStyle = '#003a3a'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();

    const total = state.checkpoints.length;
    const txt = `Puntos de control ${activeCount}/${total}` +
        (nearest < Infinity ? ` · el más cercano sin activar: ${Math.round(nearest)} m` : ' · ¡todos activados!') +
        ` · Infectados cerca: ${near}`;
    if (txt !== lastInfo) { lastInfo = txt; info.textContent = txt; }
}