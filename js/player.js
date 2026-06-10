// Jogador em primeira pessoa: pointer lock, andar com gravidade/colisão, voo,
// vida, dano de queda e knockback.

import { registry, ID } from './blocks.js';

const PLAYER_WIDTH = 0.6;
const PLAYER_HEIGHT = 1.8;
const EYE_HEIGHT = 1.62;
const HALF = PLAYER_WIDTH / 2;

const WALK_SPEED = 5.6;
const FLY_SPEED = 11;
const GRAVITY = 28;
const JUMP_VELOCITY = 9;

export class Player {
  constructor(world) {
    this.world = world;
    this.pos = { x: 0.5, y: 40, z: 0.5 }; // pés do jogador
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;    // rotação horizontal (rad)
    this.pitch = 0;  // rotação vertical (rad)
    this.flying = true;
    this.onGround = false;
    this.keys = new Set();

    // combate / vida
    this.maxHealth = 20;
    this.health = 20;
    this.invulnerable = true;   // true no criativo (main.js controla)
    this.hurtCooldown = 0;      // janela de invencibilidade pós-dano
    this.timeSinceDamage = 99;
    this.regenTimer = 0;
    this.fallDist = 0;
    this.kb = { x: 0, z: 0 };   // knockback decaindo
  }

  get eye() {
    return { x: this.pos.x, y: this.pos.y + EYE_HEIGHT, z: this.pos.z };
  }

  lookDir() {
    const cp = Math.cos(this.pitch);
    return {
      x: -Math.sin(this.yaw) * cp,
      y: Math.sin(this.pitch),
      z: -Math.cos(this.yaw) * cp,
    };
  }

  onMouseMove(dx, dy) {
    const sens = 0.0024;
    this.yaw -= dx * sens;
    this.pitch -= dy * sens;
    const lim = Math.PI / 2 - 0.001;
    this.pitch = Math.max(-lim, Math.min(lim, this.pitch));
  }

  toggleFly() {
    this.flying = !this.flying;
    this.vel.y = 0;
  }

