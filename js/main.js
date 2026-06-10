// HTMLCraft — ponto de entrada: menu, loop do jogo e eventos.

import * as THREE from 'three';
import { World } from './world.js';
import { ChunkRenderer } from './renderer.js';
import { Player } from './player.js';
import { Interaction } from './interaction.js';
import { Inventory } from './inventory.js';
import { EntityManager } from './entities.js';
import { MobRenderer } from './mobRender.js';
import { Hand } from './hand.js';
import { ID, AIR, registry } from './blocks.js';
import {
  miningSpeed, attackDamage, isBlockId, itemRegistry, ITEM_ID,
  newFurnace, tickFurnace, reduceDamage,
} from './items.js';
import { SLOT_COUNT, listSaves, saveGame, loadGame, deleteSave } from './save.js';

const $ = (id) => document.getElementById(id);

const ui = {
  menu: $('menu'), slots: $('slots'),
  seedDialog: $('seed-dialog'), seedInput: $('seed-input'),
  hud: $('hud'), pause: $('pause'), debug: $('debug-info'),
  canvas: $('game'),
  breakBar: $('break-progress'),
  btnMode: $('btn-mode'),
  hearts: $('hearts'),
  armorBar: $('armor-bar'),
  flash: $('damage-flash'),
  death: $('death'),
};

const DAY_CYCLE = 600; // segundos por dia completo (5min dia + 5min noite)

// ---------------------------------------------------------------------------
// Estado global do jogo
// ---------------------------------------------------------------------------
const game = {
  running: false,
  paused: false,
  mode: 'creative',
  slot: -1,
  world: null,
  player: null,
  chunkRenderer: null,
  interaction: null,
  inventory: null,
  entities: null,
  mobRenderer: null,
  scene: null,
  camera: null,
  renderer: null,
  selBox: null,
  breakBox: null,
  sun: null,
  moon: null,
  hand: null,
  mouseLeft: false,
  lastTime: 0,
  autosaveTimer: 0,
  time: 60,           // hora do dia (0..DAY_CYCLE); 60 = manhã
  lastHealth: 20,
  lastDefense: -1,
  deathShown: false,
};

const locked = () => document.pointerLockElement === ui.canvas;
const canInteract = () =>
  game.running && !game.paused && !game.inventory.open && !game.deathShown && locked();

// Luz do dia em [0,1]: 1 = meio-dia, 0 = madrugada.
function daylight() {
  const a = (game.time / DAY_CYCLE) * Math.PI * 2;
  return Math.min(1, Math.max(0, (Math.sin(a) + 0.2) / 0.4));
}

function persist() {
  saveGame(game.slot, game.world, game.player, game.inventory, game.mode, {
    time: game.time,
    entities: game.entities.serialize(),
  });
}

