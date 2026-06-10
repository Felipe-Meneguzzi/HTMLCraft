// Mundo em chunks com geração procedural baseada em seed.
// Grade universal: todo bloco ocupa uma célula inteira (x, y, z) ∈ ℤ³.

import { ID, AIR } from './blocks.js';
import { hashSeed, hash2, hash3, ValueNoise2D } from './noise.js';

export const CHUNK = 16;       // largura/profundidade do chunk
export const HEIGHT = 64;      // altura do mundo
export const SEA_LEVEL = 22;

const idx = (x, y, z) => (y * CHUNK + z) * CHUNK + x;

export class Chunk {
  constructor(cx, cz) {
    this.cx = cx;
    this.cz = cz;
    this.data = new Uint8Array(CHUNK * HEIGHT * CHUNK);
  }
  get(x, y, z) { return this.data[idx(x, y, z)]; }
  set(x, y, z, id) { this.data[idx(x, y, z)] = id; }
}

export class World {
  constructor(seedString) {
    this.seedString = seedString;
    this.seed = hashSeed(seedString);
    this.chunks = new Map();          // "cx,cz" -> Chunk
    this.edits = new Map();           // "x,y,z" -> id (diferenças vs. terreno gerado)
    this.furnaces = new Map();        // "x,y,z" -> estado da fornalha (items, burn...)

    // Camadas de ruído independentes (offsets derivados da seed)
    this.heightNoise = new ValueNoise2D(this.seed ^ 0x9E3779B9); // relevo base
    this.mountainNoise = new ValueNoise2D(this.seed ^ 0x85EBCA6B); // picos
    this.maskNoise = new ValueNoise2D(this.seed ^ 0xC2B2AE35);    // onde há montanha/depressão
    this.biomeNoise = new ValueNoise2D(this.seed ^ 0x5BD1E995);   // desertos
    this.treeNoise = this.seed ^ 0x27D4EB2F;
    this.oreSeed = this.seed ^ 0x165667B1;
  }

  chunkKey(cx, cz) { return cx + ',' + cz; }

  getChunk(cx, cz) {
    const key = this.chunkKey(cx, cz);
    let chunk = this.chunks.get(key);
    if (!chunk) {
      chunk = this.generateChunk(cx, cz);
      this.chunks.set(key, chunk);
    }
    return chunk;
  }

  hasChunk(cx, cz) { return this.chunks.has(this.chunkKey(cx, cz)); }

  getBlock(x, y, z) {
    if (y < 0 || y >= HEIGHT) return AIR;
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    const chunk = this.getChunk(cx, cz);
    return chunk.get(x - cx * CHUNK, y, z - cz * CHUNK);
  }

  // setBlock registra a edição para o sistema de save.
  setBlock(x, y, z, id) {
    if (y < 0 || y >= HEIGHT) return;
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    const chunk = this.getChunk(cx, cz);
    chunk.set(x - cx * CHUNK, y, z - cz * CHUNK, id);
    this.edits.set(`${x},${y},${z}`, id);
  }

  // -------------------------------------------------------------------------
  // Geração de terreno
  // -------------------------------------------------------------------------

  // Altura do terreno em coordenadas de mundo — determinística pela seed.
  terrainHeight(x, z) {
    // planícies: ondulação suave em torno da altura base
    const plains = this.heightNoise.fbm(x / 64, z / 64, 4) * 8; // 0..8

    // máscara continental decide o bioma de relevo:
    //   > 0.62 → montanhas | < 0.34 → depressões (lagos) | meio → planícies
    const mask = this.maskNoise.fbm(x / 180, z / 180, 3);

    let h = 24 + plains;

    if (mask > 0.62) {
      const t = Math.min(1, (mask - 0.62) / 0.18); // intensidade da montanha
      const peaks = this.mountainNoise.fbm(x / 48, z / 48, 5, 2, 0.55);
      h += t * peaks * 30;
    } else if (mask < 0.34) {
      const t = Math.min(1, (0.34 - mask) / 0.14); // intensidade da depressão
      h -= t * 9;
    }

    return Math.max(2, Math.min(HEIGHT - 8, Math.floor(h)));
  }

  // Bioma de deserto: regiões grandes definidas por ruído próprio
  // (~15% do mundo em média, 8-22% conforme a seed).
  isDesert(x, z) {
    return this.biomeNoise.fbm(x / 150, z / 150, 3) > 0.66;
  }

  oreAt(wx, y, wz) {
    const r = hash3(wx, y, wz, this.oreSeed);
    if (y < 14 && r < 0.004) return ID.DIAMOND_ORE;
    if (y < 20 && r >= 0.004 && r < 0.012) return ID.GOLD_ORE;
    if (y < 34 && r >= 0.012 && r < 0.032) return ID.IRON_ORE;
    if (r >= 0.032 && r < 0.062) return ID.COAL_ORE;
    return ID.STONE;
  }

