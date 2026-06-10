// Quebrar e colocar blocos via raycast de voxels (algoritmo DDA).
// No criativo a quebra é instantânea; no sobrevivência é progressiva,
// com tempo proporcional à dureza do bloco e à ferramenta em mãos.

import { AIR, ID, registry } from './blocks.js';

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
    this.breaking = null; // { x, y, z, progress } — quebra em andamento
  }

  target() {
    return raycast(this.world, this.player.eye, this.player.lookDir());
  }

  // Quebra instantânea (criativo). Retorna { id, x, y, z } ou null.
  breakInstant() {
    const hit = this.target();
    if (!hit) return null;
    const id = this.world.getBlock(hit.x, hit.y, hit.z);
    this.world.setBlock(hit.x, hit.y, hit.z, AIR);
    this.renderer.rebuildAt(hit.x, hit.z);
    return { id, x: hit.x, y: hit.y, z: hit.z };
  }

  // Quebra progressiva (sobrevivência). Chamar a cada frame com o botão
  // pressionado; speedFor(block) → multiplicador da ferramenta em mãos.
  // Retorna { id, x, y, z } quando o bloco quebra; null enquanto progride.
  updateBreaking(dt, speedFor) {
    const hit = this.target();
    if (!hit) { this.breaking = null; return null; }

    const id = this.world.getBlock(hit.x, hit.y, hit.z);
    const block = registry.get(id);
    if (!block || block.hardness === Infinity) { this.breaking = null; return null; }

    // mirou em outro bloco → recomeça o progresso
    if (!this.breaking || this.breaking.x !== hit.x || this.breaking.y !== hit.y || this.breaking.z !== hit.z) {
      this.breaking = { x: hit.x, y: hit.y, z: hit.z, progress: 0 };
    }

    const time = Math.max(0.05, block.hardness / speedFor(block));
    this.breaking.progress += dt / time;

    if (this.breaking.progress >= 1) {
      this.world.setBlock(hit.x, hit.y, hit.z, AIR);
      this.renderer.rebuildAt(hit.x, hit.z);
      this.breaking = null;
      return { id, x: hit.x, y: hit.y, z: hit.z };
    }
    return null;
  }

  stopBreaking() { this.breaking = null; }

  // Coloca um bloco na face mirada. Retorna true se colocou.
  placeBlock(blockId) {
    if (!blockId || blockId === AIR) return false;
    const hit = this.target();
    if (!hit) return false;
    const px = hit.x + hit.face.x;
    const py = hit.y + hit.face.y;
    const pz = hit.z + hit.face.z;
    const current = this.world.getBlock(px, py, pz);
    if (current !== AIR && current !== ID.WATER) return false;
    if (this.player.intersectsBlock(px, py, pz)) return false; // não colocar dentro de si
    this.world.setBlock(px, py, pz, blockId);
    this.renderer.rebuildAt(px, pz);
    return true;
  }
}