// ---------------------------------------------------------------------------
// Menu principal
// ---------------------------------------------------------------------------
function renderMenu() {
  const saves = listSaves();
  ui.slots.innerHTML = '';
  saves.forEach((save, i) => {
    const card = document.createElement('div');
    card.className = 'slot-card';
    const info = document.createElement('div');
    info.className = 'info';

    if (save) {
      const date = new Date(save.savedAt).toLocaleString('pt-BR');
      const modeName = save.mode === 'survival' ? 'Sobrevivência' : 'Criativo';
      info.innerHTML = `<div class="name">Mundo ${i + 1} — ${modeName}</div>
        <div class="detail">Seed: ${escapeHtml(save.seed)} · ${save.edits} edições · ${date}</div>`;
      const btnPlay = document.createElement('button');
      btnPlay.textContent = 'Jogar';
      btnPlay.addEventListener('click', () => startGame(i, null, null));
      const btnDel = document.createElement('button');
      btnDel.textContent = 'Excluir';
      btnDel.className = 'danger';
      btnDel.addEventListener('click', () => {
        if (confirm(`Excluir o Mundo ${i + 1}? Essa ação não pode ser desfeita.`)) {
          deleteSave(i);
          renderMenu();
        }
      });
      card.append(info, btnPlay, btnDel);
    } else {
      info.innerHTML = `<div class="name">Slot ${i + 1}</div><div class="detail">Vazio</div>`;
      const btnNew = document.createElement('button');
      btnNew.textContent = 'Novo Mundo';
      btnNew.addEventListener('click', () => openSeedDialog(i));
      card.append(info, btnNew);
    }
    ui.slots.appendChild(card);
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

let pendingSlot = -1;
function openSeedDialog(slot) {
  pendingSlot = slot;
  ui.seedInput.value = '';
  ui.seedDialog.hidden = false;
  ui.seedInput.focus();
}

$('seed-cancel').addEventListener('click', () => { ui.seedDialog.hidden = true; });
$('seed-start').addEventListener('click', confirmSeed);
ui.seedInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') confirmSeed(); });

function confirmSeed() {
  let seed = ui.seedInput.value.trim();
  if (!seed) seed = String(Math.floor(Math.random() * 1e9));
  const mode = document.querySelector('input[name="gamemode"]:checked').value;
  ui.seedDialog.hidden = true;
  startGame(pendingSlot, seed, mode);
}

// ---------------------------------------------------------------------------
// Inicialização do jogo
// ---------------------------------------------------------------------------
function startGame(slot, newSeed, newMode) {
  const save = newSeed === null ? loadGame(slot) : null;
  const seed = newSeed !== null ? newSeed : (save?.seed ?? '0');

  game.slot = slot;
  game.mode = newSeed !== null ? newMode : (save?.mode ?? 'creative');
  game.world = new World(seed);
  game.time = save?.time ?? 60;

  if (save?.edits) {
    for (const [x, y, z, id] of save.edits) {
      game.world.edits.set(`${x},${y},${z}`, id);
    }
  }
  if (save?.furnaces) {
    for (const [key, items, progress, burn, burnTotal] of save.furnaces) {
      game.world.furnaces.set(key, {
        items: items.map(s => (s ? { id: s[0], count: s[1] } : null)),
        progress, burn, burnTotal,
      });
    }
  }

  // Three.js — o WebGLRenderer é criado uma única vez e reaproveitado
  if (!game.renderer) {
    game.renderer = new THREE.WebGLRenderer({ canvas: ui.canvas, antialias: false });
    game.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    game.renderer.setSize(window.innerWidth, window.innerHeight);
    game.renderer.autoClear = false; // mão é renderizada por cima do mundo
  }
  if (!game.hand) game.hand = new Hand(window.innerWidth / window.innerHeight);
  game.scene = new THREE.Scene();
  game.scene.background = new THREE.Color(0x87ceeb);
  game.scene.fog = new THREE.Fog(0x87ceeb, 40, 110);
  game.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 400);

  // contorno do bloco mirado + overlay de quebra + sol e lua (uma única vez)
  if (!game.selBox) {
    game.selBox = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
      new THREE.LineBasicMaterial({ color: 0x000000 })
    );
    game.breakBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.004, 1.004, 1.004),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false })
    );
    game.sun = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshBasicMaterial({ color: 0xfff7c0, fog: false, side: THREE.DoubleSide })
    );
    game.moon = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 12),
      new THREE.MeshBasicMaterial({ color: 0xd9e4ff, fog: false, side: THREE.DoubleSide })
    );
  }
  game.selBox.visible = false;
  game.breakBox.visible = false;
  game.scene.add(game.selBox, game.breakBox, game.sun, game.moon);

  game.chunkRenderer = new ChunkRenderer(game.scene, game.world);
  game.player = new Player(game.world);
  game.interaction = new Interaction(game.world, game.player, game.chunkRenderer);
  game.inventory = new Inventory();
  game.inventory.mode = game.mode;
  game.entities = new EntityManager(game.world);
  game.mobRenderer = new MobRenderer(game.scene);
  if (save?.entities) game.entities.load(save.entities);

  if (save?.player) {
    game.player.pos = { x: save.player.x, y: save.player.y, z: save.player.z };
    game.player.yaw = save.player.yaw;
    game.player.pitch = save.player.pitch;
    game.player.flying = game.mode === 'creative' ? (save.player.flying ?? true) : false;
    game.player.health = save.player.health ?? 20;
  } else {
    const s = game.world.spawnPoint();
    game.player.pos = { ...s };
    game.player.flying = game.mode === 'creative';
  }
  game.player.invulnerable = game.mode !== 'survival';
  game.lastHealth = game.player.health;

  if (save?.inventory) {
    save.inventory.slots.forEach((s, i) => {
      if (s && i < 36) game.inventory.slots[i] = { id: s[0], count: s[1] };
    });
    (save.inventory.armor ?? []).forEach((s, i) => {
      if (s && i < 4) game.inventory.armor[i] = { id: s[0], count: s[1] };
    });
    game.inventory.selected = save.inventory.selected ?? 0;
  } else {
    game.inventory.setDefaultKit();
  }
  game.lastDefense = -1; // força redesenho da barra de armadura
  game.inventory.refreshHotbar();

  game.chunkRenderer.updateAround(game.player.pos.x, game.player.pos.z, 2, 25);

  ui.menu.hidden = true;
  ui.hud.hidden = false;
  ui.pause.hidden = true;
  ui.death.hidden = true;
  game.deathShown = false;
  game.paused = false;
  game.mouseLeft = false;
  game.running = true;
  game.lastTime = performance.now();
  game.autosaveTimer = 0;

  renderHearts();
  persist();
  renderMenu();
  ui.canvas.requestPointerLock();
  requestAnimationFrame(loop);
}

