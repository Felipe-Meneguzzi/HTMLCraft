// Hotbar de 9 slots + inventário criativo (clicar para colocar na hotbar).

import { registry, buildAtlas, TILE, FACE, ID } from './blocks.js';

export class Inventory {
  constructor() {
    // hotbar inicial com blocos úteis
    this.hotbar = [ID.GRASS, ID.DIRT, ID.STONE, ID.COBBLE, ID.LOG, ID.LEAVES, ID.PLANKS, ID.GLASS, ID.BRICK];
    this.selected = 0;
    this.open = false;

    this.atlas = buildAtlas().canvas;
    this.hotbarEl = document.getElementById('hotbar');
    this.invGridEl = document.getElementById('inv-grid');
    this.invHotbarEl = document.getElementById('inv-hotbar');
    this.invOverlay = document.getElementById('inventory');
    this.itemNameEl = document.getElementById('item-name');
    this.nameTimeout = null;

    this.buildHotbarUI();
    this.buildInventoryUI();
  }

  selectedBlockId() { return this.hotbar[this.selected]; }

  select(i) {
    this.selected = ((i % 9) + 9) % 9;
    this.refreshHotbar();
    this.showItemName();
  }

  scroll(delta) {
    this.select(this.selected + (delta > 0 ? 1 : -1));
  }

  setHotbarSlot(slot, blockId) {
    this.hotbar[slot] = blockId;
    this.refreshHotbar();
  }

  showItemName() {
    const block = registry.get(this.selectedBlockId());
    this.itemNameEl.textContent = block ? block.name : '';
    clearTimeout(this.nameTimeout);
    this.nameTimeout = setTimeout(() => { this.itemNameEl.textContent = ''; }, 1800);
  }

  // Ícone: desenha a face lateral do bloco a partir do atlas.
  makeIcon(blockId) {
    const c = document.createElement('canvas');
    c.width = TILE; c.height = TILE;
    c.getContext('2d').drawImage(
      this.atlas, FACE.SIDE * TILE, blockId * TILE, TILE, TILE, 0, 0, TILE, TILE
    );
    return c;
  }

  buildHotbarUI() {
    this.hotbarEl.innerHTML = '';
    for (let i = 0; i < 9; i++) {
      const slot = document.createElement('div');
      slot.className = 'hotbar-slot';
      const key = document.createElement('span');
      key.className = 'key';
      key.textContent = i + 1;
      slot.appendChild(key);
      this.hotbarEl.appendChild(slot);
    }
    this.refreshHotbar();
  }

  refreshHotbar() {
    const slots = this.hotbarEl.children;
    for (let i = 0; i < 9; i++) {
      const slot = slots[i];
      slot.classList.toggle('selected', i === this.selected);
      const old = slot.querySelector('canvas');
      if (old) old.remove();
      if (this.hotbar[i]) slot.appendChild(this.makeIcon(this.hotbar[i]));
    }
    if (this.open) this.refreshInvHotbar();
  }

  // --- Inventário criativo ---

  buildInventoryUI() {
    this.invGridEl.innerHTML = '';
    for (const block of registry.creativeList()) {
      const slot = document.createElement('div');
      slot.className = 'inv-slot';
      slot.title = block.name;
      slot.appendChild(this.makeIcon(block.id));
      slot.addEventListener('click', () => {
        this.setHotbarSlot(this.selected, block.id);
        this.showItemName();
      });
      this.invGridEl.appendChild(slot);
    }

    this.invHotbarEl.innerHTML = '';
    for (let i = 0; i < 9; i++) {
      const slot = document.createElement('div');
      slot.className = 'inv-slot';
      slot.addEventListener('click', () => {
        this.selected = i;
        this.refreshHotbar();
      });
      this.invHotbarEl.appendChild(slot);
    }
  }

  refreshInvHotbar() {
    const slots = this.invHotbarEl.children;
    for (let i = 0; i < 9; i++) {
      const slot = slots[i];
      slot.classList.toggle('selected', i === this.selected);
      const old = slot.querySelector('canvas');
      if (old) old.remove();
      if (this.hotbar[i]) slot.appendChild(this.makeIcon(this.hotbar[i]));
    }
  }

  toggle() {
    this.open = !this.open;
    this.invOverlay.hidden = !this.open;
    if (this.open) this.refreshInvHotbar();
    return this.open;
  }

  close() {
    this.open = false;
    this.invOverlay.hidden = true;
  }
}
