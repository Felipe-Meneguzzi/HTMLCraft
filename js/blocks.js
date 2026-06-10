// Sistema de blocos orientado a objetos.
// Para adicionar um bloco novo: criar uma subclasse (ou instância de Block
// com cores/painter próprios) e registrá-la no registry no fim do arquivo.

import { mulberry32 } from './noise.js';

export const TILE = 16;       // resolução de cada textura (16x16 px)
export const FACE = { TOP: 0, SIDE: 1, BOTTOM: 2 }; // colunas do atlas

// ---------------------------------------------------------------------------
// Classe base
// ---------------------------------------------------------------------------
export class Block {
  /**
   * @param {object} opts
   *  id          — id numérico único (0 = ar)
   *  name        — nome exibido ao jogador
   *  color       — cor base [r,g,b] (0-255)
   *  topColor    — cor do topo (opcional, default = color)
   *  bottomColor — cor da base (opcional, default = color)
   *  solid       — colide com o jogador?
   *  transparent — deixa ver através (vidro, água, folhas)?
   *  opacity     — 1 = opaco; < 1 usa material transparente
   *  inCreative  — aparece no inventário criativo?
   *  hardness    — segundos para quebrar com a mão (Infinity = inquebrável)
   *  tool        — 'pickaxe' | 'axe' | 'shovel' | null (ferramenta que acelera)
   *  drops       — itens dropados ao quebrar: [[itemId, count], ...]
   */
  constructor(opts) {
    this.id = opts.id;
    this.name = opts.name;
    this.color = opts.color || [255, 0, 255];
    this.topColor = opts.topColor || this.color;
    this.bottomColor = opts.bottomColor || this.color;
    this.solid = opts.solid !== false;
    this.transparent = opts.transparent === true;
    this.opacity = opts.opacity ?? 1;
    this.inCreative = opts.inCreative !== false;
    this.noiseAmount = opts.noiseAmount ?? 18; // variação de brilho por pixel
    this.hardness = opts.hardness ?? 1;
    this.tool = opts.tool ?? null;
    this.drops = opts.drops !== undefined ? opts.drops : [[this.id, 1]];
  }

  colorFor(face) {
    if (face === FACE.TOP) return this.topColor;
    if (face === FACE.BOTTOM) return this.bottomColor;
    return this.color;
  }

  // Drops ao quebrar — sobrescrever para drops probabilísticos
  // (ex.: cascalho → sílex em items.js).
  rollDrops() {
    return this.drops;
  }

  // Desenha a textura de uma face no contexto 2D, na posição (px, py).
  // rng é determinístico por (bloco, face) — texturas idênticas a cada load.
  paintFace(ctx, px, py, face, rng) {
    this.paintNoisyBase(ctx, px, py, this.colorFor(face), rng);
  }

  paintNoisyBase(ctx, px, py, [r, g, b], rng, amount = this.noiseAmount) {
    const img = ctx.createImageData(TILE, TILE);
    for (let i = 0; i < TILE * TILE; i++) {
      const v = (rng() - 0.5) * 2 * amount;
      img.data[i * 4 + 0] = Math.max(0, Math.min(255, r + v));
      img.data[i * 4 + 1] = Math.max(0, Math.min(255, g + v));
      img.data[i * 4 + 2] = Math.max(0, Math.min(255, b + v));
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, px, py);
  }

  paintSpeckles(ctx, px, py, [r, g, b], rng, count, size = 2) {
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    for (let i = 0; i < count; i++) {
      const x = Math.floor(rng() * (TILE - size));
      const y = Math.floor(rng() * (TILE - size));
      ctx.fillRect(px + x, py + y, size, size);
    }
  }
}

// ---------------------------------------------------------------------------
// Blocos com texturas especiais
// ---------------------------------------------------------------------------

export class GrassBlock extends Block {
  paintFace(ctx, px, py, face, rng) {
    if (face === FACE.SIDE) {
      // terra com faixa de grama no topo — edita os pixels já pintados
      // para a borda irregular não deixar furos de alfa zero
      this.paintNoisyBase(ctx, px, py, this.bottomColor, rng);
      const band = ctx.getImageData(px, py, TILE, 4);
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < TILE; x++) {
          if (y === 3 && rng() < 0.5) continue; // borda irregular: mantém a terra
          const v = (rng() - 0.5) * 30;
          const i = (y * TILE + x) * 4;
          band.data[i] = 95 + v; band.data[i + 1] = 159 + v; band.data[i + 2] = 53 + v;
          band.data[i + 3] = 255;
        }
      }
      ctx.putImageData(band, px, py);
    } else {
      super.paintFace(ctx, px, py, face, rng);
    }
  }
}

