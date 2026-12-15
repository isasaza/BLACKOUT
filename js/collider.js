import * as THREE from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import { Capsule } from 'three/addons/math/Capsule.js';

// ============================================================
//  Colisiones del mundo
//
//  1) LeanOctree: el Octree de three.js subdivide demasiado (hasta 16 niveles y 8 triángulos
//     por caja). Con límites más razonables da los mismos resultados pero usa ~4 veces menos
//     memoria y se construye ~2.5 veces más rápido.
//
//  2) WorldCollider: junta varios "trozos" de colisión. Un mismo Octree se puede reutilizar
//     en varios sitios (los barrios repetidos son copias movidas y giradas), así que el mundo
//     grande no multiplica la memoria. Tiene la misma interfaz que el Octree
//     (sphereIntersect, capsuleIntersect, rayIntersect), así que el resto del juego no cambia.
// ============================================================

const MAX_TRIANGLES = 16;   // triángulos por caja antes de subdividir (three.js usa 8)
const MAX_DEPTH = 10;       // niveles máximos (three.js usa 16)

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();

export class LeanOctree extends Octree {
    // three.js separa solo el borde mínimo de la caja raíz; el máximo queda justo sobre la geometría y
    // los muros que coinciden con esa cara se pierden en algunas celdas. Con margen por ambos lados no.
    build() {
        this.calcBox();
        this.box.expandByScalar(0.5);
        this.split(0);
        return this;
    }

    split(level) {
        if (!this.box) return;
        const subTrees = [];
        const halfsize = _v2.copy(this.box.max).sub(this.box.min).multiplyScalar(0.5);
        for (let x = 0; x < 2; x++) {
            for (let y = 0; y < 2; y++) {
                for (let z = 0; z < 2; z++) {
                    const box = new THREE.Box3();
                    const v = _v1.set(x, y, z);
                    box.min.copy(this.box.min).add(v.multiply(halfsize));
                    box.max.copy(box.min).add(halfsize);
                    subTrees.push(new LeanOctree(box));
                }
            }
        }
        let triangle;
        while ((triangle = this.triangles.pop())) {
            for (let i = 0; i < subTrees.length; i++) {
                if (subTrees[i].box.intersectsTriangle(triangle)) subTrees[i].triangles.push(triangle);
            }
        }
        for (let i = 0; i < subTrees.length; i++) {
            const len = subTrees[i].triangles.length;
            if (len > MAX_TRIANGLES && level < MAX_DEPTH) subTrees[i].split(level + 1);
            if (len !== 0) this.subTrees.push(subTrees[i]);
        }
        return this;
    }
}

// ---- Transformaciones rígidas (mover en X/Z y girar en Y) entre el mundo y el espacio del trozo ----
function toLocal(part, v, out) {
    const dx = v.x - part.x, dz = v.z - part.z;
    return out.set(dx * part.cos - dz * part.sin, v.y, dx * part.sin + dz * part.cos);
}
function dirToLocal(part, v, out) {
    return out.set(v.x * part.cos - v.z * part.sin, v.y, v.x * part.sin + v.z * part.cos);
}
function dirToWorld(part, v) {
    const x = v.x * part.cos + v.z * part.sin;
    const z = -v.x * part.sin + v.z * part.cos;
    v.x = x; v.z = z;
    return v;
}

const _sphere = new THREE.Sphere();
const _capsule = new Capsule();
const _ray = new THREE.Ray();
const _box = new THREE.Box3();
const _p = new THREE.Vector3();
const _push = new THREE.Vector3();

export class WorldCollider {
    constructor() { this.parts = []; }

    clear() { this.parts.length = 0; return this; }

    // Construye un Octree a partir de una malla/grupo SIN registrarlo (para reutilizarlo con addPart)
    buildOctree(group) {
        const octree = new LeanOctree();
        octree.fromGraphNode(group);
        return octree;
    }

    // Registra un Octree colocado en (x, z) y girado 'rotY' radianes. 'localBox' = caja del Octree sin mover.
    addPart(octree, x = 0, z = 0, rotY = 0, localBox = octree.box) {
        if (!localBox) return this;
        const cos = Math.cos(rotY), sin = Math.sin(rotY);
        const box = new THREE.Box3();
        for (const lx of [localBox.min.x, localBox.max.x]) {
            for (const lz of [localBox.min.z, localBox.max.z]) {
                box.expandByPoint(_p.set(lx * cos + lz * sin + x, 0, -lx * sin + lz * cos + z));
            }
        }
        box.min.y = localBox.min.y;
        box.max.y = localBox.max.y;
        this.parts.push({ octree, x, z, cos, sin, identity: x === 0 && z === 0 && Math.abs(rotY) < 1e-9, box });
        return this;
    }

    // Igual que Octree.fromGraphNode: añade la geometría de un grupo como un trozo más
    fromGraphNode(group) {
        return this.addPart(this.buildOctree(group));
    }

    sphereIntersect(sphere) {
        _push.set(0, 0, 0);
        let hit = false;
        for (const part of this.parts) {
            if (!part.box.intersectsSphere(sphere)) continue;
            let res;
            if (part.identity) {
                res = part.octree.sphereIntersect(sphere);
            } else {
                toLocal(part, sphere.center, _sphere.center);
                _sphere.radius = sphere.radius;
                res = part.octree.sphereIntersect(_sphere);
                if (res) dirToWorld(part, res.normal);
            }
            if (res) { hit = true; _push.addScaledVector(res.normal, res.depth); }
        }
        if (!hit) return false;
        const depth = _push.length();
        return { normal: depth > 0 ? _push.clone().divideScalar(depth) : _push.clone(), depth };
    }

    capsuleIntersect(capsule) {
        const r = capsule.radius;
        _box.min.set(Math.min(capsule.start.x, capsule.end.x) - r, Math.min(capsule.start.y, capsule.end.y) - r, Math.min(capsule.start.z, capsule.end.z) - r);
        _box.max.set(Math.max(capsule.start.x, capsule.end.x) + r, Math.max(capsule.start.y, capsule.end.y) + r, Math.max(capsule.start.z, capsule.end.z) + r);
        _push.set(0, 0, 0);
        let hit = false;
        for (const part of this.parts) {
            if (!part.box.intersectsBox(_box)) continue;
            let res;
            if (part.identity) {
                res = part.octree.capsuleIntersect(capsule);
            } else {
                toLocal(part, capsule.start, _capsule.start);
                toLocal(part, capsule.end, _capsule.end);
                _capsule.radius = r;
                res = part.octree.capsuleIntersect(_capsule);
                if (res) dirToWorld(part, res.normal);
            }
            if (res) { hit = true; _push.addScaledVector(res.normal, res.depth); }
        }
        if (!hit) return false;
        const depth = _push.length();
        return { normal: depth > 0 ? _push.clone().divideScalar(depth) : _push.clone(), depth };
    }

    rayIntersect(ray) {
        let best = null;
        for (const part of this.parts) {
            if (!ray.intersectsBox(part.box)) continue;
            let res;
            if (part.identity) {
                res = part.octree.rayIntersect(ray);
            } else {
                toLocal(part, ray.origin, _ray.origin);
                dirToLocal(part, ray.direction, _ray.direction);
                res = part.octree.rayIntersect(_ray);
                if (res) {
                    res.position.set(
                        res.position.x * part.cos + res.position.z * part.sin + part.x,
                        res.position.y,
                        -res.position.x * part.sin + res.position.z * part.cos + part.z
                    );
                }
            }
            if (res && (!best || res.distance < best.distance)) best = { distance: res.distance, position: res.position };
        }
        return best || false;
    }
}