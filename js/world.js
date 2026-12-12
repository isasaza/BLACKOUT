import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { scene, worldOctree } from './core.js';
import { state } from './state.js';
import { MAPS } from './maps.js';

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

// Carga el escenario elegido y devuelve { groundY, spawn }
export function loadWorld(mapKey, onProgress) {
    const cfg = MAPS[mapKey];
    return new Promise((resolve, reject) => {
        new GLTFLoader().load(cfg.file, (gltf) => {
            worldOctree.clear();

            const city = gltf.scene;
            city.scale.setScalar(cfg.scale);
            city.position.set(0, 0, 0);
            city.rotation.y = cfg.rotationY;

            const seen = new Set();
            city.traverse((child) => {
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

            scene.add(city);
            worldOctree.fromGraphNode(city);

            const box = new THREE.Box3().setFromObject(city);
            const size = new THREE.Vector3();
            box.getSize(size);

            state.map.boundary = Math.max(size.x, size.z) / 2 + cfg.margin;
            state.map.yMin = box.min.y - 5;
            state.map.spawnY = box.min.y + 2.5;
            state.map.groundY = box.min.y;
            state.map.yMax = box.max.y + 1;
            state.map.radarRange = state.map.boundary * 1.2;

            scene.remove(emergencyFloor);
            resolve({ groundY: box.min.y, spawn: cfg.spawn });
        }, (e) => {
            if (onProgress) onProgress(e.loaded, e.lengthComputable ? e.total : 0);
        }, reject);
    });
}