export class LogBlock extends Block {
  paintFace(ctx, px, py, face, rng) {
    if (face === FACE.TOP || face === FACE.BOTTOM) {
      // anéis do tronco
      this.paintNoisyBase(ctx, px, py, [168, 134, 81], rng, 10);
      ctx.strokeStyle = 'rgb(116,90,53)';
      ctx.lineWidth = 1;
      for (let r = 2; r <= 7; r += 2) {
        ctx.strokeRect(px + 8 - r, py + 8 - r, r * 2, r * 2);
      }
    } else {
      // casca com estrias verticais
      this.paintNoisyBase(ctx, px, py, this.color, rng);
      ctx.fillStyle = 'rgba(60,44,24,0.55)';
      for (let i = 0; i < 5; i++) {
        const x = Math.floor(rng() * TILE);
        const h = 6 + Math.floor(rng() * 10);
        const y = Math.floor(rng() * (TILE - h));
        ctx.fillRect(px + x, py + y, 1, h);
      }
    }
  }
}

export class CobbleBlock extends Block {
  paintFace(ctx, px, py, face, rng) {
    this.paintNoisyBase(ctx, px, py, this.color, rng, 12);
    // pedras irregulares com contorno escuro
    ctx.strokeStyle = 'rgba(40,40,40,0.7)';
    ctx.lineWidth = 1;
    const cells = [[0, 0, 6, 5], [6, 0, 10, 6], [0, 5, 5, 6], [5, 6, 6, 5], [11, 6, 5, 5], [0, 11, 7, 5], [7, 11, 9, 5]];
    for (const [cx, cy, w, h] of cells) {
      ctx.strokeRect(px + cx + 0.5, py + cy + 0.5, w - 1, h - 1);
      const light = rng() * 24 - 12;
      ctx.fillStyle = `rgba(${light > 0 ? 255 : 0},${light > 0 ? 255 : 0},${light > 0 ? 255 : 0},${Math.abs(light) / 160})`;
      ctx.fillRect(px + cx + 1, py + cy + 1, w - 2, h - 2);
    }
  }
}

export class PlanksBlock extends Block {
  paintFace(ctx, px, py, face, rng) {
    this.paintNoisyBase(ctx, px, py, this.color, rng, 8);
    ctx.fillStyle = 'rgba(80,58,30,0.8)';
    for (let y = 3; y < TILE; y += 4) ctx.fillRect(px, py + y, TILE, 1);
    // encaixes verticais alternados
    ctx.fillRect(px + 4, py, 1, 3);
    ctx.fillRect(px + 11, py + 4, 1, 3);
    ctx.fillRect(px + 6, py + 8, 1, 3);
    ctx.fillRect(px + 13, py + 12, 1, 4);
  }
}

export class BrickBlock extends Block {
  paintFace(ctx, px, py, face, rng) {
    this.paintNoisyBase(ctx, px, py, this.color, rng, 10);
    ctx.fillStyle = 'rgb(180,180,180)'; // argamassa
    for (let y = 0; y < TILE; y += 4) ctx.fillRect(px, py + y + 3, TILE, 1);
    for (let row = 0; row < 4; row++) {
      const off = row % 2 === 0 ? 4 : 0;
      for (let x = off; x < TILE; x += 8) ctx.fillRect(px + x, py + row * 4, 1, 3);
    }
  }
}

export class OreBlock extends Block {
  constructor(opts) {
    super({ ...opts, color: [125, 125, 125] }); // base de pedra
    this.oreColor = opts.oreColor;
  }
  paintFace(ctx, px, py, face, rng) {
    this.paintNoisyBase(ctx, px, py, this.color, rng, 14);
    this.paintSpeckles(ctx, px, py, this.oreColor, rng, 7, 2);
    // brilho nos veios
    const [r, g, b] = this.oreColor;
    this.paintSpeckles(ctx, px, py, [Math.min(255, r + 60), Math.min(255, g + 60), Math.min(255, b + 60)], rng, 4, 1);
  }
}

export class GlassBlock extends Block {
  paintFace(ctx, px, py, face, rng) {
    ctx.clearRect(px, py, TILE, TILE);
    ctx.fillStyle = 'rgba(200,230,240,0.25)';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(230,245,250,0.9)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
    // reflexo diagonal
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(px + 2, py + 3, 1, 4);
    ctx.fillRect(px + 3, py + 2, 1, 4);
    ctx.fillRect(px + 4, py + 5, 1, 3);
  }
}

