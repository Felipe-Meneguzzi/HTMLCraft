// Ruído procedural determinístico baseado em seed.

// Converte uma string de seed em um inteiro de 32 bits (hash xmur3).
export function hashSeed(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}

// PRNG mulberry32 — rápido e determinístico.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Hash determinístico de coordenadas inteiras → [0,1).
// Usado para decisões pontuais (árvores, minérios) independentes da ordem de geração.
export function hash3(x, y, z, seed) {
  let h = seed >>> 0;
  h = Math.imul(h ^ (x | 0), 374761393);
  h = (h << 17) | (h >>> 15);
  h = Math.imul(h ^ (y | 0), 668265263);
  h = (h << 11) | (h >>> 21);
  h = Math.imul(h ^ (z | 0), 2246822519);
  h ^= h >>> 15; h = Math.imul(h, 2654435761);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

export function hash2(x, z, seed) {
  return hash3(x, 0, z, seed);
}

// Ruído de valor 2D com interpolação suave (quintic).
export class ValueNoise2D {
  constructor(seed) {
    this.seed = seed >>> 0;
  }

  // Valor pseudo-aleatório no nó da grade.
  grid(ix, iz) {
    return hash2(ix, iz, this.seed);
  }

  noise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    // suavização quintic: 6t^5 - 15t^4 + 10t^3
    const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const sz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
    const a = this.grid(ix, iz);
    const b = this.grid(ix + 1, iz);
    const c = this.grid(ix, iz + 1);
    const d = this.grid(ix + 1, iz + 1);
    const top = a + (b - a) * sx;
    const bot = c + (d - c) * sx;
    return top + (bot - top) * sz; // [0,1]
  }

  // Fractal Brownian Motion — soma oitavas para terreno natural.
  fbm(x, z, octaves = 4, lacunarity = 2, gain = 0.5) {
    let sum = 0, amp = 1, freq = 1, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.noise(x * freq, z * freq);
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm; // [0,1]
  }
}
