// Itens (blocos + itens puros), stacks, receitas, fundição e combate.
// Convenção: ids < 100 são blocos; ids >= 100 são itens não-colocáveis.

import { ID, registry as blockRegistry } from './blocks.js';

export const STACK_MAX = 64;

export const ITEM_ID = {
  STICK: 100,
  WOODEN_PICKAXE: 101, WOODEN_AXE: 102, WOODEN_SHOVEL: 103,
  STONE_PICKAXE: 104, STONE_AXE: 105, STONE_SHOVEL: 106,
  COAL: 107, IRON_INGOT: 108, GOLD_INGOT: 109, DIAMOND: 110,
  IRON_PICKAXE: 111, IRON_AXE: 112, IRON_SHOVEL: 113,
  GOLD_PICKAXE: 114, GOLD_AXE: 115, GOLD_SHOVEL: 116,
  DIAMOND_PICKAXE: 117, DIAMOND_AXE: 118, DIAMOND_SHOVEL: 119,
  WOODEN_SWORD: 120, STONE_SWORD: 121, IRON_SWORD: 122, GOLD_SWORD: 123, DIAMOND_SWORD: 124,
  PORKCHOP: 125, BEEF: 126, LEATHER: 127, FEATHER: 128, ROTTEN_FLESH: 129, STRING: 130,
  COOKED_PORKCHOP: 131, COOKED_BEEF: 132, FLINT: 133, FLINT_AND_STEEL: 134,
  EGG_PIG: 140, EGG_COW: 141, EGG_SHEEP: 142, EGG_CHICKEN: 143, EGG_ZOMBIE: 144, EGG_SPIDER: 145,
  LEATHER_HELMET: 150, LEATHER_CHESTPLATE: 151, LEATHER_LEGGINGS: 152, LEATHER_BOOTS: 153,
  IRON_HELMET: 154, IRON_CHESTPLATE: 155, IRON_LEGGINGS: 156, IRON_BOOTS: 157,
  GOLD_HELMET: 158, GOLD_CHESTPLATE: 159, GOLD_LEGGINGS: 160, GOLD_BOOTS: 161,
  DIAMOND_HELMET: 162, DIAMOND_CHESTPLATE: 163, DIAMOND_LEGGINGS: 164, DIAMOND_BOOTS: 165,
};

export function isBlockId(id) { return id < 100; }

// ---------------------------------------------------------------------------
// Itens puros
// ---------------------------------------------------------------------------
export class Item {
  /**
   * id      — id numérico (>= 100)
   * name    — nome exibido
   * tool    — 'pickaxe' | 'axe' | 'shovel' (acelera blocos com o mesmo tool)
   * speed   — multiplicador de velocidade de mineração
   * damage  — dano de ataque corpo-a-corpo (mão = 1)
   * egg     — tipo de mob que este ovo spawna ('pig', 'zombie', ...)
   * armor   — 'head' | 'chest' | 'legs' | 'feet' (slot de equipamento)
   * defense — pontos de armadura (cada ponto = -4% de dano, máx. 20)
   * food    — PV recuperados ao comer (clique direito, sobrevivência)
   * stack   — máximo por slot (64; ferramentas/armaduras usam 1)
   * inCreative — aparece na paleta do criativo? (default: sim)
   * paint   — desenha o ícone 16x16 no contexto 2D
   */
  constructor({ id, name, tool = null, speed = 1, damage = 1, egg = null,
                armor = null, defense = 0, food = 0, stack = STACK_MAX,
                inCreative = true, paint }) {
    this.id = id;
    this.name = name;
    this.tool = tool;
    this.speed = speed;
    this.damage = damage;
    this.egg = egg;
    this.armor = armor;
    this.defense = defense;
    this.food = food;
    this.stack = stack;
    this.inCreative = inCreative;
    this.paint = paint;
  }
}

// Limite de stack de qualquer id (blocos sempre 64).
export function stackMax(id) {
  if (isBlockId(id)) return STACK_MAX;
  return itemRegistry.get(id)?.stack ?? STACK_MAX;
}

