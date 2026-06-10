// HTMLCraft — ponto de entrada: menu, loop do jogo e eventos.

import * as THREE from 'three';
import { World } from './world.js';
import { ChunkRenderer } from './renderer.js';
import { Player } from './player.js';
import { Interaction } from './interaction.js';
import { Inventory } from './inventory.js';
import { SLOT_COUNT, listSaves, saveGame, loadGame, deleteSave } from './save.js';

const $ = (id) => document.getElementById(id);

const ui = {
  menu: $('menu'), slots: $('slots'),
  seedDialog: $('seed-dialog'), seedInput: $('seed-input'),
  hud: $('hud'), pause: $('pause'), debug: $('debug-info'),
  canvas: $('game'),
};

// ---------------------------------------------------------------------------
// Estado global do jogo
// ---------------------------------------------------------------------------
const game = {
  running: false,
  slot: -1,
  world: null,
  player: null,
  chunkRenderer: null,
  interaction: null,
  inventory: null,
  scene: null,
  camera: null,
  renderer: null,
  lastTime: 0,
  autosaveTimer: 0,
  paused: false,
};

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
      info.innerHTML = `<div class="name">Mundo ${i + 1}</div>
        <div class="detail">Seed: ${escapeHtml(save.seed)} · ${save.edits} edições · ${date}</div>`;
      const btnPlay = document.createElement('button');
      btnPlay.textContent = 'Jogar';
      btnPlay.addEventListener('click', () => startGame(i, null));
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
  ui.seedDialog.hidden = true;
  startGame(pendingSlot, seed);
}

// ---------------------------------------------------------------------------
// Inicialização do jogo
// ---------------------------------------------------------------------------
function startGame(slot, newSeed) {
  const save = newSeed === null ? loadGame(slot) : null;
  const seed = newSeed !== null ? newSeed : (save ? save.seed : '0');

  game.slot = slot;
  game.world = new World(seed);

  // reaplicar edições salvas antes de gerar qualquer chunk
  if (save?.edits) {
    for (const [x, y, z, id] of save.edits) {
      game.world.edits.set(`${x},${y},${z}`, id);
    }
  }

  // Three.js — o WebGLRenderer é criado uma única vez e reaproveitado
  // entre partidas (recriar no mesmo canvas após dispose quebra o contexto)
  if (!game.renderer) {
    game.renderer = new THREE.WebGLRenderer({ canvas: ui.canvas, antialias: false });
    game.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    game.renderer.setSize(window.innerWidth, window.innerHeight);
  }
  game.scene = new THREE.Scene();
  game.scene.background = new THREE.Color(0x87ceeb);
  game.scene.fog = new THREE.Fog(0x87ceeb, 40, 110);
  game.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 400);

  game.chunkRenderer = new ChunkRenderer(game.scene, game.world);
  game.player = new Player(game.world);
  game.interaction = new Interaction(game.world, game.player, game.chunkRenderer);
  game.inventory = new Inventory();

  if (save?.player) {
    game.player.pos = { x: save.player.x, y: save.player.y, z: save.player.z };
    game.player.yaw = save.player.yaw;
    game.player.pitch = save.player.pitch;
    game.player.flying = save.player.flying ?? true;
  } else {
    const s = game.world.spawnPoint();
    game.player.pos = { ...s };
  }
  if (save?.hotbar) {
    game.inventory.hotbar = save.hotbar;
    game.inventory.selected = save.selected ?? 0;
    game.inventory.refreshHotbar();
  }

  // gerar os chunks ao redor do spawn antes do primeiro frame
  game.chunkRenderer.updateAround(game.player.pos.x, game.player.pos.z, 2, 25);

  ui.menu.hidden = true;
  ui.hud.hidden = false;
  ui.pause.hidden = true;
  game.paused = false;
  game.running = true;
  game.lastTime = performance.now();
  game.autosaveTimer = 0;

  saveGame(slot, game.world, game.player, game.inventory); // garante o slot
  renderMenu();
  ui.canvas.requestPointerLock();
  requestAnimationFrame(loop);
}

