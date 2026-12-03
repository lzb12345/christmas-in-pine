import * as THREE from 'three';
import { dotTexture, glowTexture } from './textures.js';

const MAX_PARTICLES = 7200;
const MAX_RINGS = 14;
const MAX_FLASHES = 10;

const particleVertexShader = /* glsl */`
  uniform float uSizeScale;
  attribute vec3 color;
  attribute float aLife;
  attribute float aSize;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (aLife <= 0.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      vColor = vec3(0.0);
      return;
    }

    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;

    float life = clamp(aLife, 0.0, 1.0);
    float twinkle = 0.72 + 0.28 * sin(life * 34.0 + position.x * 8.0);
    gl_PointSize = clamp(aSize * uSizeScale / max(-mv.z, 0.1) * (0.45 + 0.55 * life), 0.35, 64.0);
    vColor = color * (0.9 + 0.45 * twinkle);
    vAlpha = smoothstep(0.0, 0.16, life) * (0.35 + 0.65 * life);
  }
`;

const particleFragmentShader = /* glsl */`
  uniform sampler2D uTex;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float a = texture2D(uTex, gl_PointCoord).a;
    if (a < 0.008) discard;
    gl_FragColor = vec4(vColor, a * vAlpha);
  }
`;

function randomDirection() {
  const theta = Math.random() * Math.PI * 2;
  const phi = Math.acos(2 * Math.random() - 1);
  return {
    x: Math.sin(phi) * Math.cos(theta),
    y: Math.cos(phi),
    z: Math.sin(phi) * Math.sin(theta),
  };
}

/**
 * A small, showy particle-effects layer. It is deliberately separate from the
 * tree so transitions can bloom, explode and shuttle without changing the
 * structure of the tree itself.
 */