// --- pintores de ícones (pixel art 16x16) ---
const WOOD = 'rgb(157,128,79)';
const WOOD_DARK = 'rgb(107,79,42)';
const C_STONE = 'rgb(125,125,125)';
const C_IRON = 'rgb(216,216,216)';
const C_GOLD = 'rgb(252,220,90)';
const C_DIAMOND = 'rgb(90,230,220)';

function paintStick(ctx) {
  ctx.fillStyle = WOOD_DARK;
  for (let i = 0; i < 9; i++) ctx.fillRect(10 - i, 3 + i, 2, 2);
}

function paintHandle(ctx) {
  ctx.fillStyle = WOOD_DARK;
  for (let i = 0; i < 10; i++) ctx.fillRect(2 + i, 13 - i, 2, 2);
}

function paintPickaxe(headColor) {
  return (ctx) => {
    paintHandle(ctx);
    ctx.fillStyle = headColor;
    ctx.fillRect(4, 1, 8, 2);
    ctx.fillRect(2, 2, 3, 2);
    ctx.fillRect(11, 2, 3, 2);
    ctx.fillRect(1, 4, 2, 3);
    ctx.fillRect(13, 4, 2, 3);
  };
}

function paintAxe(headColor) {
  return (ctx) => {
    paintHandle(ctx);
    ctx.fillStyle = headColor;
    ctx.fillRect(8, 1, 5, 3);
    ctx.fillRect(7, 2, 4, 5);
    ctx.fillRect(9, 6, 3, 2);
  };
}

function paintShovel(headColor) {
  return (ctx) => {
    paintHandle(ctx);
    ctx.fillStyle = headColor;
    ctx.fillRect(10, 1, 5, 5);
    ctx.fillRect(11, 6, 3, 1);
  };
}

function paintSword(bladeColor) {
  return (ctx) => {
    ctx.fillStyle = bladeColor;
    for (let i = 0; i < 7; i++) ctx.fillRect(11 - i, 2 + i, 3, 2);
    ctx.fillStyle = 'rgb(90,70,40)';
    ctx.fillRect(3, 9, 5, 2);   // guarda
    ctx.fillStyle = WOOD_DARK;
    ctx.fillRect(2, 11, 3, 3);  // cabo
  };
}

function paintLump(color) {
  return (ctx) => {
    ctx.fillStyle = color;
    ctx.fillRect(4, 5, 8, 7);
    ctx.fillRect(3, 7, 10, 4);
    ctx.fillRect(6, 4, 5, 9);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(5, 6, 3, 2);
  };
}

