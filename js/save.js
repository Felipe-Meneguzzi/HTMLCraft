// Sistema de salvamento: 3 slots em localStorage.
// Salva apenas a seed + as edições do jogador (diff do terreno gerado),
// posição/rotação do jogador e a hotbar — saves pequenos e rápidos.

const SLOT_COUNT = 3;
const keyFor = (slot) => `htmlcraft_save_${slot}`;

export { SLOT_COUNT };

export function listSaves() {
  const out = [];
  for (let i = 0; i < SLOT_COUNT; i++) {
    const raw = localStorage.getItem(keyFor(i));
    if (!raw) { out.push(null); continue; }
    try {
      const data = JSON.parse(raw);
      out.push({
        seed: data.seed,
        savedAt: data.savedAt,
        edits: data.edits?.length ?? 0,
      });
    } catch {
      out.push(null);
    }
  }
  return out;
}

export function saveGame(slot, world, player, inventory) {
  const data = {
    version: 1,
    seed: world.seedString,
    savedAt: Date.now(),
    edits: [...world.edits.entries()].map(([key, id]) => {
      const [x, y, z] = key.split(',').map(Number);
      return [x, y, z, id];
    }),
    player: {
      x: player.pos.x, y: player.pos.y, z: player.pos.z,
      yaw: player.yaw, pitch: player.pitch, flying: player.flying,
    },
    hotbar: [...inventory.hotbar],
    selected: inventory.selected,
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
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function deleteSave(slot) {
  localStorage.removeItem(keyFor(slot));
}