function quitToMenu() {
  persist();
  game.running = false;
  game.paused = false;
  document.exitPointerLock();
  game.chunkRenderer.dispose();
  game.mobRenderer.dispose();
  game.inventory.close();
  ui.hud.hidden = true;
  ui.pause.hidden = true;
  ui.death.hidden = true;
  ui.breakBar.hidden = true;
  ui.menu.hidden = false;
  renderMenu();
}

// ---------------------------------------------------------------------------
// Fornalhas
// ---------------------------------------------------------------------------
function furnaceAt(x, y, z) {
  const key = `${x},${y},${z}`;
  let f = game.world.furnaces.get(key);
  if (!f) {
    f = newFurnace();
    game.world.furnaces.set(key, f);
  }
  return f;
}

// Devolve o conteúdo de uma fornalha quebrada ao jogador.
function onBlockBroken(res) {
  if (!res || res.id !== ID.FURNACE) return;
  const key = `${res.x},${res.y},${res.z}`;
  const f = game.world.furnaces.get(key);
  if (f) {
    if (game.mode === 'survival') {
      for (const s of f.items) if (s) game.inventory.addItem(s.id, s.count);
    }
    game.world.furnaces.delete(key);
  }
}

// ---------------------------------------------------------------------------
// Vida / HUD
// ---------------------------------------------------------------------------
function renderHearts() {
  if (game.mode !== 'survival') { ui.hearts.innerHTML = ''; return; }
  let html = '';
  for (let i = 0; i < 10; i++) {
    const hp = game.player.health - i * 2;
    const cls = hp >= 2 ? '' : hp === 1 ? ' half' : ' empty';
    html += `<span class="heart${cls}">♥</span>`;
  }
  ui.hearts.innerHTML = html;
}

function renderArmorBar() {
  const def = game.inventory.totalDefense();
  if (game.mode !== 'survival' || def <= 0) { ui.armorBar.innerHTML = ''; return; }
  let html = '';
  for (let i = 0; i < 10; i++) {
    const v = def - i * 2;
    const cls = v >= 2 ? '' : v === 1 ? ' half' : ' empty';
    html += `<span class="armor-pip${cls}">◆</span>`;
  }
  ui.armorBar.innerHTML = html;
}

// Mensagem transiente no HUD (reusa o elemento do nome do item).
let toastTimer;
function toast(msg) {
  const el = $('item-name');
  el.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.textContent = ''; }, 2500);
}

function flashDamage() {
  ui.flash.classList.add('hit');
  // força reflow para a transição reiniciar mesmo em hits seguidos
  void ui.flash.offsetWidth;
  ui.flash.classList.remove('hit');
}

function checkHealth() {
  const h = game.player.health;
  if (h < game.lastHealth) {
    flashDamage();
    renderHearts();
  } else if (h > game.lastHealth) {
    renderHearts();
  }
  game.lastHealth = h;

  if (game.mode === 'survival' && h <= 0 && !game.deathShown) {
    game.deathShown = true;
    game.mouseLeft = false;
    ui.death.hidden = false;
    document.exitPointerLock();
  }
}

$('btn-respawn').addEventListener('click', () => {
  const s = game.world.spawnPoint();
  game.player.pos = { ...s };
  game.player.vel = { x: 0, y: 0, z: 0 };
  game.player.kb = { x: 0, z: 0 };
  game.player.health = game.player.maxHealth;
  game.player.fallDist = 0;
  game.lastHealth = game.player.health;
  game.deathShown = false;
  ui.death.hidden = true;
  renderHearts();
  ui.canvas.requestPointerLock();
});