export class LeavesBlock extends Block {
  paintFace(ctx, px, py, face, rng) {
    this.paintNoisyBase(ctx, px, py, this.color, rng, 26);
    // buracos escuros para dar profundidade
    this.paintSpeckles(ctx, px, py, [26, 48, 18], rng, 10, 1);
  }
}

export class WaterBlock extends Block {
  paintFace(ctx, px, py, face, rng) {
    ctx.clearRect(px, py, TILE, TILE);
    const img = ctx.createImageData(TILE, TILE);
    for (let i = 0; i < TILE * TILE; i++) {
      const v = (rng() - 0.5) * 24;
      img.data[i * 4 + 0] = 47 + v;
      img.data[i * 4 + 1] = 87 + v;
      img.data[i * 4 + 2] = 190 + v;
      img.data[i * 4 + 3] = 178; // alfa do pixel — água translúcida
    }
    ctx.putImageData(img, px, py);
  }
}

export class CraftingTableBlock extends Block {
  paintFace(ctx, px, py, face, rng) {
    this.paintNoisyBase(ctx, px, py, this.colorFor(face), rng, 8);
    if (face === FACE.TOP) {
      // tampo com grade de trabalho
      ctx.strokeStyle = 'rgba(80,58,30,0.9)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 1.5, py + 1.5, TILE - 3, TILE - 3);
      ctx.beginPath();
      ctx.moveTo(px + 8, py + 2); ctx.lineTo(px + 8, py + 14);
      ctx.moveTo(px + 2, py + 8); ctx.lineTo(px + 14, py + 8);
      ctx.stroke();
    } else if (face === FACE.SIDE) {
      // lateral com "bancada": faixa superior escura e ferramentas estilizadas
      ctx.fillStyle = 'rgba(80,58,30,0.85)';
      ctx.fillRect(px, py, TILE, 2);
      ctx.fillStyle = 'rgb(60,44,24)';
      ctx.fillRect(px + 3, py + 5, 4, 5);   // serra
      ctx.fillRect(px + 9, py + 5, 4, 5);   // martelo
      ctx.fillStyle = 'rgb(190,190,190)';
      ctx.fillRect(px + 4, py + 6, 2, 3);
      ctx.fillRect(px + 10, py + 6, 2, 3);
    }
  }
}

export class FurnaceBlock extends Block {
  paintFace(ctx, px, py, face, rng) {
    this.paintNoisyBase(ctx, px, py, [110, 110, 110], rng, 12);
    if (face === FACE.SIDE) {
      ctx.fillStyle = 'rgb(70,70,70)';
      ctx.fillRect(px, py, TILE, 2);
      ctx.fillStyle = 'rgb(35,35,35)';
      ctx.fillRect(px + 4, py + 8, 8, 7);   // boca
      ctx.fillStyle = 'rgb(255,140,30)';
      ctx.fillRect(px + 5, py + 12, 6, 3);  // brasas
      ctx.fillStyle = 'rgb(255,210,90)';
      ctx.fillRect(px + 7, py + 12, 2, 2);
    }
  }
}

export class FireBlock extends Block {
  paintFace(ctx, px, py, face, rng) {
    // chamas em colunas de altura aleatória sobre fundo transparente (cutout)
    ctx.clearRect(px, py, TILE, TILE);
    for (let x = 0; x < TILE; x++) {
      const h = 5 + Math.floor(rng() * 10);
      for (let y = 0; y < h; y++) {
        if (rng() > 0.85) continue;
        ctx.fillStyle = y > h - 3
          ? 'rgb(255,220,90)'
          : (rng() < 0.25 ? 'rgb(255,90,20)' : 'rgb(255,140,30)');
        ctx.fillRect(px + x, py + TILE - 1 - y, 1, 1);
      }
    }
  }
}

