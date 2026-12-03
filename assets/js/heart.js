import * as THREE from 'three';
import { dotTexture } from './textures.js';

const vertexShader = /* glsl */`
  uniform float uTime;
  uniform float uFall;
  uniform float uExplode;
  uniform float uOpacity;
  uniform float uSizeScale;
  uniform vec3 uColorA;
  uniform vec3 uColorB;

  attribute float aDelay;
  attribute float aSize;
  attribute float aSeed;
  attribute float aSpin;
  attribute vec3 aDir;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    // The heart falls as one cohesive block of stardust, not a long waterfall.
    float travel = clamp(uFall * 1.18 - aDelay * 0.12, 0.0, 1.0);
    // Gravity-style acceleration, then an immediate burst on contact.
    float e = travel * travel;

    vec3 p = position;
    p.y += (1.0 - e) * (6.0 + aSeed * 0.3);
    p.x += (1.0 - e) * (aSeed - 0.5) * 0.18;
    p.z += (1.0 - e) * (aSpin - 0.5) * 0.24;
    p.y += sin(uTime * 3.2 + aSeed * 6.2831) * 0.016 * e;

    // The moment the block lands it bursts open into fine stardust.
    float burst = uExplode * uExplode;
    p += aDir * burst * (1.1 + aSeed * 4.4);
    p.x += sin(aSeed * 19.0 + uTime * 3.0) * burst * 0.38;
    p.y += (aSeed - 0.45) * burst * 1.2;

    float fade = 1.0 - smoothstep(0.35, 1.0, uExplode);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    gl_PointSize = clamp(aSize * (1.0 + burst * 1.4) * uSizeScale / max(-mv.z, 0.1), 0.5, 42.0);

    float twinkle = 0.6 + 0.4 * sin(uTime * 2.2 + aSeed * 31.0);
    vColor = mix(uColorA, uColorB, aSeed) * (0.85 + 0.45 * twinkle);
    vAlpha = uOpacity * travel * (0.4 + 0.6 * twinkle) * fade;
  }
`;

const fragmentShader = /* glsl */`
  uniform sampler2D uTex;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float a = texture2D(uTex, gl_PointCoord).a;
    if (a < 0.008) discard;
    gl_FragColor = vec4(vColor, a * vAlpha);
  }
`;

export class HeartField {
  constructor(scene, theme, { particles = 6800 } = {}) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.position.y = -2.46;
    scene.add(this.group);
    this.group.visible = false;

    this.time = 0;
    this.fall = 0;
    this.falling = false;
    this.fallSpeed = 0.55;
    this.opacity = 0;
    this.opacityTarget = 0;
    this.dissolve = 0;
    this.dissolving = false;
    this.exploding = false;
    this.explodeLevel = 0;
    this.sizeScale = 2000;

    this.colors = {
      a: new THREE.Color(theme.high),
      b: new THREE.Color(theme.star),
    };
    this.target = { a: new THREE.Color(theme.high), b: new THREE.Color(theme.star) };