// ---------------------------------------------------------------------------
// Loop principal
// ---------------------------------------------------------------------------
const DAY_COLOR = new THREE.Color(0x87ceeb);
const NIGHT_COLOR = new THREE.Color(0x070b1a);
const skyColor = new THREE.Color();

function loop(now) {
  if (!game.running) return;
  requestAnimationFrame(loop);

  const dt = (now - game.lastTime) / 1000;
  game.lastTime = now;

  const active = !game.paused && !game.deathShown;

  if (active && !game.inventory.open) {
    game.player.update(dt);
    // ficar em cima de fogo machuca (cooldown de dano limita a 2/s)
    const p0 = game.player.pos;
    if (game.world.getBlock(Math.floor(p0.x), Math.floor(p0.y + 0.2), Math.floor(p0.z)) === ID.FIRE) {
      game.player.takeDamage(1);
    }
  }

  // tempo do dia
  if (active) game.time = (game.time + dt) % DAY_CYCLE;
  const dl = daylight();
  const brightness = 0.22 + 0.78 * dl;

  // céu, névoa e escurecimento dos blocos
  skyColor.copy(NIGHT_COLOR).lerp(DAY_COLOR, dl);
  game.scene.background.copy(skyColor);
  game.scene.fog.color.copy(skyColor);
  game.chunkRenderer.opaqueMat.color.setScalar(brightness);
  game.chunkRenderer.transMat.color.setScalar(brightness);

  // sol e lua girando ao redor do jogador
  const eye = game.player.eye;
  const a = (game.time / DAY_CYCLE) * Math.PI * 2;
  game.sun.position.set(eye.x + Math.cos(a) * 180, eye.y + Math.sin(a) * 180, eye.z);
  game.sun.lookAt(eye.x, eye.y, eye.z);
  game.moon.position.set(eye.x - Math.cos(a) * 180, eye.y - Math.sin(a) * 180, eye.z);
  game.moon.lookAt(eye.x, eye.y, eye.z);

  // mobs
  if (active) {
    const attacks = game.entities.update(dt, game.player, dl, game.mode);
    for (const mob of attacks) {
      // armadura equipada reduz o dano do golpe
      game.player.takeDamage(reduceDamage(mob.spec.damage, game.inventory.totalDefense()));
      const dx = game.player.pos.x - mob.pos.x;
      const dz = game.player.pos.z - mob.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      game.player.kb.x += (dx / d) * 7;
      game.player.kb.z += (dz / d) * 7;
    }
  }
  game.mobRenderer.sync(game.entities.mobs, brightness);

  // fornalhas fundindo (mesmo fechadas)
  if (active) {
    let changed = false;
    for (const f of game.world.furnaces.values()) {
      if (tickFurnace(f, dt)) changed = true;
    }
    if (game.inventory.open && game.inventory.furnace) {
      game.inventory.updateFurnaceBars();
      if (changed) game.inventory.renderAll();
    }
  }

  // quebra progressiva (sobrevivência, botão esquerdo segurado)
  if (game.mode === 'survival' && game.mouseLeft && canInteract()) {
    // não cava se houver um mob na frente do bloco
    const mobHit = game.entities.raycastMob(eye, game.player.lookDir(), 4);
    if (!mobHit) {
      const res = game.interaction.updateBreaking(
        dt, (block) => miningSpeed(game.inventory.selectedStack(), block)
      );
      if (res) {
        for (const [dropId, dropCount] of registry.get(res.id).rollDrops()) {
          game.inventory.addItem(dropId, dropCount);
        }
        onBlockBroken(res);
      }
    } else {
      game.interaction.stopBreaking();
    }
  } else {
    game.interaction.stopBreaking();
  }

  // visual: contorno do bloco mirado + progresso de quebra
  const hit = canInteract() ? game.interaction.target() : null;
  game.selBox.visible = !!hit;
  if (hit) game.selBox.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);

  const br = game.interaction.breaking;
  game.breakBox.visible = !!br;
  ui.breakBar.hidden = !br;
  if (br) {
    game.breakBox.position.set(br.x + 0.5, br.y + 0.5, br.z + 0.5);
    game.breakBox.material.opacity = 0.15 + 0.45 * Math.min(1, br.progress);
    ui.breakBar.firstElementChild.style.width = `${Math.min(100, br.progress * 100)}%`;
  }

  checkHealth();

  // barra de armadura (redesenha só quando a defesa muda)
  const defense = game.inventory.totalDefense();
  if (defense !== game.lastDefense) {
    game.lastDefense = defense;
    renderArmorBar();
  }

  game.chunkRenderer.updateAround(game.player.pos.x, game.player.pos.z, 4);

  game.camera.position.set(eye.x, eye.y, eye.z);
  game.camera.rotation.order = 'YXZ';
  game.camera.rotation.y = game.player.yaw;
  game.camera.rotation.x = game.player.pitch;

  game.autosaveTimer += dt;
  if (game.autosaveTimer > 10) {
    game.autosaveTimer = 0;
    persist();
  }

  const p = game.player.pos;
  const modeName = game.mode === 'survival' ? 'Sobrevivência' : 'Criativo';
  const hourOfDay = Math.floor(((game.time / DAY_CYCLE) * 24 + 6) % 24);
  ui.debug.textContent =
    `XYZ: ${p.x.toFixed(1)} / ${p.y.toFixed(1)} / ${p.z.toFixed(1)}` +
    `  ·  ${modeName}${game.player.flying ? ' · Voando' : ''}` +
    `  ·  ${String(hourOfDay).padStart(2, '0')}h  ·  Seed: ${game.world.seedString}`;

  // mundo + mão por cima (cena separada para não atravessar blocos)
  game.renderer.clear();
  game.renderer.render(game.scene, game.camera);

  const heldStack = game.inventory.selectedStack();
  game.hand.setItem(heldStack ? heldStack.id : null);
  // soco contínuo enquanto cava
  if (game.interaction.breaking && !game.hand.swinging) game.hand.swing();
  const walkSpeed = active && !game.inventory.open
    ? Math.hypot(game.player.vel.x, game.player.vel.z) : 0;
  game.hand.update(dt, brightness, walkSpeed);
  game.hand.render(game.renderer);
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------
window.addEventListener('resize', () => {
  if (!game.renderer) return;
  game.renderer.setSize(window.innerWidth, window.innerHeight);
  game.camera.aspect = window.innerWidth / window.innerHeight;
  game.camera.updateProjectionMatrix();
  game.hand?.resize(window.innerWidth / window.innerHeight);
});