export class BedBlock extends Block {
  paintFace(ctx, px, py, face, rng) {
    if (face === FACE.TOP) {
      this.paintNoisyBase(ctx, px, py, [170, 45, 45], rng, 8);   // cobertor
      ctx.fillStyle = 'rgb(235,235,235)';                        // travesseiro
      ctx.fillRect(px + 2, py + 1, 12, 4);
      ctx.fillStyle = 'rgba(110,25,25,0.85)';                    // dobra
      ctx.fillRect(px, py + 6, TILE, 1);
    } else if (face === FACE.BOTTOM) {
      this.paintNoisyBase(ctx, px, py, [157, 128, 79], rng, 8);  // base de madeira
    } else {
      this.paintNoisyBase(ctx, px, py, [170, 45, 45], rng, 8);
      ctx.fillStyle = 'rgb(120,90,55)';                          // estrutura
      ctx.fillRect(px, py + 11, TILE, 5);
    }
  }
}

export class SandstoneBlock extends Block {
  paintFace(ctx, px, py, face, rng) {
    this.paintNoisyBase(ctx, px, py, this.colorFor(face), rng, 8);
    if (face === FACE.SIDE) {
      ctx.fillStyle = 'rgba(160,140,90,0.6)';
      ctx.fillRect(px, py + 3, TILE, 1);
      ctx.fillRect(px, py + 12, TILE, 1);
    }
  }
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------
export class BlockRegistry {
  constructor() {
    this.byId = new Map();
  }
  register(block) {
    if (this.byId.has(block.id)) throw new Error(`id de bloco duplicado: ${block.id}`);
    this.byId.set(block.id, block);
    return block;
  }
  get(id) { return this.byId.get(id); }
  isSolid(id) { const b = this.byId.get(id); return b ? b.solid : false; }
  isTransparent(id) { if (id === AIR) return true; const b = this.byId.get(id); return b ? b.transparent : false; }
  creativeList() {
    return [...this.byId.values()].filter(b => b.id !== AIR && b.inCreative);
  }
  maxId() { return Math.max(...this.byId.keys()); }
}

export const AIR = 0;

export const registry = new BlockRegistry();

// --- ids ---
export const ID = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, COBBLE: 4, LOG: 5, LEAVES: 6,
  PLANKS: 7, SAND: 8, GRAVEL: 9, GLASS: 10, BRICK: 11, BEDROCK: 12,
  WATER: 13, SNOW: 14, COAL_ORE: 15, IRON_ORE: 16, GOLD_ORE: 17,
  DIAMOND_ORE: 18, OBSIDIAN: 19, SANDSTONE: 20, WOOL_WHITE: 21,
  WOOL_RED: 22, WOOL_BLUE: 23, GLOWSTONE: 24, CRAFTING_TABLE: 25,
  FURNACE: 26, FIRE: 27, BED: 28,
};