  generateChunk(cx, cz) {
    const chunk = new Chunk(cx, cz);

    for (let lx = 0; lx < CHUNK; lx++) {
      for (let lz = 0; lz < CHUNK; lz++) {
        const wx = cx * CHUNK + lx;
        const wz = cz * CHUNK + lz;
        const h = this.terrainHeight(wx, wz);
        const underWater = h < SEA_LEVEL;
        const desert = this.isDesert(wx, wz);
        const snowy = h > 44 && !desert;

        for (let y = 0; y <= h; y++) {
          let id;
          if (y === 0) id = ID.BEDROCK;
          else if (desert && !underWater) {
            // deserto: areia na superfície, arenito por baixo
            if (y < h - 4) id = this.oreAt(wx, y, wz);
            else if (y < h - 2) id = ID.SANDSTONE;
            else id = ID.SAND;
          }
          else if (y < h - 3) id = this.oreAt(wx, y, wz);
          else if (y < h) id = underWater ? ID.SAND : ID.DIRT;
          else { // superfície
            if (underWater) id = ID.SAND;
            else if (snowy) id = ID.SNOW;
            else id = ID.GRASS;
          }
          chunk.set(lx, y, lz, id);
        }

        // água preenche depressões até o nível do mar
        for (let y = h + 1; y <= SEA_LEVEL; y++) {
          chunk.set(lx, y, lz, ID.WATER);
        }
      }
    }

    this.plantTrees(chunk, cx, cz);
    this.applyEdits(chunk, cx, cz);
    return chunk;
  }

  // Árvores determinísticas — tronco plantado longe da borda do chunk para a
  // copa (raio 2) caber inteira sem depender de chunks vizinhos.
  plantTrees(chunk, cx, cz) {
    for (let lx = 2; lx < CHUNK - 2; lx++) {
      for (let lz = 2; lz < CHUNK - 2; lz++) {
        const wx = cx * CHUNK + lx;
        const wz = cz * CHUNK + lz;
        if (hash2(wx, wz, this.treeNoise) > 0.012) continue;
        if (this.isDesert(wx, wz)) continue; // deserto não tem árvores

        const h = this.terrainHeight(wx, wz);
        if (chunk.get(lx, h, lz) !== ID.GRASS) continue;

        const trunkH = 4 + Math.floor(hash2(wx, wz, this.treeNoise ^ 77) * 3); // 4-6
        const top = h + trunkH;
        if (top + 2 >= HEIGHT) continue;

        chunk.set(lx, h, lz, ID.DIRT);
        for (let y = h + 1; y <= top; y++) chunk.set(lx, y, lz, ID.LOG);

        // copa: duas camadas largas + topo em cruz
        for (let dy = -2; dy <= 0; dy++) {
          const r = dy === 0 ? 1 : 2;
          for (let dx = -r; dx <= r; dx++) {
            for (let dz = -r; dz <= r; dz++) {
              if (dx === 0 && dz === 0 && dy < 0) continue; // tronco
              if (Math.abs(dx) === r && Math.abs(dz) === r && hash3(wx + dx, top + dy, wz + dz, this.treeNoise) < 0.5) continue;
              const y = top + dy;
              if (chunk.get(lx + dx, y, lz + dz) === AIR) chunk.set(lx + dx, y, lz + dz, ID.LEAVES);
            }
          }
        }
        chunk.set(lx, top + 1, lz, ID.LEAVES);
        if (chunk.get(lx + 1, top + 1, lz) === AIR) chunk.set(lx + 1, top + 1, lz, ID.LEAVES);
        if (chunk.get(lx - 1, top + 1, lz) === AIR) chunk.set(lx - 1, top + 1, lz, ID.LEAVES);
        if (chunk.get(lx, top + 1, lz + 1) === AIR) chunk.set(lx, top + 1, lz + 1, ID.LEAVES);
        if (chunk.get(lx, top + 1, lz - 1) === AIR) chunk.set(lx, top + 1, lz - 1, ID.LEAVES);
      }
    }
  }

  // Reaplica edições salvas (do save carregado) ao gerar o chunk.
  applyEdits(chunk, cx, cz) {
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    for (const [key, id] of this.edits) {
      const [x, y, z] = key.split(',').map(Number);
      if (x >= x0 && x < x0 + CHUNK && z >= z0 && z < z0 + CHUNK) {
        chunk.set(x - x0, y, z - z0, id);
      }
    }
  }

  // Altura segura para spawn do jogador (primeiro bloco de ar acima do terreno).
  spawnPoint() {
    const h = this.terrainHeight(0, 0);
    return { x: 0.5, y: Math.max(h, SEA_LEVEL) + 2, z: 0.5 };
  }
}