document.addEventListener('mousemove', (e) => {
  if (!canInteract()) return;
  game.player.onMouseMove(e.movementX, e.movementY);
});

document.addEventListener('mousedown', (e) => {
  if (!game.running || game.paused || game.inventory.open || game.deathShown) return;
  if (!locked()) {
    ui.canvas.requestPointerLock();
    return;
  }

  if (e.button === 0) {
    game.mouseLeft = true;
    game.hand.swing();

    // ataque a mob tem prioridade sobre quebrar bloco
    const eye = game.player.eye;
    const dir = game.player.lookDir();
    const mobHit = game.entities.raycastMob(eye, dir, 4);
    if (mobHit) {
      const stack = game.inventory.selectedStack();
      const dmg = game.mode === 'creative' ? 1000 : attackDamage(stack);
      mobHit.mob.takeDamage(dmg, dir.x * 5, dir.z * 5);
      if (mobHit.mob.dead && mobHit.mob.health <= 0) {
        for (const [id, count] of mobHit.mob.rollDrops()) {
          game.inventory.addItem(id, count);
        }
      }
      return;
    }
    if (game.mode === 'creative') {
      const res = game.interaction.breakInstant();
      onBlockBroken(res);
    }
  }

  if (e.button === 2) {
    const hit = game.interaction.target();
    const blockAtHit = hit ? game.world.getBlock(hit.x, hit.y, hit.z) : 0;

    // cama: dormir pula a noite (qualquer modo)
    if (hit && blockAtHit === ID.BED) {
      if (daylight() < 0.35) {
        game.time = 60; // amanhecer — hostis somem sozinhos com a luz
        toast('Você dormiu até o amanhecer');
      } else {
        toast('Você só pode dormir à noite');
      }
      return;
    }

    // blocos interativos (sobrevivência)
    if (game.mode === 'survival' && hit) {
      if (blockAtHit === ID.CRAFTING_TABLE) {
        game.inventory.openTable();
        document.exitPointerLock();
        return;
      }
      if (blockAtHit === ID.FURNACE) {
        game.inventory.openFurnace(furnaceAt(hit.x, hit.y, hit.z));
        document.exitPointerLock();
        return;
      }
    }

    const stack = game.inventory.selectedStack();
    if (!stack) return;

    // pederneira e ferro: acende fogo na face mirada
    if (stack.id === ITEM_ID.FLINT_AND_STEEL) {
      if (hit) {
        const fx = hit.x + hit.face.x, fy = hit.y + hit.face.y, fz = hit.z + hit.face.z;
        if (game.world.getBlock(fx, fy, fz) === AIR) {
          game.world.setBlock(fx, fy, fz, ID.FIRE);
          game.chunkRenderer.rebuildAt(fx, fz);
          game.hand.swing();
        }
      }
      return;
    }

    // ovo de spawn
    const item = itemRegistry.get(stack.id);
    if (item?.egg) {
      if (hit) {
        game.entities.spawn(item.egg,
          hit.x + hit.face.x + 0.5, hit.y + hit.face.y, hit.z + hit.face.z + 0.5);
        if (game.mode === 'survival') game.inventory.consumeSelected();
        game.hand.swing();
      }
      return;
    }

    // comer (sobrevivência, só se a vida não estiver cheia)
    if (item?.food && game.mode === 'survival') {
      if (game.player.health < game.player.maxHealth) {
        game.player.health = Math.min(game.player.maxHealth, game.player.health + item.food);
        game.inventory.consumeSelected();
        game.hand.swing();
      }
      return;
    }

    // colocar bloco
    if (isBlockId(stack.id)) {
      if (game.interaction.placeBlock(stack.id) && game.mode === 'survival') {
        game.inventory.consumeSelected();
      }
      game.hand.swing();
    }
  }
});