registry.register(new Block({ id: ID.AIR, name: 'Ar', solid: false, transparent: true, inCreative: false }));
registry.register(new GrassBlock({ id: ID.GRASS, name: 'Grama', topColor: [95, 159, 53], color: [134, 96, 67], bottomColor: [134, 96, 67], hardness: 0.9, tool: 'shovel', drops: [[ID.DIRT, 1]] }));
registry.register(new Block({ id: ID.DIRT, name: 'Terra', color: [134, 96, 67], hardness: 0.75, tool: 'shovel' }));
registry.register(new Block({ id: ID.STONE, name: 'Pedra Lisa', color: [125, 125, 125], noiseAmount: 10, hardness: 7.5, tool: 'pickaxe', drops: [[ID.COBBLE, 1]] }));
registry.register(new CobbleBlock({ id: ID.COBBLE, name: 'Pedregulho', color: [110, 110, 110], hardness: 7.5, tool: 'pickaxe' }));
registry.register(new LogBlock({ id: ID.LOG, name: 'Madeira (Tronco)', color: [102, 81, 50], hardness: 3, tool: 'axe' }));
registry.register(new LeavesBlock({ id: ID.LEAVES, name: 'Folhas', color: [58, 95, 36], transparent: true, hardness: 0.3, drops: [] }));
registry.register(new PlanksBlock({ id: ID.PLANKS, name: 'Tábuas de Madeira', color: [157, 128, 79], hardness: 3, tool: 'axe' }));
registry.register(new Block({ id: ID.SAND, name: 'Areia', color: [219, 207, 163], noiseAmount: 12, hardness: 0.75, tool: 'shovel' }));
registry.register(new Block({ id: ID.GRAVEL, name: 'Cascalho', color: [127, 124, 122], noiseAmount: 30, hardness: 0.9, tool: 'shovel' }));
registry.register(new GlassBlock({ id: ID.GLASS, name: 'Vidro', color: [220, 240, 245], transparent: true, opacity: 0.45, hardness: 0.5, drops: [] }));
registry.register(new BrickBlock({ id: ID.BRICK, name: 'Tijolos', color: [150, 84, 66], hardness: 7.5, tool: 'pickaxe' }));
registry.register(new Block({ id: ID.BEDROCK, name: 'Rocha-Matriz', color: [60, 60, 60], noiseAmount: 35, hardness: Infinity, drops: [] }));
registry.register(new WaterBlock({ id: ID.WATER, name: 'Água', color: [47, 87, 190], solid: false, transparent: true, opacity: 0.7, hardness: Infinity, drops: [] }));
registry.register(new Block({ id: ID.SNOW, name: 'Neve', color: [245, 250, 250], noiseAmount: 6, hardness: 0.3, tool: 'shovel' }));
registry.register(new OreBlock({ id: ID.COAL_ORE, name: 'Minério de Carvão', oreColor: [40, 40, 40], hardness: 15, tool: 'pickaxe' }));
registry.register(new OreBlock({ id: ID.IRON_ORE, name: 'Minério de Ferro', oreColor: [216, 175, 147], hardness: 15, tool: 'pickaxe' }));
registry.register(new OreBlock({ id: ID.GOLD_ORE, name: 'Minério de Ouro', oreColor: [250, 220, 80], hardness: 15, tool: 'pickaxe' }));
registry.register(new OreBlock({ id: ID.DIAMOND_ORE, name: 'Minério de Diamante', oreColor: [90, 230, 220], hardness: 15, tool: 'pickaxe' }));
registry.register(new Block({ id: ID.OBSIDIAN, name: 'Obsidiana', color: [25, 18, 38], noiseAmount: 14, hardness: 50, tool: 'pickaxe' }));
registry.register(new SandstoneBlock({ id: ID.SANDSTONE, name: 'Arenito', color: [212, 200, 150], topColor: [222, 210, 160], hardness: 4, tool: 'pickaxe' }));
registry.register(new Block({ id: ID.WOOL_WHITE, name: 'Lã Branca', color: [235, 235, 235], noiseAmount: 10, hardness: 1.2 }));
registry.register(new Block({ id: ID.WOOL_RED, name: 'Lã Vermelha', color: [180, 52, 52], noiseAmount: 10, hardness: 1.2 }));
registry.register(new Block({ id: ID.WOOL_BLUE, name: 'Lã Azul', color: [60, 80, 180], noiseAmount: 10, hardness: 1.2 }));
registry.register(new Block({ id: ID.GLOWSTONE, name: 'Pedra Luminosa', color: [255, 220, 120], noiseAmount: 40, hardness: 0.5 }));
registry.register(new CraftingTableBlock({ id: ID.CRAFTING_TABLE, name: 'Mesa de Trabalho', color: [157, 128, 79], topColor: [170, 140, 88], hardness: 3, tool: 'axe' }));
registry.register(new FurnaceBlock({ id: ID.FURNACE, name: 'Fornalha', color: [110, 110, 110], hardness: 3.5, tool: 'pickaxe' }));
registry.register(new FireBlock({ id: ID.FIRE, name: 'Fogo', color: [255, 140, 30], solid: false, transparent: true, hardness: 0.05, drops: [], inCreative: false }));
registry.register(new BedBlock({ id: ID.BED, name: 'Cama', color: [170, 45, 45], hardness: 0.6, tool: 'axe' }));

// ---------------------------------------------------------------------------
// Atlas de texturas — cada bloco ocupa uma linha; colunas = topo, lado, base.
// ---------------------------------------------------------------------------
export function buildAtlas() {
  const rows = registry.maxId() + 1;
  const canvas = document.createElement('canvas');
  canvas.width = TILE * 3;
  canvas.height = TILE * rows;
  const ctx = canvas.getContext('2d');

  for (const block of registry.byId.values()) {
    if (block.id === AIR) continue;
    for (const face of [FACE.TOP, FACE.SIDE, FACE.BOTTOM]) {
      const rng = mulberry32(block.id * 7919 + face * 131);
      block.paintFace(ctx, face * TILE, block.id * TILE, face, rng);
    }
  }
  return { canvas, rows };
}

// UVs (normalizados) da face de um bloco no atlas.
export function faceUV(blockId, face, rows) {
  const u0 = face / 3;
  const u1 = (face + 1) / 3;
  // eixo V do canvas cresce para baixo; em UV de textura, para cima
  const v1 = 1 - blockId / rows;
  const v0 = 1 - (blockId + 1) / rows;
  return { u0, v0, u1, v1 };
}