function paintIngot(color, dark) {
  return (ctx) => {
    ctx.fillStyle = dark;
    ctx.fillRect(2, 9, 12, 4);
    ctx.fillStyle = color;
    ctx.fillRect(3, 6, 11, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(4, 7, 4, 1);
  };
}

function paintGem(color) {
  return (ctx) => {
    ctx.fillStyle = color;
    const rows = [[7, 2], [5, 6], [3, 10], [4, 8], [5, 6], [6, 4], [7, 2]];
    rows.forEach(([x, w], i) => ctx.fillRect(x, 4 + i, w, 1));
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillRect(6, 5, 2, 2);
  };
}

function paintMeat(main, edge) {
  return (ctx) => {
    ctx.fillStyle = edge;
    ctx.fillRect(3, 4, 10, 9);
    ctx.fillStyle = main;
    ctx.fillRect(4, 5, 8, 7);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(5, 6, 2, 3);
  };
}

function paintFeather(ctx) {
  ctx.fillStyle = 'rgb(240,240,240)';
  for (let i = 0; i < 8; i++) ctx.fillRect(10 - i, 2 + i, 3, 2);
  ctx.fillStyle = 'rgb(170,170,170)';
  for (let i = 0; i < 4; i++) ctx.fillRect(4 - Math.floor(i / 2), 9 + i, 2, 1);
}

function paintFlintSteel(ctx) {
  ctx.fillStyle = 'rgb(55,60,70)';        // sílex
  ctx.fillRect(3, 3, 5, 5);
  ctx.fillRect(2, 4, 2, 3);
  ctx.fillStyle = 'rgb(200,200,205)';     // arco de aço
  ctx.fillRect(8, 7, 6, 2);
  ctx.fillRect(7, 9, 2, 4);
  ctx.fillRect(8, 12, 6, 2);
  ctx.fillStyle = 'rgb(255,220,90)';      // faísca
  ctx.fillRect(9, 4, 2, 2);
  ctx.fillRect(11, 2, 1, 1);
}

function paintString(ctx) {
  ctx.fillStyle = 'rgb(220,220,220)';
  ctx.fillRect(3, 3, 2, 4);
  ctx.fillRect(5, 6, 2, 4);
  ctx.fillRect(7, 9, 2, 4);
  ctx.fillRect(9, 6, 2, 4);
  ctx.fillRect(11, 3, 2, 4);
}

// pintores de armadura — exportados para o inventário desenhar os
// placeholders translúcidos dos slots vazios
export function paintHelmet(color) {
  return (ctx) => {
    ctx.fillStyle = color;
    ctx.fillRect(4, 3, 8, 2);     // topo
    ctx.fillRect(3, 5, 10, 4);    // calota
    ctx.fillRect(3, 9, 3, 3);     // laterais
    ctx.fillRect(10, 9, 3, 3);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(6, 9, 4, 2);     // abertura do rosto
  };
}

export function paintChestplate(color) {
  return (ctx) => {
    ctx.fillStyle = color;
    ctx.fillRect(2, 3, 3, 5);     // mangas
    ctx.fillRect(11, 3, 3, 5);
    ctx.fillRect(5, 3, 6, 11);    // tronco
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(6, 3, 4, 1);     // gola
  };
}

export function paintLeggings(color) {
  return (ctx) => {
    ctx.fillStyle = color;
    ctx.fillRect(4, 3, 8, 3);     // cintura
    ctx.fillRect(4, 6, 3, 8);     // pernas
    ctx.fillRect(9, 6, 3, 8);
  };
}

export function paintBoots(color) {
  return (ctx) => {
    ctx.fillStyle = color;
    ctx.fillRect(3, 6, 3, 4);     // canos
    ctx.fillRect(10, 6, 3, 4);
    ctx.fillRect(3, 10, 5, 3);    // pés
    ctx.fillRect(10, 10, 5, 3);
  };
}

function paintEgg(base, spot) {
  return (ctx) => {
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.ellipse(8, 9, 5, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = spot;
    ctx.fillRect(5, 6, 2, 2);
    ctx.fillRect(9, 9, 2, 2);
    ctx.fillRect(7, 12, 2, 2);
    ctx.fillRect(10, 5, 2, 2);
  };
}

export const itemRegistry = new Map();
function reg(item) {
  if (itemRegistry.has(item.id)) throw new Error(`id de item duplicado: ${item.id}`);
  itemRegistry.set(item.id, item);
  return item;
}

reg(new Item({ id: ITEM_ID.STICK, name: 'Graveto', paint: paintStick }));
reg(new Item({ id: ITEM_ID.COAL, name: 'Carvão', paint: paintLump('rgb(40,40,40)') }));
reg(new Item({ id: ITEM_ID.IRON_INGOT, name: 'Barra de Ferro', paint: paintIngot(C_IRON, 'rgb(140,140,140)') }));
reg(new Item({ id: ITEM_ID.GOLD_INGOT, name: 'Barra de Ouro', paint: paintIngot(C_GOLD, 'rgb(180,140,30)') }));
reg(new Item({ id: ITEM_ID.DIAMOND, name: 'Diamante', paint: paintGem(C_DIAMOND) }));
reg(new Item({ id: ITEM_ID.PORKCHOP, name: 'Costeleta Crua', food: 3, paint: paintMeat('rgb(240,150,160)', 'rgb(200,100,110)') }));
reg(new Item({ id: ITEM_ID.BEEF, name: 'Bife Cru', food: 3, paint: paintMeat('rgb(190,60,60)', 'rgb(130,35,35)') }));
reg(new Item({ id: ITEM_ID.COOKED_PORKCHOP, name: 'Costeleta Assada', food: 8, paint: paintMeat('rgb(200,140,90)', 'rgb(140,90,50)') }));
reg(new Item({ id: ITEM_ID.COOKED_BEEF, name: 'Bife Assado', food: 8, paint: paintMeat('rgb(135,80,45)', 'rgb(85,48,25)') }));
reg(new Item({ id: ITEM_ID.LEATHER, name: 'Couro', paint: paintMeat('rgb(150,95,55)', 'rgb(110,68,38)') }));
reg(new Item({ id: ITEM_ID.FEATHER, name: 'Pena', paint: paintFeather }));
reg(new Item({ id: ITEM_ID.ROTTEN_FLESH, name: 'Carne Podre', food: 2, paint: paintMeat('rgb(130,140,60)', 'rgb(90,100,40)') }));
reg(new Item({ id: ITEM_ID.STRING, name: 'Linha', paint: paintString }));
reg(new Item({ id: ITEM_ID.FLINT, name: 'Sílex', paint: paintLump('rgb(55,60,70)') }));
reg(new Item({ id: ITEM_ID.FLINT_AND_STEEL, name: 'Pederneira e Ferro', stack: 1, paint: paintFlintSteel }));

// --- ferramentas e espadas por material ---
// [sufixo, material da receita, velocidade, dano da espada, cor, ids]
const TOOL_SETS = [
  ['Madeira', ID.PLANKS, 4, 4, WOOD,
    [ITEM_ID.WOODEN_PICKAXE, ITEM_ID.WOODEN_AXE, ITEM_ID.WOODEN_SHOVEL, ITEM_ID.WOODEN_SWORD]],
  ['Pedra', ID.COBBLE, 8, 5, C_STONE,
    [ITEM_ID.STONE_PICKAXE, ITEM_ID.STONE_AXE, ITEM_ID.STONE_SHOVEL, ITEM_ID.STONE_SWORD]],
  ['Ferro', ITEM_ID.IRON_INGOT, 12, 6, C_IRON,
    [ITEM_ID.IRON_PICKAXE, ITEM_ID.IRON_AXE, ITEM_ID.IRON_SHOVEL, ITEM_ID.IRON_SWORD]],
  ['Ouro', ITEM_ID.GOLD_INGOT, 24, 4, C_GOLD,
    [ITEM_ID.GOLD_PICKAXE, ITEM_ID.GOLD_AXE, ITEM_ID.GOLD_SHOVEL, ITEM_ID.GOLD_SWORD]],
  ['Diamante', ITEM_ID.DIAMOND, 16, 7, C_DIAMOND,
    [ITEM_ID.DIAMOND_PICKAXE, ITEM_ID.DIAMOND_AXE, ITEM_ID.DIAMOND_SHOVEL, ITEM_ID.DIAMOND_SWORD]],
];

// --- ovos de spawn (paleta do criativo) ---
const EGGS = [
  [ITEM_ID.EGG_PIG, 'Porco', 'pig', 'rgb(240,160,170)', 'rgb(200,100,110)'],
  [ITEM_ID.EGG_COW, 'Vaca', 'cow', 'rgb(120,85,55)', 'rgb(230,230,230)'],
  [ITEM_ID.EGG_SHEEP, 'Ovelha', 'sheep', 'rgb(230,228,220)', 'rgb(150,150,150)'],
  [ITEM_ID.EGG_CHICKEN, 'Galinha', 'chicken', 'rgb(245,245,245)', 'rgb(220,60,50)'],
  [ITEM_ID.EGG_ZOMBIE, 'Zumbi', 'zombie', 'rgb(106,168,79)', 'rgb(50,90,40)'],
  [ITEM_ID.EGG_SPIDER, 'Aranha', 'spider', 'rgb(50,45,45)', 'rgb(160,30,30)'],
];
for (const [id, name, mob, base, spot] of EGGS) {
  reg(new Item({ id, name: `Ovo de Spawn: ${name}`, egg: mob, inCreative: true, paint: paintEgg(base, spot) }));
}

// --- armaduras: capacete, peitoral, calças e botas por material ---
export const ARMOR_TYPES = ['head', 'chest', 'legs', 'feet'];
export const ARMOR_LABELS = ['Capacete', 'Peitoral', 'Calças', 'Botas'];
export const ARMOR_PAINTERS = [paintHelmet, paintChestplate, paintLeggings, paintBoots];

// [sufixo, material da receita, defesa por peça, cor, ids das 4 peças]
const ARMOR_SETS = [
  ['Couro', ITEM_ID.LEATHER, [1, 3, 2, 1], 'rgb(150,95,55)',
    [ITEM_ID.LEATHER_HELMET, ITEM_ID.LEATHER_CHESTPLATE, ITEM_ID.LEATHER_LEGGINGS, ITEM_ID.LEATHER_BOOTS]],
  ['Ferro', ITEM_ID.IRON_INGOT, [2, 6, 5, 2], C_IRON,
    [ITEM_ID.IRON_HELMET, ITEM_ID.IRON_CHESTPLATE, ITEM_ID.IRON_LEGGINGS, ITEM_ID.IRON_BOOTS]],
  ['Ouro', ITEM_ID.GOLD_INGOT, [2, 5, 3, 1], C_GOLD,
    [ITEM_ID.GOLD_HELMET, ITEM_ID.GOLD_CHESTPLATE, ITEM_ID.GOLD_LEGGINGS, ITEM_ID.GOLD_BOOTS]],
  ['Diamante', ITEM_ID.DIAMOND, [3, 8, 6, 3], C_DIAMOND,
    [ITEM_ID.DIAMOND_HELMET, ITEM_ID.DIAMOND_CHESTPLATE, ITEM_ID.DIAMOND_LEGGINGS, ITEM_ID.DIAMOND_BOOTS]],
];

export function creativeItems() {
  return [...itemRegistry.values()].filter(i => i.inCreative);
}

export function getItemName(id) {
  if (isBlockId(id)) return blockRegistry.get(id)?.name ?? '?';
  return itemRegistry.get(id)?.name ?? '?';
}

// Velocidade de mineração do stack em mãos contra um bloco.
export function miningSpeed(stack, block) {
  if (!stack) return 1;
  const item = itemRegistry.get(stack.id);
  if (item?.tool && item.tool === block.tool) return item.speed;
  return 1;
}

// Dano de ataque do stack em mãos (mão vazia / bloco = 1).
export function attackDamage(stack) {
  if (!stack) return 1;
  return itemRegistry.get(stack.id)?.damage ?? 1;
}

// ---------------------------------------------------------------------------
// Stacks
// ---------------------------------------------------------------------------
export function addToSlots(slots, id, count) {
  const max = stackMax(id);
  let remaining = count;
  for (const s of slots) {
    if (remaining <= 0) break;
    if (s && s.id === id && s.count < max) {
      const mv = Math.min(max - s.count, remaining);
      s.count += mv;
      remaining -= mv;
    }
  }
  for (let i = 0; i < slots.length && remaining > 0; i++) {
    if (!slots[i]) {
      const mv = Math.min(max, remaining);
      slots[i] = { id, count: mv };
      remaining -= mv;
    }
  }
  return remaining;
}

// ---------------------------------------------------------------------------
// Receitas de craft
// ---------------------------------------------------------------------------
const P = ID.PLANKS, C = ID.COBBLE, S = ITEM_ID.STICK;
const _ = null;

export const RECIPES = [
  { shapeless: [ID.LOG], result: [ID.PLANKS, 4] },
  { shape: [[P], [P]], result: [ITEM_ID.STICK, 4] },
  { shape: [[P, P], [P, P]], result: [ID.CRAFTING_TABLE, 1] },
  { shape: [[ID.SAND, ID.SAND], [ID.SAND, ID.SAND]], result: [ID.SANDSTONE, 1] },
  { shape: [[C, C, C], [C, _, C], [C, C, C]], result: [ID.FURNACE, 1] },
  { shapeless: [ITEM_ID.IRON_INGOT, ITEM_ID.FLINT], result: [ITEM_ID.FLINT_AND_STEEL, 1] },
  // cama: 3 lãs (qualquer cor) sobre 3 tábuas
  { shape: [[ID.WOOL_WHITE, ID.WOOL_WHITE, ID.WOOL_WHITE], [P, P, P]], result: [ID.BED, 1] },
  { shape: [[ID.WOOL_RED, ID.WOOL_RED, ID.WOOL_RED], [P, P, P]], result: [ID.BED, 1] },
  { shape: [[ID.WOOL_BLUE, ID.WOOL_BLUE, ID.WOOL_BLUE], [P, P, P]], result: [ID.BED, 1] },
];

// picareta, machado, pá e espada para cada material
for (const [suffix, mat, speed, swordDmg, color, [pick, axe, shovel, sword]] of TOOL_SETS) {
  reg(new Item({ id: pick, name: `Picareta de ${suffix}`, tool: 'pickaxe', speed, damage: 2, stack: 1, paint: paintPickaxe(color) }));
  reg(new Item({ id: axe, name: `Machado de ${suffix}`, tool: 'axe', speed, damage: 3, stack: 1, paint: paintAxe(color) }));
  reg(new Item({ id: shovel, name: `Pá de ${suffix}`, tool: 'shovel', speed, damage: 2, stack: 1, paint: paintShovel(color) }));
  reg(new Item({ id: sword, name: `Espada de ${suffix}`, damage: swordDmg, stack: 1, paint: paintSword(color) }));
  const M = mat;
  RECIPES.push(
    { shape: [[M, M, M], [_, S, _], [_, S, _]], result: [pick, 1] },
    { shape: [[M, M], [M, S], [_, S]], result: [axe, 1] },
    { shape: [[M], [S], [S]], result: [shovel, 1] },
    { shape: [[M], [M], [S]], result: [sword, 1] },
  );
}

// peças de armadura + receitas clássicas para cada material
for (const [suffix, mat, defs, color, ids] of ARMOR_SETS) {
  ids.forEach((id, i) => {
    reg(new Item({
      id, name: `${ARMOR_LABELS[i]} de ${suffix}`,
      armor: ARMOR_TYPES[i], defense: defs[i], stack: 1,
      paint: ARMOR_PAINTERS[i](color),
    }));
  });
  const M = mat;
  RECIPES.push(
    { shape: [[M, M, M], [M, _, M]], result: [ids[0], 1] },                 // capacete
    { shape: [[M, _, M], [M, M, M], [M, M, M]], result: [ids[1], 1] },      // peitoral
    { shape: [[M, M, M], [M, _, M], [M, _, M]], result: [ids[2], 1] },      // calças
    { shape: [[M, _, M], [M, _, M]], result: [ids[3], 1] },                 // botas
  );
}

// Redução de dano pela armadura: 4% por ponto de defesa, teto de 20 pontos
// (80%). Todo golpe causa no mínimo 1 de dano.
export function reduceDamage(dmg, defense) {
  return Math.max(1, Math.round(dmg * (1 - 0.04 * Math.min(20, defense))));
}

// Recorta a submatriz mínima que contém os itens da grade 3x3.
function normalize(ids) {
  let r0 = 3, r1 = -1, c0 = 3, c1 = -1;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      if (ids[r * 3 + c] != null) {
        r0 = Math.min(r0, r); r1 = Math.max(r1, r);
        c0 = Math.min(c0, c); c1 = Math.max(c1, c);
      }
    }
  }
  if (r1 < 0) return null;
  const m = [];
  for (let r = r0; r <= r1; r++) {
    const row = [];
    for (let c = c0; c <= c1; c++) row.push(ids[r * 3 + c]);
    m.push(row);
  }
  return m;
}

