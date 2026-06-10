// Renderização dos chunks com Three.js — uma malha opaca e uma translúcida
// por chunk, com culling de faces internas e sombreamento por face.

import * as THREE from 'three';
import { AIR, registry, buildAtlas, faceUV, FACE } from './blocks.js';
import { CHUNK, HEIGHT } from './world.js';

// dx, dy, dz, face do atlas, brilho, e os 4 vértices (ordem CCW vista de fora)
const DIRS = [
  { d: [0, 1, 0], face: FACE.TOP, shade: 1.0,  corners: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]] },
  { d: [0,-1, 0], face: FACE.BOTTOM, shade: 0.5, corners: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]] },
  { d: [1, 0, 0], face: FACE.SIDE, shade: 0.76, corners: [[1,0,1],[1,0,0],[1,1,0],[1,1,1]] },
  { d: [-1,0, 0], face: FACE.SIDE, shade: 0.76, corners: [[0,0,0],[0,0,1],[0,1,1],[0,1,0]] },
  { d: [0, 0, 1], face: FACE.SIDE, shade: 0.86, corners: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]] },
  { d: [0, 0,-1], face: FACE.SIDE, shade: 0.66, corners: [[1,0,0],[0,0,0],[0,1,0],[1,1,0]] },
];

export class ChunkRenderer {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.meshes = new Map(); // "cx,cz" -> { opaque, trans }

    const { canvas, rows } = buildAtlas();
    this.rows = rows;
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;

    this.opaqueMat = new THREE.MeshBasicMaterial({
      map: tex, vertexColors: true, alphaTest: 0.5, transparent: false,
    });
    this.transMat = new THREE.MeshBasicMaterial({
      map: tex, vertexColors: true, transparent: true, depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  // A face é desenhada se o vizinho deixa ver através dela.
  faceVisible(id, neighborId) {
    if (neighborId === AIR) return true;
    const nb = registry.get(neighborId);
    if (!nb || !nb.transparent) return false;
    return neighborId !== id; // água↔água e vidro↔vidro não desenham face interna
  }

  buildChunkMesh(cx, cz) {
    const key = cx + ',' + cz;
    this.removeChunkMesh(cx, cz);

    const chunk = this.world.getChunk(cx, cz);
    const x0 = cx * CHUNK, z0 = cz * CHUNK;

    const buf = {
      opaque: { pos: [], uv: [], col: [], idx: [] },
      trans:  { pos: [], uv: [], col: [], idx: [] },
    };

    for (let y = 0; y < HEIGHT; y++) {
      for (let lz = 0; lz < CHUNK; lz++) {
        for (let lx = 0; lx < CHUNK; lx++) {
          const id = chunk.get(lx, y, lz);
          if (id === AIR) continue;
          const block = registry.get(id);
          const target = block.opacity < 1 ? buf.trans : buf.opaque;
          const wx = x0 + lx, wz = z0 + lz;

          for (const { d, face, shade, corners } of DIRS) {
            const nx = lx + d[0], ny = y + d[1], nz = lz + d[2];
            let neighbor;
            if (nx < 0 || nx >= CHUNK || nz < 0 || nz >= CHUNK) {
              neighbor = this.world.getBlock(x0 + nx, ny, z0 + nz);
            } else if (ny < 0 || ny >= HEIGHT) {
              neighbor = AIR;
            } else {
              neighbor = chunk.get(nx, ny, nz);
            }
            if (!this.faceVisible(id, neighbor)) continue;

            const { u0, v0, u1, v1 } = faceUV(id, face, this.rows);
            const uvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
            const base = target.pos.length / 3;

            for (let i = 0; i < 4; i++) {
              const c = corners[i];
              target.pos.push(wx + c[0], y + c[1], wz + c[2]);
              target.uv.push(uvs[i][0], uvs[i][1]);
              target.col.push(shade, shade, shade);
            }
            target.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }

    const entry = {};
    for (const [name, mat] of [['opaque', this.opaqueMat], ['trans', this.transMat]]) {
      const b = buf[name];
      if (b.idx.length === 0) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      geo.setIndex(b.idx);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = true;
      this.scene.add(mesh);
      entry[name] = mesh;
    }
    this.meshes.set(key, entry);
  }

  removeChunkMesh(cx, cz) {
    const key = cx + ',' + cz;
    const entry = this.meshes.get(key);
    if (!entry) return;
    for (const mesh of Object.values(entry)) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    this.meshes.delete(key);
  }

  hasMesh(cx, cz) { return this.meshes.has(cx + ',' + cz); }

  // Reconstrói o chunk do bloco editado e os vizinhos afetados pela borda.
  rebuildAt(x, z) {
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    const lx = x - cx * CHUNK, lz = z - cz * CHUNK;
    const toRebuild = [[cx, cz]];
    if (lx === 0) toRebuild.push([cx - 1, cz]);
    if (lx === CHUNK - 1) toRebuild.push([cx + 1, cz]);
    if (lz === 0) toRebuild.push([cx, cz - 1]);
    if (lz === CHUNK - 1) toRebuild.push([cx, cz + 1]);
    for (const [rcx, rcz] of toRebuild) {
      if (this.hasMesh(rcx, rcz)) this.buildChunkMesh(rcx, rcz);
    }
  }

  // Garante meshes num raio de chunks ao redor do jogador; descarrega o resto.
  // budget limita quantos chunks são construídos por chamada (evita travar o frame).
  updateAround(px, pz, radius = 4, budget = 2) {
    const pcx = Math.floor(px / CHUNK), pcz = Math.floor(pz / CHUNK);

    let built = 0;
    outer:
    for (let r = 0; r <= radius; r++) {
      for (let cx = pcx - r; cx <= pcx + r; cx++) {
        for (let cz = pcz - r; cz <= pcz + r; cz++) {
          if (Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) !== r) continue;
          if (!this.hasMesh(cx, cz)) {
            this.buildChunkMesh(cx, cz);
            if (++built >= budget) break outer;
          }
        }
      }
    }

    for (const key of [...this.meshes.keys()]) {
      const [cx, cz] = key.split(',').map(Number);
      if (Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) > radius + 1) {
        this.removeChunkMesh(cx, cz);
      }
    }
  }

  dispose() {
    for (const key of [...this.meshes.keys()]) {
      const [cx, cz] = key.split(',').map(Number);
      this.removeChunkMesh(cx, cz);
    }
    this.opaqueMat.map.dispose();
    this.opaqueMat.dispose();
    this.transMat.dispose();
  }
}
