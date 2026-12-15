import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { scene, worldOctree } from './core.js';
import { state } from './state.js';
import { MAPS } from './maps.js';
import { WORLD, RADAR } from './config.js';
import { createForest } from './forest.js';
import { buildLandmarks } from './landmarks.js';

// Materiales del mapa cuya rugosidad baja cuando llueve (efecto "mojado")
export const wetMaterials = [];

// Suelo de emergencia mientras carga el mapa
const emergencyFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshLambertMaterial({ color: 0x44aa44 })
);
emergencyFloor.rotation.x = -Math.PI / 2;
emergencyFloor.position.y = -0.1;
emergencyFloor.visible = false;
scene.add(emergencyFloor);
emergencyFloor.updateMatrixWorld(true);
worldOctree.fromGraphNode(emergencyFloor);

// Mide la altura real del suelo lanzando rayos hacia abajo sobre los barrios.
// (La caja del modelo no sirve: hay detalles que bajan de y=0.)
function measureGroundLevel(tileBoxes, fallback) {
    const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    const heights = [];
    const n = 14;
    for (const b of tileBoxes) {
        for (let i = 0; i < n; i++) {
            for (let j = 0; j < n; j++) {
                ray.origin.set(
                    b.min.x + ((i + 0.5) / n) * (b.max.x - b.min.x),
                    b.max.y + 1,
                    b.min.z + ((j + 0.5) / n) * (b.max.z - b.min.z)
                );
                const hit = worldOctree.rayIntersect(ray);
                if (hit) heights.push(hit.position.y);
            }
        }
    }
    if (!heights.length) return fallback;
    heights.sort((a, b) => a - b);
    return (Math.round(heights[Math.floor(heights.length * 0.2)] * 100) / 100) || 0;   // (|| 0 evita el -0)
}

// Construye el mundo: barrios (el modelo repetido) + bosque + puntos de control y zonas seguras
export function buildWorld(gltf, cfg) {
    worldOctree.clear();

    const tiles = cfg.tiles && cfg.tiles.length ? cfg.tiles : [{ x: 0, z: 0, rot: 0 }];

    // Colisiones: el Octree de UNA manzana se construye una sola vez y se reutiliza en cada barrio
    const colBase = new THREE.Group();
    const colTile = gltf.scene.clone(true);
    colTile.scale.setScalar(cfg.scale);
    colTile.rotation.y = cfg.rotationY;
    colBase.add(colTile);
    colBase.updateMatrixWorld(true);
    const baseOctree = worldOctree.buildOctree(colBase);
    const baseBox = new THREE.Box3().setFromObject(colBase);

    const city = new THREE.Group();
    const seen = new Set();

    tiles.forEach((tile, i) => {
        const obj = i === 0 ? gltf.scene : gltf.scene.clone(true);   // las copias comparten geometría y materiales
        obj.scale.setScalar(cfg.scale);
        obj.position.set(tile.x, 0, tile.z);
        obj.rotation.y = cfg.rotationY + (tile.rot || 0);
        obj.traverse((child) => {
            if (!child.isMesh) return;
            child.castShadow = true;
            child.receiveShadow = true;
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            for (const m of mats) {
                if (m && m.isMeshStandardMaterial && !seen.has(m)) {
                    seen.add(m);
                    wetMaterials.push({ mat: m, rough: m.roughness });
                }
            }
        });
        city.add(obj);
        worldOctree.addPart(baseOctree, tile.x, tile.z, tile.rot || 0, baseBox);
    });
    scene.add(city);
    city.updateMatrixWorld(true);

    const tileBoxes = [];
    const cityBox = new THREE.Box3();
    for (const obj of city.children) {
        const box = new THREE.Box3().setFromObject(obj);
        tileBoxes.push(box);
        cityBox.union(box);
    }

    const groundLevel = measureGroundLevel(tileBoxes, cityBox.min.y);
    const fw = WORLD.forestWidth;
    const bounds = {
        minX: cityBox.min.x - fw, maxX: cityBox.max.x + fw,
        minZ: cityBox.min.z - fw, maxZ: cityBox.max.z + fw,
    };
    Object.assign(state.map, {
        ...bounds,
        boundary: Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) / 2,
        yMin: cityBox.min.y - 5,
        spawnY: groundLevel + 2.5,
        groundY: groundLevel,
        yMax: cityBox.max.y + 1,
        radarRange: RADAR.range,
    });

    // Primero se eligen checkpoints y refugios, luego se planta el bosque alrededor
    const { clearings } = buildLandmarks({ tileBoxes, bounds, groundLevel, spawn: cfg.spawn });
    const forest = createForest({ bounds, groundLevel, tileBoxes, clearings });
    worldOctree.fromGraphNode(forest.colliders);   // suelo del bosque, muros del borde y troncos

    state.layout.tiles = tileBoxes.map((b) => ({ minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z }));
    state.layout.trees = forest.treePositions;

    scene.remove(emergencyFloor);
    return { groundY: groundLevel, spawn: cfg.spawn };
}

// Carga el escenario elegido y devuelve { groundY, spawn }
export function loadWorld(mapKey, onProgress) {
    const cfg = MAPS[mapKey];
    return new Promise((resolve, reject) => {
        new GLTFLoader().load(cfg.file, (gltf) => {
            try { resolve(buildWorld(gltf, cfg)); } catch (err) { reject(err); }
        }, (e) => {
            if (onProgress) onProgress(e.loaded, e.lengthComputable ? e.total : 0);
        }, reject);
    });
}