  solidAt(x, y, z) {
    return registry.isSolid(this.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)));
  }

  inWater() {
    return this.world.getBlock(
      Math.floor(this.pos.x), Math.floor(this.pos.y + 0.2), Math.floor(this.pos.z)
    ) === ID.WATER;
  }

  takeDamage(dmg) {
    if (this.invulnerable || this.hurtCooldown > 0 || this.health <= 0) return;
    this.health = Math.max(0, this.health - dmg);
    this.hurtCooldown = 0.5;
    this.timeSinceDamage = 0;
  }

  // O AABB do jogador colide com algum bloco sólido?
  collides(px, py, pz) {
    const x0 = Math.floor(px - HALF), x1 = Math.floor(px + HALF);
    const y0 = Math.floor(py), y1 = Math.floor(py + PLAYER_HEIGHT);
    const z0 = Math.floor(pz - HALF), z1 = Math.floor(pz + HALF);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++)
          if (registry.isSolid(this.world.getBlock(x, y, z))) return true;
    return false;
  }

  // Um bloco em (bx,by,bz) intersectaria o jogador? (usado ao colocar blocos)
  intersectsBlock(bx, by, bz) {
    return (
      bx + 1 > this.pos.x - HALF && bx < this.pos.x + HALF &&
      by + 1 > this.pos.y && by < this.pos.y + PLAYER_HEIGHT &&
      bz + 1 > this.pos.z - HALF && bz < this.pos.z + HALF
    );
  }

  update(dt) {
    dt = Math.min(dt, 0.05); // evita túneis em frames longos

    // direção de movimento no plano, relativa ao yaw
    let mx = 0, mz = 0;
    if (this.keys.has('KeyW')) mz -= 1;
    if (this.keys.has('KeyS')) mz += 1;
    if (this.keys.has('KeyA')) mx -= 1;
    if (this.keys.has('KeyD')) mx += 1;
    const len = Math.hypot(mx, mz);
    if (len > 0) { mx /= len; mz /= len; }

    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const speed = this.flying ? FLY_SPEED : WALK_SPEED;
    // rotaciona (mx, mz) do espaço local da câmera para o mundo + knockback
    this.vel.x = (mx * cos + mz * sin) * speed + this.kb.x;
    this.vel.z = (mz * cos - mx * sin) * speed + this.kb.z;
    const decay = Math.max(0, 1 - 6 * dt);
    this.kb.x *= decay;
    this.kb.z *= decay;

    if (this.flying) {
      this.vel.y = 0;
      if (this.keys.has('Space')) this.vel.y = FLY_SPEED;
      if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) this.vel.y = -FLY_SPEED;
    } else {
      this.vel.y -= GRAVITY * dt;
      this.vel.y = Math.max(this.vel.y, -50);
      if (this.keys.has('Space') && this.onGround) {
        this.vel.y = JUMP_VELOCITY;
        this.onGround = false;
      }
    }

    this.moveAxis('x', this.vel.x * dt);
    this.moveAxis('y', this.vel.y * dt);
    this.moveAxis('z', this.vel.z * dt);

    // dano de queda: acumula enquanto cai; aplica ao pousar (água zera)
    if (this.flying || this.inWater()) {
      this.fallDist = 0;
    } else if (this.onGround) {
      const dmg = Math.floor(this.fallDist - 3.2);
      if (dmg > 0) this.takeDamage(dmg);
      this.fallDist = 0;
    } else if (this.vel.y < 0) {
      this.fallDist += -this.vel.y * dt;
    }

    // vida: cooldown de dano e regeneração lenta
    this.hurtCooldown = Math.max(0, this.hurtCooldown - dt);
    this.timeSinceDamage += dt;
    if (this.health > 0 && this.health < this.maxHealth && this.timeSinceDamage > 5) {
      this.regenTimer += dt;
      if (this.regenTimer >= 4) {
        this.regenTimer = 0;
        this.health = Math.min(this.maxHealth, this.health + 1);
      }
    } else {
      this.regenTimer = 0;
    }

    // segurança: caiu para fora do mundo → volta ao spawn
    if (this.pos.y < -20) {
      const s = this.world.spawnPoint();
      this.pos = { ...s };
      this.vel = { x: 0, y: 0, z: 0 };
      this.fallDist = 0;
    }
  }

  // Move um eixo por vez e resolve a colisão encostando no bloco.
  // Deslocamentos grandes são divididos em passos ≤ 0.5 para não atravessar blocos.
  moveAxis(axis, delta) {
    if (delta === 0) return;
    const steps = Math.ceil(Math.abs(delta) / 0.5);
    const step = delta / steps;
    for (let i = 0; i < steps; i++) this.moveAxisStep(axis, step);
  }

  moveAxisStep(axis, delta) {
    const p = { ...this.pos };
    p[axis] += delta;

    if (!this.collides(p.x, p.y, p.z)) {
      this.pos = p;
      if (axis === 'y') this.onGround = false;
      return;
    }

    // colidiu: encosta na face do bloco
    if (axis === 'x') {
      this.pos.x = delta > 0
        ? Math.floor(p.x + HALF) - HALF - 0.001
        : Math.floor(p.x - HALF) + 1 + HALF + 0.001;
      this.vel.x = 0;
    } else if (axis === 'z') {
      this.pos.z = delta > 0
        ? Math.floor(p.z + HALF) - HALF - 0.001
        : Math.floor(p.z - HALF) + 1 + HALF + 0.001;
      this.vel.z = 0;
    } else {
      if (delta > 0) {
        this.pos.y = Math.floor(p.y + PLAYER_HEIGHT) - PLAYER_HEIGHT - 0.001;
      } else {
        this.pos.y = Math.floor(p.y) + 1;
        this.onGround = true;
      }
      this.vel.y = 0;
    }
  }
}
