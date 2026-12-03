import * as THREE from 'three';
import { dotTexture, glowTexture } from './textures.js';

const groundVertexShader = /* glsl */`
  uniform float uTime;
  uniform float uSizeScale;
  uniform vec3 uColor;

  attribute float aSize;
  attribute float aSeed;
  attribute float aAlpha;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    p.y += sin(uTime * 0.55 + aSeed * 6.2831 + p.x * 0.35) * 0.035;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    gl_PointSize = clamp(aSize * uSizeScale / max(-mv.z, 0.1), 0.4, 9.0);
    float twinkle = 0.5 + 0.5 * sin(uTime * 1.5 + aSeed * 37.0);
    vColor = uColor * (1.05 + 1.3 * twinkle);
    vAlpha = aAlpha * (0.4 + 0.6 * twinkle);
  }
`;

const groundFragmentShader = /* glsl */`
  uniform sampler2D uTex;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float a = texture2D(uTex, gl_PointCoord).a;
    gl_FragColor = vec4(vColor, a * vAlpha);
  }
`;

const GIFT_LAYOUT = [
  { angle: 0.18, radius: 2.25, w: 0.44, h: 0.36, d: 0.38 },
  { angle: 2.95, radius: 2.35, w: 0.32, h: 0.3, d: 0.3 },
  { angle: 3.35, radius: 1.95, w: 0.5, h: 0.42, d: 0.4 },
  { angle: 5.95, radius: 2.45, w: 0.3, h: 0.26, d: 0.3 },
  { angle: 6.0, radius: 1.85, w: 0.36, h: 0.32, d: 0.34 },
];

/** Snow drifts: flat, soft patches lying on the ground plane. */
const DRIFT_LAYOUT = [
  { angle: 0.4, radius: 2.3, w: 1.9, h: 0.8, opacity: 0.34 },
  { angle: 2.2, radius: 2.5, w: 2.2, h: 0.9, opacity: 0.3 },
  { angle: 3.9, radius: 2.2, w: 1.7, h: 0.75, opacity: 0.32 },
  { angle: 5.2, radius: 2.6, w: 2.0, h: 0.85, opacity: 0.28 },
];

