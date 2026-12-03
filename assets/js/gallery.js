import * as THREE from 'three';
import { TREE_BASE_Y, TREE_HEIGHT, TREE_RADIUS } from './tree.js';

function paperTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 128, 160);
  gradient.addColorStop(0, '#fffdf7');
  gradient.addColorStop(0.55, '#f5efe4');
  gradient.addColorStop(1, '#e9e0d2');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 160);
  ctx.strokeStyle = 'rgba(174, 160, 144, 0.42)';
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 120, 152);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 2;
  ctx.strokeRect(9, 9, 110, 142);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeRibbonCurve(seed) {
  const points = [];
  const turns = 2.2 + (seed % 3) * 0.55;
  const count = 15;
  for (let i = 0; i < count; i += 1) {
    const t = i / count;
    const angle = t * Math.PI * 2 * turns + seed * 0.9;
    const radius = 1.15 + 0.4 * Math.sin(t * Math.PI * 3 + seed) + 0.2 * Math.sin(t * 11.0);
    points.push(new THREE.Vector3(
      Math.cos(angle) * radius,
      (t - 0.5) * 2.8 + Math.sin(t * Math.PI * 2 + seed) * 0.45,
      Math.sin(angle) * radius * 0.8,
    ));
  }
  return new THREE.CatmullRomCurve3(points, true, 'centripetal', 0.5);
}

/**
 * A floating field of ivory cards, coloured baubles and gold ribbon loops.
 * It floats with the tree group so the palm can spin the whole cloud.
 */
export class GalleryDecor {
  constructor(treeGroup, theme, { quality = 'high' } = {}) {
    this.parent = treeGroup;
    this.group = new THREE.Group();
    this.group.visible = false;
    this.parent.add(this.group);

    this.time = 0;
    this.active = false;
    this.scatter = 1;
    this.scatterTarget = 1;
    this.cardCount = quality === 'high' ? 120 : 70;
    this.orbCount = quality === 'high' ? 92 : 58;
    this.entries = [];
    this.orbs = [];
    this.ribbons = [];

    this.buildCards(theme);
    this.buildRibbons(theme);
  }

  buildCards(theme) {
    const texture = paperTexture();
    const geometry = new THREE.PlaneGeometry(0.3, 0.38);
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      color: 0xfffaf0,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    this.cardMaterial = material;

    this.cards = new THREE.InstancedMesh(geometry, material, this.cardCount);
    this.cards.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cards.frustumCulled = false;
    this.cards.renderOrder = 1;
    this.group.add(this.cards);

    for (let i = 0; i < this.cardCount; i += 1) {
      const angle = i * 2.399963 + Math.random() * 0.4;
      const radius = 2.1 + Math.pow(Math.random(), 0.72) * 4.4;
      const y = -2.2 + Math.random() * 5.7;
      // When gathered, cards are pulled into the canopy and absorbed.
      const treeT = 0.1 + Math.random() * 0.8;
      const treeAngle = Math.random() * Math.PI * 2;
      const treeRadius = TREE_RADIUS * Math.pow(1 - treeT, 1.06) * (0.55 + Math.random() * 0.28);
      this.entries.push({
        base: new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius * 0.9),
        tree: new THREE.Vector3(
          Math.cos(treeAngle) * treeRadius,
          TREE_BASE_Y + treeT * TREE_HEIGHT + (Math.random() - 0.5) * 0.2,
          Math.sin(treeAngle) * treeRadius * 0.9,
        ),
        phase: Math.random() * Math.PI * 2,
        spin: new THREE.Vector3(
          (Math.random() - 0.5) * 0.6,
          (Math.random() - 0.5) * 0.8,
          (Math.random() - 0.5) * 0.5,
        ),
        scale: 0.45 + Math.random() * 0.85,
      });
    }

    const palette = [
      theme.baubleA,
      theme.baubleB,
      theme.baubleC || '#4fc7ff',
      theme.baubleD || '#ff8ad8',
      theme.star,
      '#f7fff2',
    ].map((c) => new THREE.Color(c));

