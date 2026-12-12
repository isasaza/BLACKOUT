
export const MAPS = {
    lowpoly: {
        name: 'Ciudad Low Poly',
        file: './Models/LowPoly.glb',
        scale: 3.5,
        rotationY: Math.PI,
        spawn: { x: 0, z: 0 },   // dónde aparece el jugador
        margin: 2,               // margen extra del límite del mapa
    },
    rp1: {
        name: 'RP Map 1',
        file: './Models/RP_MAP_1.glb',
        scale: 1,                // ajusta si el mapa se ve muy grande o muy pequeño
        rotationY: 0,
        spawn: { x: 0, z: 0 },
        margin: 2,
    },
};

export const DEFAULT_MAP = 'lowpoly';

export function pickMap() {
    const key = new URLSearchParams(location.search).get('map');
    return key && MAPS[key] ? key : DEFAULT_MAP;
}