/** Four-point star glint, drawn once and reused by every bright star. */
function starGlintTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;
  const gradient = ctx.createRadialGradient(c, c, 0, c, c, c);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.18, 'rgba(255, 250, 235, 0.6)');
  gradient.addColorStop(0.42, 'rgba(255, 245, 220, 0.12)');
  gradient.addColorStop(1, 'rgba(255, 240, 210, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  // the two spikes
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.fillRect(c - 1, 0, 2, size);
  ctx.fillRect(0, c - 1, size, 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

export class Environment {
  constructor(scene, theme, { quality = 'high' } = {}) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);

    this.time = 0;
    this.quality = quality;
    this.sizeScale = 2000;

    this.colors = {
      nebulaA: new THREE.Color(theme.nebulaA),
      nebulaB: new THREE.Color(theme.nebulaB),
      ground: new THREE.Color(theme.ground),
      accent: new THREE.Color(theme.accent),
    };
    this.target = {
      nebulaA: new THREE.Color(theme.nebulaA),
      nebulaB: new THREE.Color(theme.nebulaB),
      ground: new THREE.Color(theme.ground),
      accent: new THREE.Color(theme.accent),
    };

    this.buildStars();
    this.buildNebula();
    this.buildGround();
    this.buildStage(theme);
    this.buildGifts(theme);
    this.buildDecor();
  }

  buildStars() {
    const count = this.quality === 'high' ? 1500 : 700;
    const geometry = new THREE.BufferGeometry();
    const position = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const base = new THREE.Color();

    for (let i = 0; i < count; i += 1) {
      const radius = 38 + Math.random() * 45;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      position[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
      position[i * 3 + 1] = Math.cos(phi) * radius * 0.8;
      position[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius;

      const tint = Math.random();
      base.setRGB(1, 1, 1);
      if (tint > 0.86) base.set('#ffd9b0');
      else if (tint > 0.72) base.set('#ffc4e4');
      else if (tint > 0.6) base.set('#cfe0ff');
      const brightness = 0.25 + Math.random() * 0.75;
      colors[i * 3] = base.r * brightness;
      colors[i * 3 + 1] = base.g * brightness;
      colors[i * 3 + 2] = base.b * brightness;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
      size: 0.085,
      map: dotTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });

    this.stars = new THREE.Points(geometry, material);
    this.group.add(this.stars);
  }

  buildNebula() {
    const makeSprite = (color, scale, x, y, z, opacity) => {
      const material = new THREE.SpriteMaterial({
        map: glowTexture(),
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
      });
      const sprite = new THREE.Sprite(material);
      sprite.position.set(x, y, z);
      sprite.scale.set(scale, scale, 1);
      this.group.add(sprite);
      return sprite;
    };

    this.nebulaA = makeSprite(this.colors.nebulaA, 42, -2, 3.5, -20, 0.26);
    this.nebulaB = makeSprite(this.colors.nebulaB, 34, 7, -1.5, -16, 0.22);


    this.nebulaA.material.rotation = 0.4;
    this.nebulaB.material.rotation = -0.8;
  }

  buildGround() {
    const isHigh = this.quality === 'high';
    const spacing = 0.4;
    const xMin = -20;
    const xMax = 20;
    const zMin = -24;
    const zMax = 9;
    const cols = Math.floor((xMax - xMin) / spacing);
    const rows = Math.floor((zMax - zMin) / spacing);
    const count = cols * rows;

    const position = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const seed = new Float32Array(count);
    const alpha = new Float32Array(count);

    let i = 0;
    for (let ix = 0; ix < cols; ix += 1) {
      for (let iz = 0; iz < rows; iz += 1) {
        const x = xMin + ix * spacing + (Math.random() - 0.5) * 0.04;
        const z = zMin + iz * spacing + (Math.random() - 0.5) * 0.04;
        position[i * 3] = x;
        position[i * 3 + 1] = -2.96;
        position[i * 3 + 2] = z;

        size[i] = (0.022 + Math.random() * 0.016) * (isHigh ? 1 : 1.25);
        seed[i] = Math.random();

        const distance = Math.hypot(x * 0.75, z * 0.85);
        const fade = THREE.MathUtils.clamp(1.25 - distance / 28, 0, 1);
        alpha[i] = fade * (0.18 + Math.random() * 0.5);
        i += 1;
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));

    this.groundMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSizeScale: { value: this.sizeScale },
        uColor: { value: this.colors.ground.clone() },
        uTex: { value: dotTexture() },
      },
      vertexShader: groundVertexShader,
      fragmentShader: groundFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.ground = new THREE.Points(geometry, this.groundMaterial);
    this.ground.frustumCulled = false;
    this.group.add(this.ground);
  }

  buildStage(theme) {
    const glowMaterial = new THREE.MeshBasicMaterial({
      map: glowTexture(),
      color: theme.accent,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), glowMaterial);
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = -2.95;
    this.group.add(glow);
    this.floorGlow = glow;

    const ringMaterial = new THREE.MeshBasicMaterial({
      color: theme.accent,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.52, 2.56, 160), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -2.93;
    this.group.add(ring);
    this.ring = ring;

    const outerRingMaterial = ringMaterial.clone();
    outerRingMaterial.opacity = 0.07;
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(3.25, 3.27, 160), outerRingMaterial);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = -2.93;
    this.group.add(outerRing);
    this.outerRing = outerRing;
  }

  buildGifts(theme) {
    const giftGroup = new THREE.Group();
    const palette = theme.gifts;

    GIFT_LAYOUT.forEach((layout, index) => {
      const color = palette[index % palette.length];
      const box = new THREE.Group();
      const geometry = new THREE.BoxGeometry(layout.w, layout.h, layout.d);
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry),
        new THREE.LineBasicMaterial({
          color,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      box.add(edges);

      const fill = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.07,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      box.add(fill);

      const ribbonMaterial = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const ribbonA = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(layout.w * 1.005, layout.h * 1.005, layout.d * 0.16)),
        ribbonMaterial,
      );
      const ribbonB = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(layout.w * 0.16, layout.h * 1.005, layout.d * 1.005)),
        ribbonMaterial,
      );
      box.add(ribbonA, ribbonB);

      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(),
        color,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }));
      halo.scale.set(layout.w * 2.6, layout.w * 2.6, 1);
      halo.position.y = layout.h * 0.15;
      box.add(halo);

      const underglow = new THREE.Mesh(
        new THREE.PlaneGeometry(layout.w * 3.2, layout.d * 3.2),
        new THREE.MeshBasicMaterial({
          map: glowTexture(),
          color,
          transparent: true,
          opacity: 0.3,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      underglow.rotation.x = -Math.PI / 2;
      underglow.position.y = -layout.h / 2 + 0.02;
      box.add(underglow);

      box.position.set(
        Math.cos(layout.angle) * layout.radius,
        -2.93 + layout.h / 2,
        Math.sin(layout.angle) * layout.radius,
      );
      box.rotation.y = layout.angle * 1.7 + index;
      giftGroup.add(box);
    });

    this.gifts = giftGroup;
    this.group.add(giftGroup);
    this.stageVisible = true;
  }

  /**
   * Christmas props in the open sky behind the tree: wireframe presents and
   * reindeer drawn as point constellations. Everything is line/point based so
   * it sits in the same visual language as the tree, instead of pixel art
   * pasted on the ground.
   */
  /**
   * Sky and ground atmosphere, all made of points and light.
   */
  /**
   * Sky and ground atmosphere:
   *   - a distant lit pine forest along the horizon
   *   - a brighter second layer of stars with a few glints
   *   - ice sparkle spreading out from the tree base
   *   - the odd shooting star
   * Everything is points/lines, so it stays in the same visual language as
   * the tree and never competes with it.
   */
  buildDecor() {
    this.decor = new THREE.Group();
    this.group.add(this.decor);
    this.meteors = [];

    this.buildPineForest();
    this.buildBrightStars();
    this.buildIceSparkle();
    this.buildMeteors();

    // Snow drifts: soft white patches on the ground.
    const driftTexture = glowTexture();
    for (const drift of DRIFT_LAYOUT) {
      const driftMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(drift.w, drift.h),
        new THREE.MeshBasicMaterial({
          map: driftTexture,
          color: '#eef6ff',
          transparent: true,
          opacity: drift.opacity,
          depthWrite: false,
        }),
      );
      driftMesh.rotation.x = -Math.PI / 2;
      driftMesh.rotation.z = drift.angle;
      driftMesh.position.set(
        Math.cos(drift.angle) * drift.radius,
        -2.91,
        Math.sin(drift.angle) * drift.radius,
      );
      this.decor.add(driftMesh);
    }

    this.decor.visible = this.stageVisible !== false;
  }

  /**
   * A distant forest of snow-dusted pines: dots packed inside narrow
   * triangles, brighter at the tips, dimmer with depth. Three layers give
   * the horizon some depth without introducing any "object" shapes.
   */
  buildPineForest() {
    const layers = [
      { z: -16, pines: 10, spreadX: 18, hMin: 1.9, hMax: 3.2, dots: 150, size: 0.1, opacity: 0.75, ridge: 0.0 },
      { z: -28, pines: 14, spreadX: 30, hMin: 2.8, hMax: 4.8, dots: 110, size: 0.14, opacity: 0.5, ridge: 0.5 },
      { z: -42, pines: 16, spreadX: 44, hMin: 4.0, hMax: 7.0, dots: 80, size: 0.19, opacity: 0.34, ridge: 1.1 },
    ];

    this.pineLayers = [];
    this.forest = new THREE.Group();
    this.forest.name = 'pine-forest';
    this.decor.add(this.forest);

    const base = new THREE.Color();
    const tip = new THREE.Color('#eaf6ff');

    for (const layer of layers) {
      const total = layer.pines * layer.dots;
      const positions = new Float32Array(total * 3);
      const colors = new Float32Array(total * 3);
      let i = 0;

      for (let p = 0; p < layer.pines; p += 1) {
        let x = (Math.random() - 0.5) * layer.spreadX;
        // Keep the tree's own column clear.
        if (Math.abs(x) < 2.0 && layer.z > -20) x += Math.sign(x || 1) * 2.6;
        const z = layer.z + (Math.random() - 0.5) * 4;
        const h = layer.hMin + Math.random() * (layer.hMax - layer.hMin);
        const halfW = h * 0.3;
        const groundY = -2.94 + layer.ridge;

        for (let d = 0; d < layer.dots; d += 1) {
          // t = 0 at the base, 1 at the tip; the cone narrows as it rises.
          const t = Math.pow(Math.random(), 0.75);
          const spread = (1 - t) * halfW;
          positions[i * 3] = x + (Math.random() * 2 - 1) * spread;
          positions[i * 3 + 1] = groundY + t * h;
          positions[i * 3 + 2] = z + (Math.random() - 0.5) * 0.4;

          base.copy(this.colors.ground).lerp(tip, 0.45 + t * 0.5);
          const brightness = 0.55 + Math.random() * 0.45;
          colors[i * 3] = base.r * brightness;
          colors[i * 3 + 1] = base.g * brightness;
          colors[i * 3 + 2] = base.b * brightness;
          i += 1;
        }
      }

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const points = new THREE.Points(geometry, new THREE.PointsMaterial({
        size: layer.size,
        map: dotTexture(),
        vertexColors: true,
        transparent: true,
        opacity: layer.opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      }));
      points.frustumCulled = false;
      this.forest.add(points);
      this.pineLayers.push({ points, layer });
    }
  }

  /** A sparse layer of bigger, brighter stars with a few four-point glints. */
  buildBrightStars() {
    const count = this.quality === 'high' ? 90 : 50;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color();

    for (let i = 0; i < count; i += 1) {
      const radius = 42 + Math.random() * 40;
      const theta = Math.random() * Math.PI * 2;
      // Bias the bright stars above the horizon.
      const phi = Math.acos(Math.random() * 1.1 - 0.1);
      positions[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
      positions[i * 3 + 1] = Math.cos(phi) * radius * 0.85 + 2;
      positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius;

      const tint = Math.random();
      if (tint > 0.8) color.set('#ffe6c2');
      else if (tint > 0.62) color.set('#d9e8ff');
      else color.setRGB(1, 1, 1);
      const brightness = 0.7 + Math.random() * 0.3;
      colors[i * 3] = color.r * brightness;
      colors[i * 3 + 1] = color.g * brightness;
      colors[i * 3 + 2] = color.b * brightness;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    this.brightStars = new THREE.Points(geometry, new THREE.PointsMaterial({
      size: 0.16,
      map: dotTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }));
    this.decor.add(this.brightStars);

    // A handful of cross-shaped glints, the kind bright stars have on film.
    this.glints = new THREE.Group();
    const glintTexture = starGlintTexture();
    for (let i = 0; i < 7; i += 1) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glintTexture,
        color: i % 3 === 0 ? '#ffe9c4' : '#e8f3ff',
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }));
      const scale = 0.7 + Math.random() * 1.1;
      sprite.scale.set(scale, scale, 1);
      const side = i % 2 === 0 ? -1 : 1;
      sprite.position.set(
        side * (7 + Math.random() * 14),
        1 + Math.random() * 10,
        -22 - Math.random() * 16,
      );
      sprite.userData.phase = Math.random() * Math.PI * 2;
      sprite.userData.base = scale;
      this.glints.add(sprite);
    }
    this.decor.add(this.glints);
  }

  /** Ice sparkle on the snow, spreading outward from the tree base. */
  buildIceSparkle() {
    const count = this.quality === 'high' ? 700 : 340;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const seeds = new Float32Array(count);
    const alphas = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      // Annulus: nothing inside the tree, thinning out at the far edge.
      const angle = Math.random() * Math.PI * 2;
      const t = Math.pow(Math.random(), 0.55);
      const radius = 3.0 + t * 5.0;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = -2.92;
      positions[i * 3 + 2] = Math.sin(angle) * radius * 0.92;

      sizes[i] = 0.06 + Math.random() * 0.09;
      seeds[i] = Math.random();
      alphas[i] = (1 - t * 0.6) * (0.3 + Math.random() * 0.45);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

    this.iceMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSizeScale: { value: this.sizeScale },
        uColor: { value: new THREE.Color('#eaf8ff') },
        uTex: { value: dotTexture() },
      },
      vertexShader: groundVertexShader,
      fragmentShader: groundFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.iceSparkle = new THREE.Points(geometry, this.iceMaterial);
    this.iceSparkle.frustumCulled = false;
    this.decor.add(this.iceSparkle);
  }

  /** A small pool of reusable shooting stars. */
  buildMeteors() {
    for (let i = 0; i < 2; i += 1) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const material = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geometry, material);
      line.visible = false;
      this.decor.add(line);
      this.meteors.push({
        line,
        material,
        geometry,
        active: false,
        next: 4 + i * 7,
        life: 0,
        from: new THREE.Vector3(),
        to: new THREE.Vector3(),
      });
    }
  }

  /** Freeze the slow ambient drift (used while the photo booth is open). */
  setCalm(calm) {
    this.calm = Boolean(calm);
    if (!this.calm) this.calmAt = null;
  }

  setStageVisible(visible) {
    this.stageVisible = visible;
    this.gifts.visible = visible;
    this.ring.visible = visible;
    this.outerRing.visible = visible;
    if (this.decor) this.decor.visible = visible;
  }

  setProjection(heightPx, pixelRatio, fovDeg) {
    this.sizeScale = (heightPx * pixelRatio) / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg / 2)));
    this.groundMaterial.uniforms.uSizeScale.value = this.sizeScale;
  }

  setTheme(theme) {
    this.target.nebulaA.set(theme.nebulaA);
    this.target.nebulaB.set(theme.nebulaB);
    this.target.ground.set(theme.ground);
    this.target.accent.set(theme.accent);
  }

  update(dt) {
    this.time += dt;
    const time = this.time;
    // While calm the shader clock holds still, so no dot twinkles behind the
    // photo preview.
    if (this.calm && this.calmAt == null) this.calmAt = time;
    if (!this.calm) this.calmAt = null;
    const visualTime = this.calmAt == null ? time : this.calmAt;

    this.groundMaterial.uniforms.uTime.value = visualTime;
    if (!this.calm) {
      this.stars.rotation.y = time * 0.004;
      this.stars.rotation.x = Math.sin(time * 0.02) * 0.05;
    }

    const k = 1 - Math.exp(-2.2 * dt);
    for (const key of Object.keys(this.colors)) {
      this.colors[key].lerp(this.target[key], k);
    }

    this.nebulaA.material.color.copy(this.colors.nebulaA);
    this.nebulaB.material.color.copy(this.colors.nebulaB);
    this.groundMaterial.uniforms.uColor.value.copy(this.colors.ground);
    this.floorGlow.material.color.copy(this.colors.accent);
    this.ring.material.color.copy(this.colors.accent);
    this.outerRing.material.color.copy(this.colors.accent);

    // Forest: a whisper of breathing so it does not look like a static decal.
    // While calm (booth open) every slow drift is frozen: moving sub-pixel
    // dots behind the preview read as a twitch, and photos want a still sky.
    if (!this.calm) {
      if (this.pineLayers) {
        for (const { points, layer } of this.pineLayers) {
          points.material.opacity = layer.opacity * (0.94 + 0.06 * Math.sin(time * 0.5 + layer.z));
        }
      }
      if (this.brightStars) this.brightStars.rotation.y = time * 0.002;
      if (this.glints) {
        for (const sprite of this.glints.children) {
          const twinkle = 0.5 + 0.5 * Math.sin(time * 0.9 + sprite.userData.phase);
          sprite.material.opacity = 0.3 + twinkle * 0.4;
          // Opacity only: scaling the sprite made the glint pulse.
        }
      }
    }
    if (this.iceMaterial) {
      this.iceMaterial.uniforms.uTime.value = visualTime;
      this.iceMaterial.uniforms.uSizeScale.value = this.sizeScale;
    }

    // Shooting stars: a short streak crossing the upper sky every few seconds.
    if (this.calm) {
      for (const meteor of this.meteors) {
        if (meteor.active) {
          meteor.active = false;
          meteor.line.visible = false;
          meteor.material.opacity = 0;
          meteor.next = 3;
        }
      }
    }
    for (const meteor of this.meteors) {
      if (this.calm) continue;
      if (!meteor.active) {
        meteor.next -= dt;
        if (meteor.next <= 0) {
          const startX = (Math.random() - 0.5) * 34;
          const startY = 4 + Math.random() * 8;
          meteor.from.set(startX, startY, -26 - Math.random() * 12);
          meteor.to.set(startX + 12 + Math.random() * 8, startY - 5 - Math.random() * 3, meteor.from.z);
          meteor.life = 1;
          meteor.active = true;
          meteor.line.visible = true;
        }
        continue;
      }
      meteor.life -= dt * 1.1;
      if (meteor.life <= 0) {
        meteor.active = false;
        meteor.line.visible = false;
        meteor.material.opacity = 0;
        meteor.next = 7 + Math.random() * 9;
        continue;
      }
      const head = meteor.to.clone().lerp(meteor.from, meteor.life);
      const tail = head.clone().lerp(meteor.to, 0.22);
      const positions = meteor.geometry.attributes.position.array;
      positions[0] = head.x; positions[1] = head.y; positions[2] = head.z;
      positions[3] = tail.x; positions[4] = tail.y; positions[5] = tail.z;
      meteor.geometry.attributes.position.needsUpdate = true;
      meteor.material.opacity = Math.sin(meteor.life * Math.PI) * 0.55;
    }

    this.nebulaA.position.x = -2 + Math.sin(time * 0.05) * 0.8;
    this.nebulaB.position.y = -1.5 + Math.cos(time * 0.045) * 0.6;

    if (this.stageVisible) {
      this.ring.material.opacity = 0.2 + 0.07 * Math.sin(time * 0.9);
      this.outerRing.material.opacity = 0.06 + 0.03 * Math.sin(time * 0.7 + 1.3);
    }
  }
}