    const orbGeometry = new THREE.SphereGeometry(1, 10, 8);
    const orbMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      toneMapped: false,
    });
    this.orbMaterial = orbMaterial;
    this.orbMesh = new THREE.InstancedMesh(orbGeometry, orbMaterial, this.orbCount);
    this.orbMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.orbMesh.frustumCulled = false;
    this.orbMesh.renderOrder = 2;
    this.orbMesh.visible = false;
    this.group.add(this.orbMesh);

    for (let i = 0; i < this.orbCount; i += 1) {
      const angle = i * 2.399963 + 0.8;
      const radius = 2.0 + Math.pow(Math.random(), 0.65) * 4.8;
      const y = -2.4 + Math.random() * 6.0;
      // In the assembled tree these become extra baubles on the branches.
      const treeT = 0.05 + Math.random() * 0.9;
      const treeAngle = Math.random() * Math.PI * 2;
      const treeRadius = TREE_RADIUS * Math.pow(1 - treeT, 1.06) * (0.9 + Math.random() * 0.12);
      this.orbs.push({
        base: new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius * 0.9),
        tree: new THREE.Vector3(
          Math.cos(treeAngle) * treeRadius,
          TREE_BASE_Y + treeT * TREE_HEIGHT,
          Math.sin(treeAngle) * treeRadius * 0.9,
        ),
        phase: Math.random() * Math.PI * 2,
        size: 0.03 + Math.random() * 0.07,
      });
      this.orbMesh.setColorAt(i, palette[Math.floor(Math.random() * palette.length)]);
    }
    if (this.orbMesh.instanceColor) this.orbMesh.instanceColor.needsUpdate = true;
  }

  buildRibbons(theme) {
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(theme.spark || '#ffd98a'),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.ribbonMaterial = material;

    for (let i = 0; i < 5; i += 1) {
      const curve = makeRibbonCurve(i + 1);
      const geometry = new THREE.TubeGeometry(curve, 90, 0.012, 4, true);
      const ribbon = new THREE.Mesh(geometry, material);
      ribbon.position.set(0, 0.25, 0);
      ribbon.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      ribbon.userData.spin = 0.05 + Math.random() * 0.08;
      ribbon.frustumCulled = false;
      this.group.add(ribbon);
      this.ribbons.push(ribbon);
    }
  }

  setTheme(theme) {
    this.ribbonMaterial.color.set(theme.spark || '#ffd98a');
    const palette = [
      theme.baubleA,
      theme.baubleB,
      theme.baubleC || '#4fc7ff',
      theme.baubleD || '#ff8ad8',
      theme.star,
      '#f7fff2',
    ].map((c) => new THREE.Color(c));
    this.orbs.forEach((orb, index) => {
      this.orbMesh.setColorAt(index, palette[index % palette.length]);
    });
    if (this.orbMesh.instanceColor) this.orbMesh.instanceColor.needsUpdate = true;
  }

  show() {
    this.active = true;
    this.group.visible = true;
  }

  hide() {
    this.active = false;
    this.group.visible = false;
    this.cardMaterial.opacity = 0;
    this.orbMaterial.opacity = 0;
    this.ribbonMaterial.opacity = 0;
  }

  setScatter(scattered) {
    this.scatterTarget = scattered ? 1.18 : 0.64;
  }

  update(dt, camera) {
    this.time += dt;
    if (!this.active) return;

    this.scatter += (this.scatterTarget - this.scatter) * (1 - Math.exp(-2.2 * dt));
    const scatter = this.scatter;
    const packed = THREE.MathUtils.clamp((1.18 - scatter) / 0.54, 0, 1);
    const cardOpacity = THREE.MathUtils.smoothstep(scatter, 0.62, 1.02);
    this.cardMaterial.opacity = (0.08 + cardOpacity * 0.82) * (1 - packed * 0.72);
    this.orbMaterial.opacity = 0.52 + cardOpacity * 0.45;
    this.orbMesh.visible = true;
    this.ribbonMaterial.opacity = (0.07 + cardOpacity * 0.48) * (1 - packed * 0.96);

    const dummy = new THREE.Object3D();
    const time = this.time;

    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i];
      const spread = THREE.MathUtils.lerp(0.66, 1.0, scatter / 1.18);
      const drift = 1 - packed;
      const cloudX = entry.base.x * spread + Math.sin(time * 0.22 + entry.phase) * 0.18 * drift;
      const cloudY = entry.base.y * THREE.MathUtils.lerp(0.72, 1.0, scatter / 1.18)
        + Math.cos(time * 0.27 + entry.phase) * 0.16 * drift;
      const cloudZ = entry.base.z * spread + Math.cos(time * 0.19 + entry.phase) * 0.18 * drift;
      dummy.position.set(
        THREE.MathUtils.lerp(cloudX, entry.tree.x, packed),
        THREE.MathUtils.lerp(cloudY, entry.tree.y, packed),
        THREE.MathUtils.lerp(cloudZ, entry.tree.z, packed),
      );
      dummy.rotation.set(
        time * entry.spin.x + entry.phase,
        time * entry.spin.y + entry.phase * 1.7,
        time * entry.spin.z,
      );
      const scale = entry.scale
        * THREE.MathUtils.lerp(0.7, 1.05, cardOpacity)
        * THREE.MathUtils.lerp(1, 0.015, packed * packed);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      this.cards.setMatrixAt(i, dummy.matrix);
    }
    this.cards.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.orbs.length; i += 1) {
      const orb = this.orbs[i];
      const spread = THREE.MathUtils.lerp(0.62, 1.12, scatter / 1.18);
      const drift = 1 - packed;
      const cloudX = orb.base.x * spread + Math.sin(time * 0.4 + orb.phase) * 0.13 * drift;
      const cloudY = orb.base.y * spread + Math.cos(time * 0.33 + orb.phase) * 0.14 * drift;
      const cloudZ = orb.base.z * spread + Math.cos(time * 0.28 + orb.phase) * 0.13 * drift;
      dummy.position.set(
        THREE.MathUtils.lerp(cloudX, orb.tree.x, packed),
        THREE.MathUtils.lerp(cloudY, orb.tree.y, packed),
        THREE.MathUtils.lerp(cloudZ, orb.tree.z, packed),
      );
      const pulse = 1 + Math.sin(time * 2.0 + orb.phase) * 0.18 * (1 - packed * 0.4);
      dummy.rotation.set(0, time * 0.3 + orb.phase, 0);
      dummy.scale.setScalar(orb.size * pulse * THREE.MathUtils.lerp(1, 0.88, packed));
      dummy.updateMatrix();
      this.orbMesh.setMatrixAt(i, dummy.matrix);
    }
    this.orbMesh.instanceMatrix.needsUpdate = true;

    for (const ribbon of this.ribbons) {
      ribbon.rotation.x += ribbon.userData.spin * dt;
      ribbon.rotation.y += ribbon.userData.spin * 0.72 * dt;
      ribbon.rotation.z += ribbon.userData.spin * 0.36 * dt;
      ribbon.scale.setScalar(1 - packed * 0.3);
    }
  }
}