function shapeMatches(m, shape) {
  if (m.length !== shape.length) return false;
  const width = Math.max(...shape.map(r => r.length));
  for (let r = 0; r < m.length; r++) {
    if (m[r].length !== width) return false;
    for (let c = 0; c < width; c++) {
      if ((m[r][c] ?? null) !== (shape[r][c] ?? null)) return false;
    }
  }
  return true;
}

const mirrorShape = (shape) => shape.map(row => [...row].reverse());

export function matchRecipe(grid) {
  const ids = grid.map(s => (s ? s.id : null));
  const present = ids.filter(x => x != null).sort((a, b) => a - b);
  if (present.length === 0) return null;
  const m = normalize(ids);

  for (const recipe of RECIPES) {
    if (recipe.shapeless) {
      const need = [...recipe.shapeless].sort((a, b) => a - b);
      if (present.length === need.length && present.every((v, i) => v === need[i])) return recipe;
    } else {
      if (shapeMatches(m, recipe.shape) || shapeMatches(m, mirrorShape(recipe.shape))) return recipe;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Fundição (fornalha)
// ---------------------------------------------------------------------------
export const SMELT_TIME = 10; // segundos por item

export const SMELTING = {
  [ID.IRON_ORE]: [ITEM_ID.IRON_INGOT, 1],
  [ID.GOLD_ORE]: [ITEM_ID.GOLD_INGOT, 1],
  [ID.SAND]: [ID.GLASS, 1],
  [ID.COBBLE]: [ID.STONE, 1],
  [ID.LOG]: [ITEM_ID.COAL, 1], // carvão vegetal
  [ITEM_ID.PORKCHOP]: [ITEM_ID.COOKED_PORKCHOP, 1],
  [ITEM_ID.BEEF]: [ITEM_ID.COOKED_BEEF, 1],
};

// segundos de queima por unidade de combustível
export const FUEL_TIME = {
  [ITEM_ID.COAL]: 80,
  [ID.LOG]: 15,
  [ID.PLANKS]: 15,
  [ID.CRAFTING_TABLE]: 15,
  [ITEM_ID.STICK]: 5,
};

// Estado de uma fornalha: items = [entrada, combustível, saída]
export function newFurnace() {
  return { items: [null, null, null], progress: 0, burn: 0, burnTotal: 0 };
}

// Avança a fundição. Retorna true se algum item mudou (para redesenhar a UI).
export function tickFurnace(f, dt) {
  let changed = false;
  const input = f.items[0];
  const recipe = input ? SMELTING[input.id] : null;
  const out = f.items[2];
  const canSmelt = recipe && (!out || (out.id === recipe[0] && out.count + recipe[1] <= stackMax(recipe[0])));

  if (f.burn > 0) f.burn = Math.max(0, f.burn - dt);

  if (canSmelt) {
    // acende com combustível novo quando necessário
    if (f.burn <= 0) {
      const fuel = f.items[1];
      const ft = fuel ? FUEL_TIME[fuel.id] : null;
      if (ft) {
        f.burn = f.burnTotal = ft;
        if (--fuel.count <= 0) f.items[1] = null;
        changed = true;
      }
    }
    if (f.burn > 0) {
      f.progress += dt;
      if (f.progress >= SMELT_TIME) {
        f.progress -= SMELT_TIME;
        if (--f.items[0].count <= 0) f.items[0] = null;
        f.items[2] = out
          ? { id: out.id, count: out.count + recipe[1] }
          : { id: recipe[0], count: recipe[1] };
        changed = true;
      }
    }
    // sem fogo e sem combustível: progresso fica pausado
  } else {
    f.progress = 0;
  }
  return changed;
}

// ---------------------------------------------------------------------------
// Drops corretos dos minérios (configurados aqui para evitar import circular):
// carvão e diamante dropam o item; ferro e ouro dropam o bloco para fundir.
// ---------------------------------------------------------------------------
blockRegistry.get(ID.COAL_ORE).drops = [[ITEM_ID.COAL, 1]];
blockRegistry.get(ID.DIAMOND_ORE).drops = [[ITEM_ID.DIAMOND, 1]];

// cascalho: 10% de chance de dropar sílex em vez do bloco
blockRegistry.get(ID.GRAVEL).rollDrops = function () {
  return Math.random() < 0.1 ? [[ITEM_ID.FLINT, 1]] : [[ID.GRAVEL, 1]];
};
