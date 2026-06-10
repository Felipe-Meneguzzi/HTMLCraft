// Mobs: animais pacíficos e inimigos noturnos.
// Lógica pura (sem Three.js) — a renderização fica em mobRender.js.

import { registry, ID } from './blocks.js';
import { ITEM_ID } from './items.js';
import { SEA_LEVEL } from './world.js';

export const MOB_TYPES = {
  // drops: [itemId, mín, máx]
  pig:     { name: 'Porco',   w: 0.8, h: 0.9, health: 10, speed: 1.5, hostile: false, drops: [[ITEM_ID.PORKCHOP, 1, 2]] },
  cow:     { name: 'Vaca',    w: 0.9, h: 1.3, health: 10, speed: 1.4, hostile: false, drops: [[ITEM_ID.BEEF, 1, 2], [ITEM_ID.LEATHER, 0, 1]] },
  sheep:   { name: 'Ovelha',  w: 0.9, h: 1.2, health: 8,  speed: 1.4, hostile: false, drops: [[ID.WOOL_WHITE, 1, 1]] },
  chicken: { name: 'Galinha', w: 0.5, h: 0.7, health: 4,  speed: 1.2, hostile: false, drops: [[ITEM_ID.FEATHER, 1, 1]] },
  zombie:  { name: 'Zumbi',   w: 0.6, h: 1.9, health: 20, speed: 2.3, hostile: true, damage: 3, drops: [[ITEM_ID.ROTTEN_FLESH, 0, 2]] },
  spider:  { name: 'Aranha',  w: 1.2, h: 0.8, health: 16, speed: 2.8, hostile: true, damage: 2, drops: [[ITEM_ID.STRING, 0, 2]] },
};

const GRAVITY = 28;
const JUMP_V = 8.5;
const CHASE_RANGE = 16;

export class Mob {
  constructor(world, type, x, y, z) {
    this.world = world;
    this.type = type;
    this.spec = MOB_TYPES[type];
    this.pos = { x, y, z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.kb = { x: 0, z: 0 };   // knockback decaindo
    this.yaw = Math.random() * Math.PI * 2;
    this.health = this.spec.health;
    this.dead = false;
    this.onGround = false;
    this.hurtTime = 0;
    this.attackCooldown = 0;
    this.fireTick = 0;
    this.aiTimer = 0;
    this.walking = false;
    this.moving = false;
    this.animPhase = 0;
  }

  collides(px, py, pz) {
    const half = this.spec.w / 2;
    const x0 = Math.floor(px - half), x1 = Math.floor(px + half);
    const y0 = Math.floor(py), y1 = Math.floor(py + this.spec.h);
    const z0 = Math.floor(pz - half), z1 = Math.floor(pz + half);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++)
          if (registry.isSolid(this.world.getBlock(x, y, z))) return true;
    return false;
  }

  moveAxis(axis, delta) {
    if (delta === 0) return;
    const steps = Math.ceil(Math.abs(delta) / 0.5);
    const step = delta / steps;
    for (let i = 0; i < steps; i++) this.moveAxisStep(axis, step);
  }

  moveAxisStep(axis, delta) {
    const half = this.spec.w / 2;
    const p = { ...this.pos };
    p[axis] += delta;
    if (!this.collides(p.x, p.y, p.z)) {
      this.pos = p;
      if (axis === 'y') this.onGround = false;
      return;
    }
    if (axis === 'x') {
      this.pos.x = delta > 0
        ? Math.floor(p.x + half) - half - 0.001
        : Math.floor(p.x - half) + 1 + half + 0.001;
    } else if (axis === 'z') {
      this.pos.z = delta > 0
        ? Math.floor(p.z + half) - half - 0.001
        : Math.floor(p.z - half) + 1 + half + 0.001;
    } else {
      if (delta > 0) {
        this.pos.y = Math.floor(p.y + this.spec.h) - this.spec.h - 0.001;
      } else {
        this.pos.y = Math.floor(p.y) + 1;
        this.onGround = true;
      }
      this.vel.y = 0;
    }
  }

  // Retorna true quando o mob ataca o jogador neste frame.
  update(dt, player, survival) {
    dt = Math.min(dt, 0.05);
    this.hurtTime = Math.max(0, this.hurtTime - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);

    let attacked = false;
    const dx = player.pos.x - this.pos.x;
    const dz = player.pos.z - this.pos.z;
    const dy = player.pos.y - this.pos.y;
    const dist = Math.hypot(dx, dz);

    if (this.spec.hostile && survival && player.health > 0 && dist < CHASE_RANGE && Math.abs(dy) < 8) {
      // perseguir o jogador
      this.yaw = Math.atan2(-dx, -dz);
      const reach = this.spec.w / 2 + 0.9;
      this.walking = dist > reach * 0.7;
      if (dist < reach && Math.abs(dy) < 2.5 && this.attackCooldown <= 0) {
        this.attackCooldown = 1.0;
        attacked = true;
      }
    } else {
      // vagar: alterna entre parado e andar em direção aleatória
      this.aiTimer -= dt;
      if (this.aiTimer <= 0) {
        this.walking = Math.random() < 0.5;
        this.aiTimer = 1.5 + Math.random() * 3;
        if (this.walking) this.yaw = Math.random() * Math.PI * 2;
      }
    }

    let mvx = 0, mvz = 0;
    if (this.walking) {
      mvx = -Math.sin(this.yaw) * this.spec.speed;
      mvz = -Math.cos(this.yaw) * this.spec.speed;
    }

    this.vel.y -= GRAVITY * dt;
    this.vel.y = Math.max(this.vel.y, -50);

    const prevX = this.pos.x, prevZ = this.pos.z;
    this.moveAxis('x', (mvx + this.kb.x) * dt);
    this.moveAxis('z', (mvz + this.kb.z) * dt);
    this.moveAxis('y', this.vel.y * dt);

    const decay = Math.max(0, 1 - 6 * dt);
    this.kb.x *= decay;
    this.kb.z *= decay;

    // pula quando travado num bloco
    if (this.walking && this.onGround) {
      const moved = Math.hypot(this.pos.x - prevX, this.pos.z - prevZ);
      if (moved < this.spec.speed * dt * 0.3) this.vel.y = JUMP_V;
    }

    this.moving = this.walking;
    if (this.moving) this.animPhase += dt * this.spec.speed * 4;

    // fogo queima quem fica parado em cima
    this.fireTick += dt;
    if (this.fireTick > 0.8) {
      this.fireTick = 0;
      const at = this.world.getBlock(
        Math.floor(this.pos.x), Math.floor(this.pos.y + 0.2), Math.floor(this.pos.z));
      if (at === ID.FIRE) this.takeDamage(1);
    }

    if (this.pos.y < -10) this.dead = true;
    return attacked;
  }