function quitToMenu() {
  saveGame(game.slot, game.world, game.player, game.inventory);
  game.running = false;
  game.paused = false;
  document.exitPointerLock();
  game.chunkRenderer.dispose();
  game.inventory.close();
  ui.hud.hidden = true;
  ui.pause.hidden = true;
  ui.menu.hidden = false;
  renderMenu();
}

// ---------------------------------------------------------------------------
// Loop principal
// ---------------------------------------------------------------------------
function loop(now) {
  if (!game.running) return;
  requestAnimationFrame(loop);

  const dt = (now - game.lastTime) / 1000;
  game.lastTime = now;

  if (!game.paused && !game.inventory.open) {
    game.player.update(dt);
  }

  game.chunkRenderer.updateAround(game.player.pos.x, game.player.pos.z, 4);

  // câmera segue o olho do jogador
  const eye = game.player.eye;
  game.camera.position.set(eye.x, eye.y, eye.z);
  game.camera.rotation.order = 'YXZ';
  game.camera.rotation.y = game.player.yaw;
  game.camera.rotation.x = game.player.pitch;

  // autosave a cada 10 segundos
  game.autosaveTimer += dt;
  if (game.autosaveTimer > 10) {
    game.autosaveTimer = 0;
    saveGame(game.slot, game.world, game.player, game.inventory);
  }

  const p = game.player.pos;
  ui.debug.textContent =
    `XYZ: ${p.x.toFixed(1)} / ${p.y.toFixed(1)} / ${p.z.toFixed(1)}` +
    `  ·  ${game.player.flying ? 'Voando (F)' : 'Andando (F)'}` +
    `  ·  Seed: ${game.world.seedString}`;

  game.renderer.render(game.scene, game.camera);
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------
window.addEventListener('resize', () => {
  if (!game.renderer) return;
  game.renderer.setSize(window.innerWidth, window.innerHeight);
  game.camera.aspect = window.innerWidth / window.innerHeight;
  game.camera.updateProjectionMatrix();
});

document.addEventListener('mousemove', (e) => {
  if (!game.running || game.paused || game.inventory.open) return;
  if (document.pointerLockElement !== ui.canvas) return;
  game.player.onMouseMove(e.movementX, e.movementY);
});

document.addEventListener('mousedown', (e) => {
  if (!game.running || game.paused || game.inventory.open) return;
  if (document.pointerLockElement !== ui.canvas) {
    ui.canvas.requestPointerLock();
    return;
  }
  if (e.button === 0) game.interaction.breakBlock();
  if (e.button === 2) game.interaction.placeBlock(game.inventory.selectedBlockId());
});

document.addEventListener('contextmenu', (e) => {
  if (game.running) e.preventDefault();
});

document.addEventListener('wheel', (e) => {
  if (!game.running || game.paused || game.inventory.open) return;
  game.inventory.scroll(e.deltaY);
});

document.addEventListener('keydown', (e) => {
  if (!game.running) return;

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
  if (e.code === 'KeyF') game.player.toggleFly();
  if (e.code === 'Space') e.preventDefault();
  game.player.keys.add(e.code);
});

document.addEventListener('keyup', (e) => {
  if (game.player) game.player.keys.delete(e.code);
});

// Pointer lock perdido (Esc) → menu de pausa, exceto quando o inventário abriu.
document.addEventListener('pointerlockchange', () => {
  if (!game.running) return;
  if (document.pointerLockElement !== ui.canvas && !game.inventory.open) {
    game.paused = true;
    ui.pause.hidden = false;
    game.player.keys.clear();
    saveGame(game.slot, game.world, game.player, game.inventory);
  } else if (document.pointerLockElement === ui.canvas) {
    game.paused = false;
    ui.pause.hidden = true;
  }
});

$('btn-resume').addEventListener('click', () => {
  ui.pause.hidden = true;
  game.paused = false;
  ui.canvas.requestPointerLock();
});

$('btn-save-quit').addEventListener('click', quitToMenu);

window.addEventListener('beforeunload', () => {
  if (game.running) saveGame(game.slot, game.world, game.player, game.inventory);
});

// ---------------------------------------------------------------------------
renderMenu();
