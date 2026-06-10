// Inventário: hotbar (slots 0-8) + inventário principal (slots 9-35),
// stacks com quantidade, cursor de arrastar, grade de craft 2x2/3x3
// e paleta criativa (itens infinitos).

import { registry, buildAtlas, TILE, FACE, ID } from './blocks.js';
import {
  itemRegistry, getItemName, STACK_MAX, stackMax, addToSlots, matchRecipe, isBlockId,
  creativeItems, SMELT_TIME, ARMOR_TYPES, ARMOR_LABELS, ARMOR_PAINTERS,
} from './items.js';

export class Inventory {
  constructor() {
    this.slots = new Array(36).fill(null); // 0-8 hotbar, 9-35 principal
    this.armor = new Array(4).fill(null);  // cabeça, peito, pernas, pés
    this.selected = 0;
    this.cursor = null;                    // stack "segurado" pelo mouse
    this.craft = new Array(9).fill(null);  // grade 3x3 (2x2 usa células 0,1,3,4)
    this.craftSize = 2;
    this.mode = 'creative';
    this.open = false;
    this.furnace = null;                   // estado da fornalha aberta

    this.atlas = buildAtlas().canvas;
    this.iconCache = new Map();

    this.el = {
      hotbar: document.getElementById('hotbar'),
      overlay: document.getElementById('inventory'),
      title: document.getElementById('inv-title'),
      craftArea: document.getElementById('craft-area'),
      craftGrid: document.getElementById('craft-grid'),
      craftResult: document.getElementById('craft-result'),
      palette: document.getElementById('inv-palette'),
      main: document.getElementById('inv-main'),
      invHotbar: document.getElementById('inv-hotbar'),
      hint: document.getElementById('inv-hint'),
      cursor: document.getElementById('cursor-stack'),
      itemName: document.getElementById('item-name'),
      furnaceArea: document.getElementById('furnace-area'),
      furnaceIn: document.getElementById('furnace-in'),
      furnaceFuel: document.getElementById('furnace-fuel'),
      furnaceOut: document.getElementById('furnace-out'),
      burnFill: document.getElementById('burn-fill'),
      smeltFill: document.getElementById('smelt-fill'),
      armorSlots: document.getElementById('armor-slots'),
      tooltip: document.getElementById('inv-tooltip'),
    };
    this.nameTimeout = null;

    this.buildHotbarUI();
    this.buildPalette();
    this.buildSlotGrid(this.el.main, 9, 27);     // slots 9-35
    this.buildSlotGrid(this.el.invHotbar, 0, 9); // slots 0-8
    this.buildArmorSlots();
    this.bindTooltip();
    this.el.craftResult.addEventListener('mousedown', () => this.takeCraftResult());
    this.el.furnaceIn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (this.furnace) this.clickArray(this.furnace.items, 0, e.button);
    });
    this.el.furnaceFuel.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (this.furnace) this.clickArray(this.furnace.items, 1, e.button);
    });
    this.el.furnaceOut.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.takeFurnaceOutput();
    });

    document.addEventListener('mousemove', (e) => {
      if (this.open) {
        this.el.cursor.style.left = e.clientX + 'px';
        this.el.cursor.style.top = e.clientY + 'px';
      }
    });
    // posiciona também no clique, para o stack já nascer sob o mouse
    document.addEventListener('mousedown', (e) => {
      if (this.open) {
        this.el.cursor.style.left = e.clientX + 'px';
        this.el.cursor.style.top = e.clientY + 'px';
      }
    }, true);
  }

  // Kit inicial: criativo ganha blocos básicos; sobrevivência começa vazio.
  setDefaultKit() {
    if (this.mode !== 'creative') return;
    const kit = [ID.GRASS, ID.DIRT, ID.STONE, ID.COBBLE, ID.LOG, ID.PLANKS, ID.GLASS, ID.BRICK, ID.CRAFTING_TABLE];
    kit.forEach((id, i) => { this.slots[i] = { id, count: 64 }; });
  }

  selectedStack() { return this.slots[this.selected]; }

  select(i) {
    this.selected = ((i % 9) + 9) % 9;
    this.refreshHotbar();
    this.showItemName();
  }

  scroll(delta) { this.select(this.selected + (delta > 0 ? 1 : -1)); }

  consumeSelected() {
    const s = this.slots[this.selected];
    if (!s) return;
    if (--s.count <= 0) this.slots[this.selected] = null;
    this.refreshHotbar();
  }

  addItem(id, count = 1) {
    const leftover = addToSlots(this.slots, id, count);
    this.refreshHotbar();
    if (this.open) this.renderAll();
    return leftover;
  }

  showItemName() {
    const s = this.selectedStack();
    this.el.itemName.textContent = s ? getItemName(s.id) : '';
    clearTimeout(this.nameTimeout);
    this.nameTimeout = setTimeout(() => { this.el.itemName.textContent = ''; }, 1800);
  }

  // --- ícones ---

  iconSource(id) {
    let src = this.iconCache.get(id);
    if (!src) {
      src = document.createElement('canvas');
      src.width = TILE; src.height = TILE;
      const ctx = src.getContext('2d');
      if (isBlockId(id)) {
        ctx.drawImage(this.atlas, FACE.SIDE * TILE, id * TILE, TILE, TILE, 0, 0, TILE, TILE);
      } else {
        itemRegistry.get(id)?.paint(ctx);
      }
      this.iconCache.set(id, src);
    }
    return src;
  }

  makeIcon(id) {
    const c = document.createElement('canvas');
    c.width = TILE; c.height = TILE;
    c.getContext('2d').drawImage(this.iconSource(id), 0, 0);
    return c;
  }

  // Nome para o tooltip — comidas mostram quanto curam.
  displayName(id) {
    const item = itemRegistry.get(id);
    let name = getItemName(id);
    if (item?.food) name += ` (+${(item.food / 2).toLocaleString('pt-BR')} ♥)`;
    return name;
  }

  // Renderiza um stack dentro de um elemento de slot.
  // dataset.name alimenta o tooltip ao passar o mouse.
  renderStack(el, stack, showCount = true) {
    el.querySelectorAll('canvas, .count').forEach(n => n.remove());
    if (!stack) { delete el.dataset.name; return; }
    el.dataset.name = this.displayName(stack.id);
    el.appendChild(this.makeIcon(stack.id));
    if (showCount && stack.count > 1) {
      const span = document.createElement('span');
      span.className = 'count';
      span.textContent = stack.count;
      el.appendChild(span);
    }
  }

  // --- tooltip ---

  bindTooltip() {
    this.el.overlay.addEventListener('mousemove', (e) => {
      const slot = e.target.closest('.inv-slot');
      const name = slot?.dataset.name;
      if (name) {
        this.el.tooltip.textContent = name;
        this.el.tooltip.hidden = false;
        this.el.tooltip.style.left = `${e.clientX + 14}px`;
        this.el.tooltip.style.top = `${e.clientY - 26}px`;
      } else {
        this.el.tooltip.hidden = true;
      }
    });
    this.el.overlay.addEventListener('mouseleave', () => { this.el.tooltip.hidden = true; });
  }

  // --- armadura ---

  buildArmorSlots() {
    this.el.armorSlots.innerHTML = '';
    // placeholders translúcidos (silhueta da peça) para slots vazios
    this.armorPlaceholders = ARMOR_PAINTERS.map((painter) => {
      const c = document.createElement('canvas');
      c.width = TILE; c.height = TILE;
      painter('rgba(255,255,255,0.22)')(c.getContext('2d'));
      return c;
    });
    for (let i = 0; i < 4; i++) {
      const slot = document.createElement('div');
      slot.className = 'inv-slot';
      slot.addEventListener('mousedown', (e) => {
        e.preventDefault();
        this.clickArray(this.armor, i, e.button,
          (id) => itemRegistry.get(id)?.armor === ARMOR_TYPES[i]);
      });
      this.el.armorSlots.appendChild(slot);
    }
  }

  renderArmorSlots() {
    const slots = this.el.armorSlots.children;
    for (let i = 0; i < 4; i++) {
      this.renderStack(slots[i], this.armor[i], true);
      if (!this.armor[i]) {
        slots[i].dataset.name = ARMOR_LABELS[i];
        slots[i].appendChild(this.armorPlaceholders[i]);
      }
    }
  }

  // Pontos de defesa somados das peças equipadas.
  totalDefense() {
    return this.armor.reduce(
      (sum, s) => sum + (s ? (itemRegistry.get(s.id)?.defense ?? 0) : 0), 0);
  }

  // --- HUD hotbar ---

  buildHotbarUI() {
    this.el.hotbar.innerHTML = '';
    for (let i = 0; i < 9; i++) {
      const slot = document.createElement('div');
      slot.className = 'hotbar-slot';
      const key = document.createElement('span');
      key.className = 'key';
      key.textContent = i + 1;
      slot.appendChild(key);
      this.el.hotbar.appendChild(slot);
    }
    this.refreshHotbar();
  }

  refreshHotbar() {
    const slots = this.el.hotbar.children;
    const showCount = this.mode === 'survival';
    for (let i = 0; i < 9; i++) {
      slots[i].classList.toggle('selected', i === this.selected);
      this.renderStack(slots[i], this.slots[i], showCount);
    }
    if (this.open) this.renderAll();
  }

  // --- construção das grades ---

  buildSlotGrid(container, offset, count) {
    container.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const idx = offset + i;
      const slot = document.createElement('div');
      slot.className = 'inv-slot';
      slot.addEventListener('mousedown', (e) => {
        e.preventDefault();
        this.clickArray(this.slots, idx, e.button);
      });
      container.appendChild(slot);
    }
  }

  buildPalette() {
    this.el.palette.innerHTML = '';
    const entries = [...registry.creativeList(), ...creativeItems()];
    for (const entry of entries) {
      const slot = document.createElement('div');
      slot.className = 'inv-slot';
      slot.dataset.name = this.displayName(entry.id); // tooltip
      slot.appendChild(this.makeIcon(entry.id));
      slot.addEventListener('mousedown', (e) => {
        e.preventDefault();
        // pega um stack cheio (limite do item); com algo na mão, descarta
        this.cursor = this.cursor
          ? null
          : { id: entry.id, count: e.button === 2 ? 1 : stackMax(entry.id) };
        this.renderAll();
      });
      this.el.palette.appendChild(slot);
    }
  }

  buildCraftGrid() {
    const size = this.craftSize;
    this.el.craftGrid.style.gridTemplateColumns = `repeat(${size}, 52px)`;
    this.el.craftGrid.innerHTML = '';
    this.craftCells = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = r * 3 + c; // índice na grade 3x3
        this.craftCells.push(cell);
        const slot = document.createElement('div');
        slot.className = 'inv-slot';
        slot.addEventListener('mousedown', (e) => {
          e.preventDefault();
          this.clickArray(this.craft, cell, e.button);
        });
        this.el.craftGrid.appendChild(slot);
      }
    }
  }

  // --- mecânica de cliques (esquerdo: pega/solta tudo; direito: metade/um) ---
  // accepts(id) opcional restringe o que pode ser colocado (slots de armadura).

  clickArray(arr, idx, button, accepts = null) {
    const s = arr[idx], c = this.cursor;
    if (c && accepts && !accepts(c.id)) return; // item não cabe neste slot
    if (button === 0) {
      if (!c) {
        if (s) { this.cursor = s; arr[idx] = null; }
      } else if (!s) {
        arr[idx] = c; this.cursor = null;
      } else if (s.id === c.id) {
        const mv = Math.min(stackMax(s.id) - s.count, c.count);
        if (mv <= 0) { arr[idx] = c; this.cursor = s; } // cheio: troca
        else {
          s.count += mv; c.count -= mv;
          if (c.count <= 0) this.cursor = null;
        }
      } else {
        arr[idx] = c; this.cursor = s;
      }
    } else if (button === 2) {
      if (!c && s) {
        const half = Math.ceil(s.count / 2);
        this.cursor = { id: s.id, count: half };
        s.count -= half;
        if (s.count <= 0) arr[idx] = null;
      } else if (c && !s) {
        arr[idx] = { id: c.id, count: 1 };
        if (--c.count <= 0) this.cursor = null;
      } else if (c && s && s.id === c.id && s.count < stackMax(s.id)) {
        s.count++;
        if (--c.count <= 0) this.cursor = null;
      }
    }
    this.renderAll();
  }

  takeFurnaceOutput() {
    if (!this.furnace) return;
    const s = this.furnace.items[2];
    if (!s) return;
    if (!this.cursor) {
      this.cursor = { ...s };
      this.furnace.items[2] = null;
    } else if (this.cursor.id === s.id) {
      const mv = Math.min(stackMax(s.id) - this.cursor.count, s.count);
      this.cursor.count += mv;
      s.count -= mv;
      if (s.count <= 0) this.furnace.items[2] = null;
    }
    this.renderAll();
  }

  takeCraftResult() {
    const recipe = matchRecipe(this.craft);
    if (!recipe) return;
    const [rid, rcount] = recipe.result;
    if (this.cursor && (this.cursor.id !== rid || this.cursor.count + rcount > stackMax(rid))) return;
    for (let i = 0; i < 9; i++) {
      const s = this.craft[i];
      if (s && --s.count <= 0) this.craft[i] = null;
    }
    this.cursor = { id: rid, count: (this.cursor?.count ?? 0) + rcount };
    this.renderAll();
  }

  // --- renderização ---

  renderAll() {
    const showCount = true;
    // hotbar HUD (sem recursão: atualiza direto)
    const hud = this.el.hotbar.children;
    for (let i = 0; i < 9; i++) {
      hud[i].classList.toggle('selected', i === this.selected);
      this.renderStack(hud[i], this.slots[i], this.mode === 'survival');
    }
    if (!this.open) return;

    const inv = this.el.invHotbar.children;
    for (let i = 0; i < 9; i++) {
      inv[i].classList.toggle('selected', i === this.selected);
      this.renderStack(inv[i], this.slots[i], showCount);
    }
    const main = this.el.main.children;
    for (let i = 0; i < 27; i++) this.renderStack(main[i], this.slots[9 + i], showCount);

    this.renderArmorSlots();

    const cells = this.el.craftGrid.children;
    for (let i = 0; i < this.craftCells.length; i++) {
      this.renderStack(cells[i], this.craft[this.craftCells[i]], showCount);
    }
    const recipe = matchRecipe(this.craft);
    this.renderStack(this.el.craftResult, recipe ? { id: recipe.result[0], count: recipe.result[1] } : null, showCount);

    if (this.furnace) {
      this.renderStack(this.el.furnaceIn, this.furnace.items[0], showCount);
      this.renderStack(this.el.furnaceFuel, this.furnace.items[1], showCount);
      this.renderStack(this.el.furnaceOut, this.furnace.items[2], showCount);
      this.updateFurnaceBars();
    }

    // cursor
    this.el.cursor.hidden = !this.cursor;
    if (this.cursor) {
      this.el.cursor.querySelectorAll('canvas, .count').forEach(n => n.remove());
      this.el.cursor.appendChild(this.makeIcon(this.cursor.id));
      if (this.cursor.count > 1) {
        const span = document.createElement('span');
        span.className = 'count';
        span.textContent = this.cursor.count;
        this.el.cursor.appendChild(span);
      }
    }
  }

  // --- fornalha ---

  updateFurnaceBars() {
    if (!this.furnace) return;
    const f = this.furnace;
    this.el.burnFill.style.height = f.burnTotal > 0 ? `${(f.burn / f.burnTotal) * 100}%` : '0%';
    this.el.smeltFill.style.width = `${Math.min(100, (f.progress / SMELT_TIME) * 100)}%`;
  }

  // --- abrir/fechar ---

  openUI(craftSize = 2, furnace = null) {
    this.craftSize = craftSize;
    this.furnace = furnace;
    this.open = true;
    const surv = this.mode === 'survival';
    this.el.title.textContent = furnace
      ? 'Fornalha'
      : surv ? (craftSize === 3 ? 'Mesa de Trabalho' : 'Inventário') : 'Inventário Criativo';
    this.el.craftArea.hidden = !surv || !!furnace;
    this.el.furnaceArea.hidden = !furnace;
    this.el.palette.hidden = surv;
    this.el.main.hidden = !surv;
    this.el.hint.textContent = furnace
      ? 'Em cima: o que fundir (minério, areia, pedregulho...) · embaixo: combustível (carvão, madeira) · direita: resultado.'
      : surv
        ? 'Clique pega/solta o stack · clique direito pega metade / solta 1 · monte receitas na grade e clique no resultado.'
        : 'Clique em um bloco da paleta para pegar um stack e solte-o na hotbar. Com algo na mão, clique na paleta para descartar.';
    if (surv && !furnace) this.buildCraftGrid();
    this.el.overlay.hidden = false;
    this.renderAll();
    return true;
  }

  toggle() {
    if (this.open) { this.close(); return false; }
    return this.openUI(2);
  }

  openTable() { return this.openUI(3); }

  openFurnace(furnaceState) { return this.openUI(2, furnaceState); }

  close() {
    // devolve a grade de craft ao inventário (o que não couber fica na grade)
    for (let i = 0; i < 9; i++) {
      const s = this.craft[i];
      if (!s) continue;
      const leftover = addToSlots(this.slots, s.id, s.count);
      this.craft[i] = leftover > 0 ? { id: s.id, count: leftover } : null;
    }
    // idem para o cursor
    if (this.cursor && this.mode === 'survival') {
      const leftover = addToSlots(this.slots, this.cursor.id, this.cursor.count);
      this.cursor = leftover > 0 ? { id: this.cursor.id, count: leftover } : null;
    } else {
      this.cursor = null;
    }
    this.open = false;
    this.furnace = null; // itens permanecem dentro da fornalha no mundo
    this.el.overlay.hidden = true;
    this.el.cursor.hidden = true;
    this.el.tooltip.hidden = true;
    this.refreshHotbar();
  }
}