  takeDamage(dmg, kx = 0, kz = 0) {
    if (this.dead) return;
    this.health -= dmg;
    this.hurtTime = 0.5;
    this.kb.x += kx;
    this.kb.z += kz;
    if (this.onGround) this.vel.y = 4.5;
    if (this.health <= 0) this.dead = true;
  }

  rollDrops() {
    return this.spec.drops
      .map(([id, min, max]) => [id, min + Math.floor(Math.random() * (max - min + 1))])
      .filter(([, c]) => c > 0);
  }
}

// Interseção raio-AABB (método dos slabs). Retorna t ou null.
export function rayAABB(origin, dir, min, max) {
  let tmin = 0, tmax = Infinity;
  for (const [o, d, lo, hi] of [
    [origin.x, dir.x, min[0], max[0]],
    [origin.y, dir.y, min[1], max[1]],
    [origin.z, dir.z, min[2], max[2]],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return null;
    } else {
      let t1 = (lo - o) / d, t2 = (hi - o) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin;
}

export class EntityManager {
  constructor(world) {
    this.world = world;
    this.mobs = [];
    this.passiveTimer = 3;
    this.hostileTimer = 5;
  }

  spawn(type, x, y, z) {
    if (!MOB_TYPES[type] || this.mobs.length >= 24) return null;
    const mob = new Mob(this.world, type, x, y, z);
    this.mobs.push(mob);
    return mob;
  }

  count(hostile) {
    return this.mobs.filter(m => m.spec.hostile === hostile).length;
  }

  // Retorna a lista de mobs que atacaram o jogador neste frame.
  update(dt, player, daylight, mode) {
    const survival = mode === 'survival';
    const attacks = [];

    for (const mob of this.mobs) {
      const dist = Math.hypot(mob.pos.x - player.pos.x, mob.pos.z - player.pos.z);
      if (dist > 80) { mob.dead = true; continue; }            // longe demais
      if (mob.spec.hostile && daylight > 0.6) { mob.dead = true; continue; } // amanheceu
      if (mob.update(dt, player, survival)) attacks.push(mob);
    }
    this.mobs = this.mobs.filter(m => !m.dead);

    // spawn natural perto do jogador
    this.passiveTimer -= dt;
    if (this.passiveTimer <= 0) {
      this.passiveTimer = 6;
      if (this.count(false) < 8) this.trySpawn(player, false);
    }
    this.hostileTimer -= dt;
    if (this.hostileTimer <= 0) {
      this.hostileTimer = 4;
      if (daylight < 0.25 && this.count(true) < 8) this.trySpawn(player, true);
    }
    return attacks;
  }

  trySpawn(player, hostile) {
    const ang = Math.random() * Math.PI * 2;
    const r = 18 + Math.random() * 14;
    const x = Math.floor(player.pos.x + Math.cos(ang) * r);
    const z = Math.floor(player.pos.z + Math.sin(ang) * r);
    const h = this.world.terrainHeight(x, z);
    if (h < SEA_LEVEL) return;                                       // água
    if (!hostile && this.world.getBlock(x, h, z) !== ID.GRASS) return; // pacíficos só na grama
    const types = hostile ? ['zombie', 'spider'] : ['pig', 'cow', 'sheep', 'chicken'];
    this.spawn(types[Math.floor(Math.random() * types.length)], x + 0.5, h + 1, z + 0.5);
  }

  // Mob mais próximo na mira, até maxDist. Retorna { mob, t } ou null.
  raycastMob(origin, dir, maxDist) {
    let best = null, bestT = maxDist;
    for (const mob of this.mobs) {
      const half = mob.spec.w / 2;
      const t = rayAABB(origin, dir,
        [mob.pos.x - half, mob.pos.y, mob.pos.z - half],
        [mob.pos.x + half, mob.pos.y + mob.spec.h, mob.pos.z + half]);
      if (t !== null && t < bestT) { bestT = t; best = mob; }
    }
    return best ? { mob: best, t: bestT } : null;
  }

  serialize() {
    return this.mobs.map(m => [m.type, m.pos.x, m.pos.y, m.pos.z, m.health]);
  }

  load(arr) {
    for (const [type, x, y, z, health] of arr ?? []) {
      const mob = this.spawn(type, x, y, z);
      if (mob) mob.health = health;
    }
  }
}
