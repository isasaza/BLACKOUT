
export const MAPS = {
    lowpoly: {
        name: 'Ciudad Low Poly',
        file: './Models/LowPoly.glb',
        scale: 3.5,
        rotationY: Math.PI,
        spawn: { x: 0, z: 0 },   // dónde aparece el jugador
        margin: 2,
        // El modelo es una sola manzana (~30 x 57 m). Se repite para formar barrios.
        // rot = giro extra en radianes. Quita filas si quieres un mundo más ligero.
        tiles: [
            { x: 0,    z: 0,    rot: 0 },            // manzana central (aquí apareces)
            { x: 44,   z: 0,    rot: 0 },            // centro: este
            { x: -44,  z: 0,    rot: 0 },            // centro: oeste
            { x: -130, z: -110, rot: Math.PI / 2 },  // aldea noroeste
            { x: 135,  z: -95,  rot: Math.PI / 2 },  // aldea noreste
            { x: 15,   z: 150,  rot: 0 },            // aldea sur
        ],
    },
    rp1: {
        name: 'RP Map 1',
        file: './Models/RP_MAP_1.glb',
        scale: 1,                // ajusta si el mapa se ve muy grande o muy pequeño
        rotationY: 0,
        spawn: { x: 0, z: 0 },
        margin: 2,
        tiles: [{ x: 0, z: 0, rot: 0 }],   // este mapa ya es grande, va una sola vez
    },
};

export const DEFAULT_MAP = 'lowpoly';

export function pickMap() {
    const key = new URLSearchParams(location.search).get('map');
    return key && MAPS[key] ? key : DEFAULT_MAP;
}