// Quebrar e colocar blocos via raycast de voxels (algoritmo DDA).

import { AIR, ID } from './blocks.js';

const REACH = 6; // alcance em blocos

// Percorre a grade voxel a voxel a partir do olho do jogador.
// Retorna { x, y, z, face } do primeiro bloco atingido, ou null.
// face = normal do lado atingido (onde um bloco novo seria colocado).
export function raycast(world, origin, dir) {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = Math.sign(dir.x) || 1;
  const stepY = Math.sign(dir.y) || 1;
  const stepZ = Math.sign(dir.z) || 1;

  const tDeltaX = dir.x !== 0 ? Math.abs(1 / dir.x) : Infinity;
  const tDeltaY = dir.y !== 0 ? Math.abs(1 / dir.y) : Infinity;
  const tDeltaZ = dir.z !== 0 ? Math.abs(1 / dir.z) : Infinity;

  const distTo = (o, i, step) => step > 0 ? (i + 1 - o) : (o - i);
  let tMaxX = dir.x !== 0 ? distTo(origin.x, x, stepX) * tDeltaX : Infinity;
  let tMaxY = dir.y !== 0 ? distTo(origin.y, y, stepY) * tDeltaY : Infinity;
  let tMaxZ = dir.z !== 0 ? distTo(origin.z, z, stepZ) * tDeltaZ : Infinity;

  let face = { x: 0, y: 0, z: 0 };
  let t = 0;

  while (t <= REACH) {
    const id = world.getBlock(x, y, z);
    if (id !== AIR && id !== ID.WATER && t > 0) {
      return { x, y, z, face };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      t = tMaxX; tMaxX += tDeltaX; x += stepX;
      face = { x: -stepX, y: 0, z: 0 };
    } else if (tMaxY < tMaxZ) {
      t = tMaxY; tMaxY += tDeltaY; y += stepY;
      face = { x: 0, y: -stepY, z: 0 };
    } else {
      t = tMaxZ; tMaxZ += tDeltaZ; z += stepZ;
      face = { x: 0, y: 0, z: -stepZ };
    }
  }
  return null;
}

export class Interaction {
  constructor(world, player, chunkRenderer) {
    this.world = world;
    this.player = player;
    this.renderer = chunkRenderer;
  }

  target() {
    return raycast(this.world, this.player.eye, this.player.lookDir());
  }

  breakBlock() {
    const hit = this.target();
    if (!hit) return;
    this.world.setBlock(hit.x, hit.y, hit.z, AIR);
    this.renderer.rebuildAt(hit.x, hit.z);
  }

  placeBlock(blockId) {
    if (!blockId || blockId === AIR) return;
    const hit = this.target();
    if (!hit) return;
    const px = hit.x + hit.face.x;
    const py = hit.y + hit.face.y;
    const pz = hit.z + hit.face.z;
    if (this.world.getBlock(px, py, pz) !== AIR && this.world.getBlock(px, py, pz) !== ID.WATER) return;
    if (this.player.intersectsBlock(px, py, pz)) return; // não colocar dentro de si
    this.world.setBlock(px, py, pz, blockId);
    this.renderer.rebuildAt(px, pz);
  }
}
