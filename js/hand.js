// Mão em primeira pessoa: braço quadrado no canto da tela segurando o item
// selecionado da hotbar (blocos como cubo texturizado, itens como sprite).
// Renderizada numa cena separada por cima do mundo (clearDepth) para nunca
// atravessar blocos.

import * as THREE from 'three';
import { buildAtlas, registry, TILE, FACE } from './blocks.js';
import { itemRegistry, isBlockId } from './items.js';

const SWING_TIME = 0.28; // duração do soco em segundos
const SKIN = 0xd8a06a;

export class Hand {
  constructor(aspect) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, aspect, 0.01, 10);
    this.atlas = buildAtlas().canvas;
    this.texCache = new Map();

    // raiz posicionada no canto inferior direito da tela
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.basePos = new THREE.Vector3(0.62, -0.52, -1.05);
    this.baseRot = new THREE.Euler(0.18, -0.4, 0.1);

    // braço apontando para frente (eixo Z), punho na ponta -Z
    this.armBase = new THREE.Color(SKIN);
    this.armMat = new THREE.MeshBasicMaterial({ color: SKIN });
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.9), this.armMat);
    arm.position.set(0, 0, 0.32);
    this.root.add(arm);

    // âncora do item, em frente/acima do punho
    this.itemAnchor = new THREE.Group();
    this.itemAnchor.position.set(-0.02, 0.2, -0.22);
    this.root.add(this.itemAnchor);

    this.itemId = undefined;
    this.itemMesh = null;
    this.itemMats = [];
    this.swingT = 1;     // >= 1 → parado
    this.bobPhase = 0;
  }

  get swinging() { return this.swingT < 1; }

  swing() { this.swingT = 0; }

  // --- texturas (cacheadas por id/face) ---

  makeTexture(canvas) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  blockFaceTexture(blockId, face) {
    const key = `b${blockId}_${face}`;
    let tex = this.texCache.get(key);
    if (!tex) {
      const c = document.createElement('canvas');
      c.width = TILE; c.height = TILE;
      c.getContext('2d').drawImage(this.atlas, face * TILE, blockId * TILE, TILE, TILE, 0, 0, TILE, TILE);
      tex = this.makeTexture(c);
      this.texCache.set(key, tex);
    }
    return tex;
  }

  itemTexture(id) {
    const key = `i${id}`;
    let tex = this.texCache.get(key);
    if (!tex) {
      const c = document.createElement('canvas');
      c.width = TILE; c.height = TILE;
      itemRegistry.get(id)?.paint(c.getContext('2d'));
      tex = this.makeTexture(c);
      this.texCache.set(key, tex);
    }
    return tex;
  }

  // --- item em mãos ---

  setItem(id) {
    if (id === this.itemId) return;
    this.itemId = id;

    if (this.itemMesh) {
      this.itemAnchor.remove(this.itemMesh);
      this.itemMesh.geometry.dispose();
      for (const m of this.itemMats) m.dispose(); // texturas ficam no cache
      this.itemMesh = null;
      this.itemMats = [];
    }
    if (id == null) return;

    if (isBlockId(id)) {
      // cubo com as texturas reais do bloco (ordem BoxGeometry: +x -x +y -y +z -z)
      const block = registry.get(id);
      const side = this.blockFaceTexture(id, FACE.SIDE);
      const top = this.blockFaceTexture(id, FACE.TOP);
      const bottom = this.blockFaceTexture(id, FACE.BOTTOM);
      const transparent = block.transparent || block.opacity < 1;
      this.itemMats = [side, side, top, bottom, side, side].map(t =>
        new THREE.MeshBasicMaterial({ map: t, transparent, alphaTest: transparent ? 0.05 : 0 }));
      this.itemMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), this.itemMats);
      this.itemMesh.rotation.y = Math.PI / 7;
    } else {
      // sprite plano do ícone (ferramentas, comidas, etc.)
      const mat = new THREE.MeshBasicMaterial({
        map: this.itemTexture(id), transparent: true, alphaTest: 0.1, side: THREE.DoubleSide,
      });
      this.itemMats = [mat];
      this.itemMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), mat);
      this.itemMesh.rotation.set(0, -0.35, -0.2);
    }
    this.itemAnchor.add(this.itemMesh);
  }

  // speed: velocidade horizontal do jogador (balanço de caminhada)
  update(dt, brightness, speed = 0) {
    if (this.swingT < 1) this.swingT = Math.min(1, this.swingT + dt / SWING_TIME);
    const s = Math.sin(Math.min(1, this.swingT) * Math.PI); // 0→1→0

    this.bobPhase += dt * speed * 1.7;
    const bobAmp = Math.min(speed / 6, 1);
    const bx = Math.sin(this.bobPhase) * 0.022 * bobAmp;
    const by = -Math.abs(Math.cos(this.bobPhase)) * 0.028 * bobAmp;

    this.root.position.set(
      this.basePos.x + bx,
      this.basePos.y + by - s * 0.22,
      this.basePos.z
    );
    this.root.rotation.set(
      this.baseRot.x - s * 1.1,   // golpe para baixo
      this.baseRot.y - s * 0.45,  // e para dentro
      this.baseRot.z
    );

    // escurece junto com o mundo à noite
    this.armMat.color.copy(this.armBase).multiplyScalar(brightness);
    for (const m of this.itemMats) m.color.setScalar(brightness);
  }

  render(renderer) {
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
