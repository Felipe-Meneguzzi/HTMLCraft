// Sistema de salvamento: 3 slots em localStorage.
// Salva a seed + edições do jogador (diff do terreno gerado), posição,
// modo de jogo e inventário completo com quantidades.

const SLOT_COUNT = 3;
const keyFor = (slot) => `htmlcraft_save_${slot}`;

export { SLOT_COUNT };

export function listSaves() {
  const out = [];
  for (let i = 0; i < SLOT_COUNT; i++) {
    const data = loadGame(i);
    if (!data) { out.push(null); continue; }
    out.push({
      seed: data.seed,
      savedAt: data.savedAt,
      edits: data.edits?.length ?? 0,
      mode: data.mode ?? 'creative',
    });
  }
  return out;
}

export function saveGame(slot, world, player, inventory, mode, extra = {}) {
  const data = {
    version: 4,
    seed: world.seedString,
    mode,
    savedAt: Date.now(),
    edits: [...world.edits.entries()].map(([key, id]) => {
      const [x, y, z] = key.split(',').map(Number);
      return [x, y, z, id];
    }),
    player: {
      x: player.pos.x, y: player.pos.y, z: player.pos.z,
      yaw: player.yaw, pitch: player.pitch, flying: player.flying,
      health: player.health,
    },
    inventory: {
      slots: inventory.slots.map(s => (s ? [s.id, s.count] : 0)),
      armor: inventory.armor.map(s => (s ? [s.id, s.count] : 0)),
      selected: inventory.selected,
    },
    time: extra.time ?? 60,
    furnaces: [...world.furnaces.entries()].map(([key, f]) => [
      key, f.items.map(s => (s ? [s.id, s.count] : 0)), f.progress, f.burn, f.burnTotal,
    ]),
    entities: extra.entities ?? [],
  };
  try {
    localStorage.setItem(keyFor(slot), JSON.stringify(data));
    return true;
  } catch (e) {
    console.error('Falha ao salvar:', e);
    return false;
  }
}

export function loadGame(slot) {
  const raw = localStorage.getItem(keyFor(slot));
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    return migrate(data);
  } catch {
    return null;
  }
}

// Saves antigos → formato atual (campos novos ganham defaults).
function migrate(data) {
  if (data.version === 1) {
    const slots = new Array(36).fill(0);
    (data.hotbar ?? []).forEach((id, i) => { if (id) slots[i] = [id, 64]; });
    data = {
      ...data,
      version: 2,
      mode: 'creative',
      inventory: { slots, selected: data.selected ?? 0 },
    };
  }
  if (data.version === 2) {
    data = { ...data, version: 3, time: 60, furnaces: [], entities: [] };
  }
  if (data.version === 3) {
    data = { ...data, version: 4, inventory: { ...data.inventory, armor: [0, 0, 0, 0] } };
  }
  return data;
}

export function deleteSave(slot) {
  localStorage.removeItem(keyFor(slot));
}