export class ParticleEffects {
  constructor(scene, { quality = 'high' } = {}) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);

    this.max = quality === 'high' ? MAX_PARTICLES : 4200;
    this.cursor = 0;
    this.sizeScale = 2000;
    this.time = 0;
    this.particlesActive = false;
    this.palette = [
      new THREE.Color('#ff7ad9'),
      new THREE.Color('#ffe0b8'),
      new THREE.Color('#fff4fd'),
    ];

    this.positions = new Float32Array(this.max * 3);
    this.colors = new Float32Array(this.max * 3);
    this.sizes = new Float32Array(this.max);
    this.lives = new Float32Array(this.max);
    this.alphas = new Float32Array(this.max);
    this.velocities = new Float32Array(this.max * 3);
    this.durations = new Float32Array(this.max);
    this.maxLives = new Float32Array(this.max);
    this.baseSizes = new Float32Array(this.max);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geometry.setAttribute('aLife', new THREE.BufferAttribute(this.lives, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uSizeScale: { value: this.sizeScale },
        uTex: { value: dotTexture() },
      },
      vertexShader: particleVertexShader,
      fragmentShader: particleFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.group.add(this.points);
    this.geometry = geometry;

    this.rings = [];
    this.groundRings = [];
    this.flashes = [];

    this.ringGeometry = new THREE.RingGeometry(0.986, 1, 160);
    this.glowTexture = glowTexture();

    for (let i = 0; i < MAX_FLASHES; i += 1) {
      const material = new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const flash = new THREE.Sprite(material);
      flash.visible = false;
      flash.userData = { age: 0, duration: 0, size: 1 };
      this.group.add(flash);
      this.flashes.push(flash);
    }
    this.flashCursor = 0;
    this.ringPool = [];
    this.ringCursor = 0;
  }

  setProjection(heightPx, pixelRatio, fovDeg) {
    this.sizeScale = (heightPx * pixelRatio) / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg / 2)));
    this.material.uniforms.uSizeScale.value = this.sizeScale;
  }

  setTheme(theme) {
    this.palette = [
      new THREE.Color(theme.accent),
      new THREE.Color(theme.spark),
      new THREE.Color(theme.star || '#fff4fd'),
      new THREE.Color(theme.baubleA),
    ];
  }

  colorsFor(colors) {
    if (!colors || !colors.length) return this.palette;
    return colors.map((c) => (c instanceof THREE.Color ? c : new THREE.Color(c)));
  }

  acquireParticle() {
    const index = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    return index;
  }

  spawnParticle({ position, velocity, duration, size, color }) {
    const i = this.acquireParticle();
    const idx = i * 3;
    this.positions[idx] = position.x;
    this.positions[idx + 1] = position.y;
    this.positions[idx + 2] = position.z;
    this.velocities[idx] = velocity.x;
    this.velocities[idx + 1] = velocity.y;
    this.velocities[idx + 2] = velocity.z;
    this.colors[idx] = color.r;
    this.colors[idx + 1] = color.g;
    this.colors[idx + 2] = color.b;
    this.baseSizes[i] = size;
    this.sizes[i] = size;
    this.durations[i] = duration;
    this.maxLives[i] = duration;
    this.lives[i] = 1;
    this.alphas[i] = 1;
  }

  /** A radial firework-like bloom. */
  burst(origin, {
    count = 700,
    speed = 5.5,
    size = 0.065,
    life = 2.0,
    gravity = 1.35,
    upBias = 0.25,
    colors = null,
    ring = true,
  } = {}) {
    const palette = this.colorsFor(colors);
    for (let i = 0; i < count; i += 1) {
      const dir = randomDirection();
      const energy = speed * (0.18 + 0.82 * Math.pow(Math.random(), 0.55));
      const spread = 0.75 + Math.random() * 0.5;
      const position = new THREE.Vector3(
        origin.x + dir.x * Math.random() * 0.16,
        origin.y + dir.y * Math.random() * 0.16,
        origin.z + dir.z * Math.random() * 0.16,
      );
      const velocity = new THREE.Vector3(
        dir.x * energy * spread,
        dir.y * energy * spread + upBias * speed * 0.18,
        dir.z * energy * spread,
      );
      this.spawnParticle({
        position,
        velocity,
        duration: life * (0.55 + Math.random() * 0.7),
        size: size * (0.45 + Math.random() * 1.2),
        color: palette[Math.floor(Math.random() * palette.length)],
      });
      // Gravity is encoded in the per-frame update below via the velocity.
      if (gravity) velocity.y -= gravity * 0.05;
    }

    if (ring) {
      this.ring(origin, {
        color: palette[0],
        maxRadius: Math.max(2.5, speed * 0.9),
        duration: Math.max(0.65, life * 0.55),
        opacity: 0.42,
      });
    }
    this.flash(origin, {
      color: palette[Math.min(1, palette.length - 1)],
      size: Math.max(1.4, speed * 0.45),
      duration: Math.min(0.8, life * 0.4),
    });
  }

  /** Vertical fountain used when the trunk and the first foliage appear. */
  rise(origin, {
    count = 560,
    radius = 1.0,
    height = 3.2,
    speed = 2.6,
    size = 0.045,
    life = 2.0,
    colors = null,
    ring = false,
  } = {}) {
    const palette = this.colorsFor(colors);
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius;
      const position = new THREE.Vector3(
        origin.x + Math.cos(angle) * r,
        origin.y + Math.random() * 0.12,
        origin.z + Math.sin(angle) * r * 0.8,
      );
      const tangential = (Math.random() - 0.5) * 1.4;
      const velocity = new THREE.Vector3(
        Math.cos(angle + Math.PI / 2) * tangential,
        height * (0.45 + Math.random() * 0.9),
        Math.sin(angle + Math.PI / 2) * tangential,
      );
      this.spawnParticle({
        position,
        velocity,
        duration: life * (0.6 + Math.random() * 0.65),
        size: size * (0.5 + Math.random() * 1.15),
        color: palette[Math.floor(Math.random() * palette.length)],
      });
      velocity.y -= 0.2;
    }

    if (ring) {
      this.ring(origin, {
        color: palette[0],
        maxRadius: Math.max(2.2, radius * 3.4),
        duration: 1.1,
        opacity: 0.34,
      });
    }
  }

  /** A swirling inward vortex: used when the photos arrive and on pinch. */
  warp(origin, {
    count = 900,
    radius = 5.0,
    speed = 4.2,
    size = 0.038,
    life = 1.8,
    colors = null,
    ring = true,
  } = {}) {
    const palette = this.colorsFor(colors);
    for (let i = 0; i < count; i += 1) {
      const dir = randomDirection();
      const r = radius * (0.72 + Math.random() * 0.45);
      const position = new THREE.Vector3(
        origin.x + dir.x * r,
        origin.y + dir.y * r * 0.72,
        origin.z + dir.z * r,
      );
      const radial = new THREE.Vector3(origin.x - position.x, origin.y - position.y, origin.z - position.z).normalize();
      const tangent = new THREE.Vector3(-radial.z, 0.25, radial.x).normalize();
      const s = speed * (0.4 + Math.random() * 0.8);
      const velocity = radial.multiplyScalar(s).addScaledVector(tangent, s * (0.35 + Math.random() * 0.55));
      this.spawnParticle({
        position,
        velocity,
        duration: life * (0.55 + Math.random() * 0.7),
        size: size * (0.5 + Math.random() * 1.1),
        color: palette[Math.floor(Math.random() * palette.length)],
      });
    }

    if (ring) {
      this.ring(origin, {
        color: palette[0],
        maxRadius: radius * 0.95,
        duration: 1.35,
        opacity: 0.32,
      });
    }
  }

  /** A descending curtain of sparks. */
  shower(origin, {
    count = 420,
    radius = 3.2,
    speed = 1.2,
    size = 0.045,
    life = 2.2,
    colors = null,
  } = {}) {
    const palette = this.colorsFor(colors);
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius;
      const position = new THREE.Vector3(
        origin.x + Math.cos(angle) * r,
        origin.y + 1.5 + Math.random() * 3.4,
        origin.z + Math.sin(angle) * r,
      );
      this.spawnParticle({
        position,
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * speed,
          -speed * (0.5 + Math.random()),
          (Math.random() - 0.5) * speed,
        ),
        duration: life * (0.6 + Math.random() * 0.7),
        size: size * (0.5 + Math.random()),
        color: palette[Math.floor(Math.random() * palette.length)],
      });
    }
  }

  ring(origin, {
    color = null,
    maxRadius = 4,
    duration = 1.0,
    opacity = 0.4,
    delay = 0,
  } = {}) {
    let mesh = this.ringPool[this.ringCursor];
    if (!mesh) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      mesh = new THREE.Mesh(this.ringGeometry, material);
      this.ringPool.push(mesh);
      this.group.add(mesh);
    }
    this.ringCursor = (this.ringCursor + 1) % MAX_RINGS;

    const c = color instanceof THREE.Color ? color : new THREE.Color(color || this.palette[0]);
    mesh.visible = false;
    mesh.position.copy(origin);
    mesh.scale.setScalar(0.01);
    mesh.material.color.copy(c);
    mesh.material.opacity = 0;
    mesh.userData = {
      age: -delay,
      duration,
      maxRadius,
      opacity,
    };
    this.rings.push(mesh);
  }

  /** A horizontal ripple that hugs the point-cloud floor. */
  groundRipple(origin, {
    color = null,
    maxRadius = 4,
    duration = 1.4,
    opacity = 0.35,
  } = {}) {
    const material = new THREE.MeshBasicMaterial({
      color: color instanceof THREE.Color ? color : new THREE.Color(color || this.palette[1]),
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(this.ringGeometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(origin);
    mesh.position.y += 0.02;
    mesh.scale.setScalar(0.01);
    mesh.userData = { age: 0, duration, maxRadius, opacity };
    this.group.add(mesh);
    this.groundRings.push(mesh);
    return mesh;
  }

  flash(origin, { color = null, size = 2, duration = 0.6 } = {}) {
    const sprite = this.flashes[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % MAX_FLASHES;
    const c = color instanceof THREE.Color ? color : new THREE.Color(color || this.palette[0]);
    sprite.visible = true;
    sprite.material.color.copy(c);
    sprite.material.opacity = 0.7;
    sprite.position.copy(origin);
    sprite.scale.setScalar(0.01);
    sprite.userData = { age: 0, duration, size };
  }

  update(dt, camera) {
    this.time += dt;

    let alive = 0;
    for (let i = 0; i < this.max; i += 1) {
      if (this.lives[i] <= 0) continue;
      this.lives[i] -= dt / this.durations[i];
      if (this.lives[i] <= 0) {
        this.lives[i] = 0;
        this.sizes[i] = 0;
        continue;
      }
      const idx = i * 3;
      this.positions[idx] += this.velocities[idx] * dt;
      this.positions[idx + 1] += this.velocities[idx + 1] * dt;
      this.positions[idx + 2] += this.velocities[idx + 2] * dt;
      this.velocities[idx + 1] -= 0.9 * dt;
      const drag = Math.exp(-0.45 * dt);
      this.velocities[idx] *= drag;
      this.velocities[idx + 1] *= drag;
      this.velocities[idx + 2] *= drag;
      this.sizes[i] = this.baseSizes[i] * (0.45 + 0.55 * this.lives[i]);
      alive += 1;
    }

    const hadParticles = this.particlesActive;
    this.particlesActive = alive > 0;
    if (this.particlesActive || hadParticles) {
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.attributes.color.needsUpdate = true;
      this.geometry.attributes.aLife.needsUpdate = true;
      this.geometry.attributes.aSize.needsUpdate = true;
    }

    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const ring = this.rings[i];
      ring.userData.age += dt;
      if (ring.userData.age < 0) continue;
      const progress = Math.min(1, ring.userData.age / ring.userData.duration);
      if (progress >= 1) {
        ring.visible = false;
        this.rings.splice(i, 1);
        continue;
      }
      ring.visible = true;
      ring.quaternion.copy(camera.quaternion);
      const eased = 1 - Math.pow(1 - progress, 3);
      ring.scale.setScalar(Math.max(0.01, ring.userData.maxRadius * eased));
      ring.material.opacity = ring.userData.opacity * (1 - eased);
    }

    for (let i = this.groundRings.length - 1; i >= 0; i -= 1) {
      const ring = this.groundRings[i];
      ring.userData.age += dt;
      const progress = Math.min(1, ring.userData.age / ring.userData.duration);
      if (progress >= 1) {
        this.group.remove(ring);
        ring.material.dispose();
        this.groundRings.splice(i, 1);
        continue;
      }
      const eased = 1 - Math.pow(1 - progress, 3);
      ring.scale.setScalar(Math.max(0.01, ring.userData.maxRadius * eased));
      ring.material.opacity = ring.userData.opacity * (1 - eased);
    }

    for (const flash of this.flashes) {
      if (!flash.visible) continue;
      flash.userData.age += dt;
      const progress = Math.min(1, flash.userData.age / flash.userData.duration);
      flash.scale.setScalar(flash.userData.size * (0.45 + progress * 1.6));
      flash.material.opacity = Math.max(0, 0.7 * (1 - progress));
      if (progress >= 1) flash.visible = false;
    }
  }

  clear() {
    this.lives.fill(0);
    this.sizes.fill(0);
    this.particlesActive = false;
    this.geometry.attributes.aLife.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    for (const ring of this.rings) ring.visible = false;
    this.rings.length = 0;
    for (const ring of this.groundRings) {
      this.group.remove(ring);
      ring.material.dispose();
    }
    this.groundRings.length = 0;
    for (const flash of this.flashes) flash.visible = false;
  }
}
