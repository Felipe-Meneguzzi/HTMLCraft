// Modelos voxel dos mobs (caixas coloridas) e sincronização com a cena.

import * as THREE from 'three';

// Convenção: modelo olha para -Z; pés em y=0.
// part: { s:[w,h,d], p:[x,y,z] (centro), c: cor, leg: true → balança ao andar }
function quadruped({ bw, bh, bl, legH, headS, bodyC, headC, legC, snoutC }) {
  const parts = [
    { s: [bw, bh, bl], p: [0, legH + bh / 2, 0], c: bodyC },
    { s: [headS, headS, headS], p: [0, legH + bh * 0.7, -(bl / 2 + headS / 2 - 0.05)], c: headC },
  ];
  if (snoutC) {
    parts.push({ s: [headS * 0.5, headS * 0.4, 0.1], p: [0, legH + bh * 0.6, -(bl / 2 + headS - 0.02)], c: snoutC });
  }
  const lw = bw * 0.28;
  const lx = bw / 2 - lw / 2, lz = bl / 2 - lw / 2;
  for (const [sx, sz, phase] of [[-lx, -lz, 0], [lx, -lz, 1], [-lx, lz, 1], [lx, lz, 0]]) {
    parts.push({ s: [lw, legH, lw], p: [sx, legH / 2, sz], c: legC, leg: true, pivotY: legH, phase });
  }
  return parts;
}

const MODELS = {
  pig: () => quadruped({
    bw: 0.55, bh: 0.5, bl: 0.85, legH: 0.25, headS: 0.42,
    bodyC: 0xeda3a3, headC: 0xeda3a3, legC: 0xd98c8c, snoutC: 0xc97777,
  }),
  cow: () => quadruped({
    bw: 0.6, bh: 0.55, bl: 0.95, legH: 0.5, headS: 0.42,
    bodyC: 0x6b4a2f, headC: 0x6b4a2f, legC: 0x55391f, snoutC: 0xd8d0c8,
  }),
  sheep: () => quadruped({
    bw: 0.6, bh: 0.55, bl: 0.85, legH: 0.45, headS: 0.35,
    bodyC: 0xe8e6e0, headC: 0x9a9489, legC: 0xbdb9af, snoutC: null,
  }),
  chicken: () => {
    const parts = quadruped({
      bw: 0.3, bh: 0.32, bl: 0.45, legH: 0.22, headS: 0.22,
      bodyC: 0xf2f2f2, headC: 0xf2f2f2, legC: 0xd8b13c, snoutC: null,
    });
    parts.push({ s: [0.08, 0.06, 0.12], p: [0, 0.42, -0.42], c: 0xe8a33c }); // bico
    parts.push({ s: [0.06, 0.1, 0.06], p: [0, 0.3, -0.4], c: 0xcc4433 });   // crista
    return parts;
  },
  zombie: () => {
    const parts = [
      { s: [0.5, 0.72, 0.26], p: [0, 1.1, 0], c: 0x3a7a8c },                    // torso
      { s: [0.48, 0.48, 0.48], p: [0, 1.72, 0], c: 0x6aa84f },                  // cabeça
      { s: [0.2, 0.2, 0.65], p: [-0.36, 1.38, -0.25], c: 0x5a9343 },            // braços para frente
      { s: [0.2, 0.2, 0.65], p: [0.36, 1.38, -0.25], c: 0x5a9343 },
    ];
    parts.push({ s: [0.22, 0.74, 0.22], p: [-0.13, 0.37, 0], c: 0x2f4a6b, leg: true, pivotY: 0.74, phase: 0 });
    parts.push({ s: [0.22, 0.74, 0.22], p: [0.13, 0.37, 0], c: 0x2f4a6b, leg: true, pivotY: 0.74, phase: 1 });
    return parts;
  },
  spider: () => {
    const parts = [
      { s: [0.8, 0.42, 0.85], p: [0, 0.4, 0.1], c: 0x2a2525 },     // abdômen
      { s: [0.5, 0.36, 0.45], p: [0, 0.35, -0.5], c: 0x352e2e },   // cabeça
      { s: [0.08, 0.08, 0.08], p: [-0.12, 0.45, -0.73], c: 0xc23030 }, // olhos
      { s: [0.08, 0.08, 0.08], p: [0.12, 0.45, -0.73], c: 0xc23030 },
    ];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        parts.push({
          s: [0.65, 0.06, 0.07],
          p: [side * 0.65, 0.42, -0.35 + i * 0.24],
          c: 0x1c1818, rotZ: side * 0.35,
        });
      }
    }
    return parts;
  },
};

export class MobRenderer {
  constructor(scene) {
    this.scene = scene;
    this.groups = new Map(); // mob -> { group, legs, meshes }
  }

  buildModel(type) {
    const group = new THREE.Group();
    const legs = [];
    const meshes = [];
    for (const part of MODELS[type]()) {
      const geo = new THREE.BoxGeometry(...part.s);
      const mat = new THREE.MeshBasicMaterial({ color: part.c });
      const mesh = new THREE.Mesh(geo, mat);
      meshes.push({ mesh, base: new THREE.Color(part.c) });
      if (part.leg) {
        // pivô no topo da perna para o balanço da caminhada
        const pivot = new THREE.Group();
        pivot.position.set(part.p[0], part.pivotY, part.p[2]);
        mesh.position.set(0, -part.s[1] / 2, 0);
        pivot.add(mesh);
        group.add(pivot);
        legs.push({ pivot, phase: part.phase * Math.PI });
      } else {
        mesh.position.set(...part.p);
        if (part.rotZ) mesh.rotation.z = part.rotZ;
        group.add(mesh);
      }
    }
    return { group, legs, meshes };
  }

  sync(mobs, brightness) {
    const alive = new Set();
    for (const mob of mobs) {
      alive.add(mob);
      let entry = this.groups.get(mob);
      if (!entry) {
        entry = this.buildModel(mob.type);
        this.groups.set(mob, entry);
        this.scene.add(entry.group);
      }
      entry.group.position.set(mob.pos.x, mob.pos.y, mob.pos.z);
      entry.group.rotation.y = mob.yaw;
      for (const leg of entry.legs) {
        leg.pivot.rotation.x = mob.moving ? Math.sin(mob.animPhase + leg.phase) * 0.7 : 0;
      }
      // escurece à noite; pisca vermelho ao tomar dano
      for (const { mesh, base } of entry.meshes) {
        mesh.material.color.copy(base).multiplyScalar(brightness);
        if (mob.hurtTime > 0) mesh.material.color.lerp(new THREE.Color(0xff2222), 0.45);
      }
    }
    // remove modelos de mobs mortos/despawnados
    for (const [mob, entry] of this.groups) {
      if (!alive.has(mob)) {
        this.scene.remove(entry.group);
        for (const { mesh } of entry.meshes) {
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
        this.groups.delete(mob);
      }
    }
  }

  dispose() {
    for (const entry of this.groups.values()) {
      this.scene.remove(entry.group);
      for (const { mesh } of entry.meshes) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    }
    this.groups.clear();
  }
}