document.addEventListener('mouseup', (e) => {
  if (e.button === 0) {
    game.mouseLeft = false;
    if (game.interaction) game.interaction.stopBreaking();
  }
});

document.addEventListener('contextmenu', (e) => {
  if (game.running) e.preventDefault();
});

document.addEventListener('wheel', (e) => {
  if (!game.running || game.paused || game.inventory.open || game.deathShown) return;
  game.inventory.scroll(e.deltaY);
});

document.addEventListener('keydown', (e) => {
  if (!game.running || game.deathShown) return;

  if (e.code === 'KeyE' && !game.paused) {
    const open = game.inventory.toggle();
    if (open) document.exitPointerLock();
    else ui.canvas.requestPointerLock();
    return;
  }

  if (game.inventory.open) {
    if (e.code === 'Escape') {
      game.inventory.close();
      ui.canvas.requestPointerLock();
    }
    return;
  }
  if (game.paused) return;

  if (e.code.startsWith('Digit')) {
    const n = parseInt(e.code.slice(5), 10);
    if (n >= 1 && n <= 9) game.inventory.select(n - 1);
  }
  if (e.code === 'KeyF' && game.mode === 'creative') game.player.toggleFly();
  if (e.code === 'Space') e.preventDefault();
  game.player.keys.add(e.code);
});

document.addEventListener('keyup', (e) => {
  if (game.player) game.player.keys.delete(e.code);
});

// Pointer lock perdido (Esc) → pausa, exceto com inventário aberto ou morto.
document.addEventListener('pointerlockchange', () => {
  if (!game.running) return;
  if (!locked() && !game.inventory.open && !game.deathShown) {
    game.paused = true;
    game.mouseLeft = false;
    ui.pause.hidden = false;
    refreshModeButton();
    game.player.keys.clear();
    persist();
  } else if (locked()) {
    game.paused = false;
    ui.pause.hidden = true;
  }
});

function refreshModeButton() {
  ui.btnMode.textContent = game.mode === 'survival'
    ? 'Mudar para Criativo'
    : 'Mudar para Sobrevivência';
}

ui.btnMode.addEventListener('click', () => {
  game.mode = game.mode === 'survival' ? 'creative' : 'survival';
  game.inventory.mode = game.mode;
  game.player.invulnerable = game.mode !== 'survival';
  if (game.mode === 'survival') game.player.flying = false;
  game.inventory.refreshHotbar();
  renderHearts();
  game.lastDefense = -1; // barra de armadura some no criativo
  refreshModeButton();
  persist();
});

$('btn-resume').addEventListener('click', () => {
  ui.pause.hidden = true;
  game.paused = false;
  ui.canvas.requestPointerLock();
});

$('btn-save-quit').addEventListener('click', quitToMenu);

window.addEventListener('beforeunload', () => {
  if (game.running) persist();
});

// ---------------------------------------------------------------------------
renderMenu();