    this.build(particles);
  }

  build(count) {
    const geometry = new THREE.BufferGeometry();
    const position = new Float32Array(count * 3);
    const delay = new Float32Array(count);
    const size = new Float32Array(count);
    const seed = new Float32Array(count);
    const spin = new Float32Array(count);
    const direction = new Float32Array(count * 3);

    for (let i = 0; i < count; i += 1) {
      // rejection-sample the implicit heart, so the fill has no centre seam
      let x = 0;
      let y = 0;
      for (let attempt = 0; attempt < 40; attempt += 1) {
        x = (Math.random() * 2 - 1) * 1.32;
        y = (Math.random() * 2 - 1) * 1.25;
        const inside = Math.pow(x * x + y * y - 1, 3) - x * x * y * y * y;
        if (inside < 0) break;
      }

      // A small heart, roughly half the old presence.
      const scale = 0.245;
      position[i * 3] = x * scale + (Math.random() - 0.5) * 0.018;
      position[i * 3 + 1] = (y + 0.08) * scale + (Math.random() - 0.5) * 0.018;
      position[i * 3 + 2] = (Math.random() - 0.5) * 0.15;

      delay[i] = Math.random() * 0.12;
      size[i] = 0.0065 + Math.random() * 0.014;
      seed[i] = Math.random();
      spin[i] = Math.random();

      const dx = position[i * 3] || 0.001;
      const dy = position[i * 3 + 1] || 0.001;
      const dz = (Math.random() - 0.5) * 0.75;
      const len = Math.hypot(dx, dy, dz) || 1;
      direction[i * 3] = dx / len;
      direction[i * 3 + 1] = dy / len;
      direction[i * 3 + 2] = dz / len;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('aDelay', new THREE.BufferAttribute(delay, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geometry.setAttribute('aSpin', new THREE.BufferAttribute(spin, 1));
    geometry.setAttribute('aDir', new THREE.BufferAttribute(direction, 3));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFall: { value: 0 },
        uExplode: { value: 0 },
        uOpacity: { value: 0 },
        uSizeScale: { value: this.sizeScale },
        uColorA: { value: this.colors.a.clone() },
        uColorB: { value: this.colors.b.clone() },
        uTex: { value: dotTexture() },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.group.add(this.points);
  }

  setProjection(heightPx, pixelRatio, fovDeg) {
    this.sizeScale = (heightPx * pixelRatio) / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg / 2)));
    this.material.uniforms.uSizeScale.value = this.sizeScale;
  }

  setTheme(theme) {
    // A small rose-gold heart reads better against the green tree than a
    // tinted copy of the theme.
    this.target.a.set('#ff9fce');
    this.target.b.set('#ffe4b0');
  }

  /** The heart starts pouring down from above. */
  beginFall(speed = 0.55) {
    this.group.visible = true;
    this.group.scale.setScalar(1);
    this.fall = 0;
    this.falling = true;
    this.dissolving = false;
    this.dissolve = 0;
    this.exploding = false;
    this.explodeLevel = 0;
    this.fallSpeed = speed;
    this.opacity = 0.001;
    this.opacityTarget = 1;
  }

  landNow() {
    this.fall = 1;
    this.falling = false;
  }

  /** Shatter the little heart into a bright cloud. */
  explode() {
    this.fall = 1;
    this.falling = false;
    this.exploding = true;
    this.dissolving = false;
    this.explodeLevel = 0;
    this.opacityTarget = 1;
  }

  /** Backwards-compatible fade for debug or quick resets. */
  fadeOut() {
    this.opacityTarget = 0;
    this.dissolving = true;
  }

  setFallSpeed(speed) {
    this.fallSpeed = speed;
  }

  reset() {
    this.group.visible = false;
    this.group.scale.setScalar(1);
    this.fall = 0;
    this.falling = false;
    this.dissolving = false;
    this.dissolve = 0;
    this.exploding = false;
    this.explodeLevel = 0;
    this.opacity = 0;
    this.opacityTarget = 0;
    this.material.uniforms.uExplode.value = 0;
  }

  update(dt) {
    this.time += dt;
    const time = this.time;

    if (this.falling && this.fall < 1) {
      this.fall = Math.min(1, this.fall + dt * this.fallSpeed);
    }

    if (this.exploding) {
      this.explodeLevel = Math.min(1, this.explodeLevel + dt * 1.15);
      if (this.explodeLevel >= 1) {
        this.group.visible = false;
        this.exploding = false;
      }
    }

    const target = this.opacityTarget;
    const speed = target > this.opacity ? 3.2 : 6.2;
    this.opacity += (target - this.opacity) * (1 - Math.exp(-speed * dt));
    if (this.dissolving) {
      this.dissolve = Math.min(1, this.dissolve + dt * 0.9);
      this.group.scale.setScalar(1 - 0.22 * this.dissolve);
    }
    if (this.opacity < 0.002 && target === 0) this.group.visible = false;

    this.material.uniforms.uTime.value = time;
    this.material.uniforms.uFall.value = this.fall;
    this.material.uniforms.uExplode.value = this.explodeLevel;
    this.material.uniforms.uOpacity.value = this.opacity;

    const k = 1 - Math.exp(-2.0 * dt);
    this.colors.a.lerp(this.target.a, k);
    this.colors.b.lerp(this.target.b, k);
    this.material.uniforms.uColorA.value.copy(this.colors.a);
    this.material.uniforms.uColorB.value.copy(this.colors.b);

    this.group.rotation.y = Math.sin(time * 0.3) * 0.12;
    this.group.position.y = -2.46 + Math.sin(time * 0.6) * 0.006;
  }
}
