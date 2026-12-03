import * as THREE from 'three';
import { dotTexture, starTexture, glowTexture } from './textures.js';

export const TREE_HEIGHT = 6.3;
export const TREE_BASE_Y = -2.9;
export const TREE_RADIUS = 3.3;
export const TREE_APEX_Y = TREE_BASE_Y + TREE_HEIGHT;
export const TRUNK_HEIGHT = 1.02;

const FOLIAGE_TOP = TREE_BASE_Y + TREE_HEIGHT * 0.84;
export const HANG_SLOTS = [
  { angle: 1.06, t: 0.21, side: -1 },
  { angle: 1.94, t: 0.24, side: 1 },
  { angle: 0.72, t: 0.29, side: -1 },
  { angle: 2.34, t: 0.31, side: 1 },
  { angle: 1.32, t: 0.33, side: -1 },
  { angle: 1.74, t: 0.37, side: 1 },
  { angle: 0.54, t: 0.41, side: -1 },
  { angle: 2.52, t: 0.43, side: 1 },
  { angle: 1.02, t: 0.46, side: -1 },
  { angle: 2.04, t: 0.48, side: 1 },
  { angle: 1.52, t: 0.51, side: 1 },
  { angle: 0.78, t: 0.54, side: -1 },
  { angle: 2.28, t: 0.56, side: 1 },
  { angle: 1.24, t: 0.59, side: -1 },
  { angle: 1.84, t: 0.61, side: 1 },
  { angle: 0.64, t: 0.64, side: -1 },
  { angle: 2.42, t: 0.66, side: 1 },
  { angle: 1.12, t: 0.69, side: -1 },
  { angle: 1.96, t: 0.71, side: 1 },
  { angle: 1.48, t: 0.75, side: -1 },
  { angle: 0.36, t: 0.26, side: -1 },
  { angle: 2.74, t: 0.28, side: 1 },
  { angle: 0.92, t: 0.17, side: -1 },
  { angle: 2.16, t: 0.19, side: 1 },
];

/**
 * Where a photo hangs on the tree: on the shell of the cone, mostly on its
 * two front flanks so the frames read like ornaments on the branches.
 */
export function placeHang(index) {
  const slot = HANG_SLOTS[index % HANG_SLOTS.length];
  const radius = TREE_RADIUS * Math.pow(1 - slot.t, 1.06) * 0.84;
  const x = Math.cos(slot.angle) * radius;
  const z = Math.sin(slot.angle) * radius;
  const y = TREE_BASE_Y + slot.t * TREE_HEIGHT - 0.02;
  return { slot, position: new THREE.Vector3(x, y, z), side: slot.side };
}

const bodyVertexShader = /* glsl */`
  uniform float uTime;
  uniform float uGrow;
  uniform float uGather;
  uniform float uBurst;
  uniform float uDisperse;
  uniform float uOpacity;
  uniform float uDust;
  uniform float uDustLevel;
  uniform float uTrunkReveal;
  uniform float uSizeScale;
  uniform vec3 uColorLow;
  uniform vec3 uColorHigh;
  uniform vec3 uColorSpark;
  uniform vec2 uHeightRange;

  attribute vec3 aCore;
  attribute vec3 aCloud;
  attribute vec3 aBend;   // dust: offset that settles the particle back onto its own shell
  attribute float aSize;
  attribute float aSeed;
  attribute float aMix;
  attribute float aSpark;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float growth = clamp((position.y - uHeightRange.x) / (uHeightRange.y - uHeightRange.x), 0.0, 1.0);
    // the frontier starts below the base, so growth 0 means "nothing yet"
    float growLine = mix(-0.12, 1.02, uGrow);
    // Everything below the rising frontier is already part of the tree.
    float revealed = 1.0 - smoothstep(growLine - 0.015, growLine + 0.1, growth);
    float visible = revealed * uOpacity;
    #ifdef DUST
    vec3 p = position + aBend * uDustLevel;
    visible = uOpacity;
    #else
    vec3 p = position;
    #endif

    p.xz *= 1.0 + 0.012 * sin(uTime * 0.6 + aSeed * 6.2831);
    p.y += 0.03 * sin(uTime * 0.9 + aSeed * 11.0);

    p = mix(p, aCore, uGather);

    vec3 cloud = aCloud;
    float angle = uTime * 0.18 * (0.35 + aSeed * 0.9) + aSeed * 6.2831;
    float c = cos(angle);
    float s = sin(angle);
    cloud.xz = mat2(c, -s, s, c) * cloud.xz;
    p = mix(p, cloud, uDisperse);

    vec3 dir = normalize(p - vec3(0.0, 0.15, 0.0) + vec3(0.0001));
    p += dir * uBurst * (0.35 + 0.75 * aSeed);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);

    if (visible < 0.004) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      vColor = vec3(0.0);
      return;
    }

    gl_Position = projectionMatrix * mv;

    float twinkle = 0.55 + 0.45 * sin(uTime * 2.1 + aSeed * 52.0);
    float size = aSize * (0.72 + 0.55 * twinkle);
    gl_PointSize = clamp(size * uSizeScale / max(-mv.z, 0.1), 0.5, 48.0);

    vec3 col = mix(uColorLow, uColorHigh, aMix);
    col = mix(col, uColorSpark, aSpark);
    vColor = col * (0.82 + 0.4 * twinkle);
    vAlpha = (0.42 + 0.48 * twinkle) * visible * mix(1.0, 0.55, uDust);
  }
`;

const garlandVertexShader = /* glsl */`
  uniform float uTime;
  uniform float uGrow;
  uniform float uDisperse;
  uniform float uSizeScale;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uColorC;
  uniform vec3 uColorD;

  attribute float aT;
  attribute float aStrand;
  attribute float aPick;
  attribute float aSize;
  attribute float aSeed;
  attribute vec3 aCloud;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float t = fract(aT + uTime * 0.012);
    float y = ${TREE_BASE_Y.toFixed(3)} + t * ${TREE_HEIGHT.toFixed(3)};
    float radius = ${(TREE_RADIUS * 1.055).toFixed(3)} * pow(1.0 - t, 1.02);
    float angle = aStrand * 2.0944 + t * 6.2831 * 5.0 + uTime * 0.14;
    vec3 p = vec3(cos(angle) * radius, y, sin(angle) * radius);
    p.xz *= 1.0 + 0.02 * sin(uTime * 0.8 + aSeed * 12.0);
    p = mix(p, aCloud, uDisperse);

    float visible = smoothstep(1.0 - uGrow - 0.05, 1.0 - uGrow + 0.02, t);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    float twinkle = 0.5 + 0.5 * sin(uTime * 2.6 + aSeed * 40.0);
    gl_PointSize = clamp(aSize * (0.7 + 0.6 * twinkle) * uSizeScale / max(-mv.z, 0.1), 0.4, 42.0);
    vec3 bulbColor = uColorB;
    if (aPick > 0.76) bulbColor = uColorD;
    else if (aPick > 0.52) bulbColor = uColorC;
    else if (aPick > 0.28) bulbColor = uColorA;
    vColor = bulbColor * (0.98 + 0.5 * twinkle);
    vAlpha = (0.72 + 0.5 * twinkle) * visible;
  }
`;

const pointFragmentShader = /* glsl */`
  uniform sampler2D uTex;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float a = texture2D(uTex, gl_PointCoord).a;
    if (a < 0.008) discard;
    gl_FragColor = vec4(vColor, a * vAlpha);
  }
`;

const ornamentVertexShader = /* glsl */`
  uniform float uTime;
  uniform float uGrow;
  uniform float uDisperse;
  uniform float uSizeScale;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uColorC;
  uniform vec3 uColorD;

  attribute float aPick;
  attribute float aSize;
  attribute float aSeed;
  attribute vec3 aCloud;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    p = mix(p, aCloud, uDisperse);
    p.y += 0.025 * sin(uTime * 1.3 + aSeed * 6.2831) * (1.0 - uDisperse * 0.7);

    // Baubles appear on the same rising frontier as the foliage.
    float growth = clamp((position.y - ${TREE_BASE_Y.toFixed(3)}) / ${TREE_HEIGHT.toFixed(3)}, 0.0, 1.0);
    float frontier = mix(-0.06, 1.02, uGrow);
    float reveal = 1.0 - smoothstep(frontier - 0.015, frontier + 0.08, growth);
    float pop = smoothstep(0.0, 0.16, uGrow + aSeed * 0.02);
    float visible = reveal * pop;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    float twinkle = 0.6 + 0.4 * sin(uTime * 2.4 + aSeed * 21.0);
    gl_PointSize = clamp(aSize * twinkle * (0.4 + 0.6 * visible) * uSizeScale / max(-mv.z, 0.1), 0.4, 36.0);
    vec3 bauble = uColorA;
    if (aPick > 0.74) bauble = uColorD;
    else if (aPick > 0.49) bauble = uColorC;
    else if (aPick > 0.24) bauble = uColorB;
    vColor = bauble * (0.85 + 0.35 * twinkle);
    vAlpha = 0.9 * visible;
  }
`;

const bulbVertexShader = /* glsl */`
  uniform float uTime;
  uniform float uGrow;
  uniform float uDisperse;
  uniform float uSizeScale;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uColorC;
  uniform vec3 uColorD;

  attribute float aT;
  attribute float aPick;
  attribute float aSize;
  attribute float aSeed;
  attribute vec3 aCloud;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 p = mix(position, aCloud, uDisperse);
    p.y += 0.05 * sin(uTime * 1.8 + aSeed * 6.2831) * (1.0 - uDisperse * 0.5);

    // The light frontier descends from the tip to the base.
    float frontier = 1.03 - uGrow * 1.08;
    float visible = smoothstep(frontier - 0.018, frontier + 0.018, aT);
    float twinkle = 0.55 + 0.45 * sin(uTime * 2.7 + aSeed * 31.0);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * (0.75 + 0.55 * twinkle) * uSizeScale / max(-mv.z, 0.1), 0.5, 52.0);

    vec3 bulb = uColorA;
    if (aPick > 0.75) bulb = uColorD;
    else if (aPick > 0.5) bulb = uColorC;
    else if (aPick > 0.25) bulb = uColorB;
    vColor = bulb * (1.0 + 0.6 * twinkle);
    vAlpha = (0.72 + 0.5 * twinkle) * visible;
  }
`;

function makeColors(theme) {
  return {
    low: new THREE.Color(theme.low),
    high: new THREE.Color(theme.high),
    spark: new THREE.Color(theme.spark),
    star: new THREE.Color(theme.star),
    baubleA: new THREE.Color(theme.baubleA),
    baubleB: new THREE.Color(theme.baubleB),
    baubleC: new THREE.Color(theme.baubleC || '#4fc7ff'),
    baubleD: new THREE.Color(theme.baubleD || '#ff8ad8'),
  };
}

function makeCloud(out, i) {
  const theta = Math.random() * Math.PI * 2;
  const phi = Math.acos(2 * Math.random() - 1);
  const radius = 2.1 + 4.6 * Math.pow(Math.random(), 0.65);
  out[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
  out[i * 3 + 1] = 0.25 + Math.cos(phi) * radius * 0.82;
  out[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius * 0.92;
}

function makeBodyMaterial(colors, sizeScale, tex, heightRange, initialGrow) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uGrow: { value: -0.12 },
      uGather: { value: 0 },
      uBurst: { value: 0 },
      uDisperse: { value: 0 },
      uOpacity: { value: 0 },
      uDust: { value: 0 },
      uDustLevel: { value: 1 },
      uTrunkReveal: { value: 1 },
      uSizeScale: { value: sizeScale },
      uColorLow: { value: colors.low.clone() },
      uColorHigh: { value: colors.high.clone() },
      uColorSpark: { value: colors.spark.clone() },
      uHeightRange: { value: heightRange },
      uDustLevel: { value: 1 },
      uTex: { value: tex },
    },
    vertexShader: bodyVertexShader,
    fragmentShader: pointFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
}

export class ChristmasTree {
  constructor(scene, theme, { particles = 52000, garlandParticles = 2400 } = {}) {
    this.group = new THREE.Group();
    scene.add(this.group);

    this.time = 0;
    this.spin = -0.5;
    this.userSpin = 0;
    this.idleSpin = 0.02;
    this.gather = 0;
    this.gatherTarget = 0;
    this.burst = 0;

    this.grow = 0;
    this.growTarget = 0;
    this.growLead = 0;
    this.lightGrow = 0;
    this.lightTarget = 0;
    this.dustLevel = 1;
    this.disperse = 0;
    this.disperseTarget = 0;
    this.opacity = 0;
    this.opacityTarget = 0;
    this.starLevel = 0;
    this.starTarget = 0;
    this.trunkOnly = false;
    this.trunkReveal = 0;
    this.trunkRevealTarget = 0;

    this.colors = makeColors(theme);
    this.targetColors = makeColors(theme);
    this.lightColors = (theme.lights || ['#ff4757', '#ffd34d', '#4fc7ff', '#fff4d6']).map((c) => new THREE.Color(c));
    this.targetLightColors = this.lightColors.map((c) => c.clone());

    this.sizeScale = 2000;
    this.dotTexture = dotTexture();

    // global dust that the silhouette absorbs once the tree stands
    this.dustLevel = 1;
    this.buildDust(26000);
    this.buildBody(particles);
    this.buildTrunk();
    this.buildGarland(garlandParticles);
    this.buildFestiveLights(190);
    this.buildOrbLights(120);
    this.buildOrnaments();
    this.buildLightSweep();
    this.buildGrowthSweep();
    this.buildStar();
  }

  buildBody(count) {
    const geometry = new THREE.BufferGeometry();
    const position = new Float32Array(count * 3);
    const core = new Float32Array(count * 3);
    const cloud = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const seed = new Float32Array(count);
    const mix = new Float32Array(count);
    const spark = new Float32Array(count);

    const TIERS = 18;

    for (let i = 0; i < count; i += 1) {
      const mode = Math.random();
      let t;
      let radiusFactor;

      if (mode < 0.985) {
        const tier = Math.floor(Math.random() * TIERS);
        t = (tier + 0.04 + Math.random() * 0.38) / TIERS;
        radiusFactor = 0.18 + 0.82 * Math.pow(Math.random(), 0.5);
        if (Math.random() < 0.45) radiusFactor = 0.93 + Math.random() * 0.1;
      } else {
        t = Math.pow(Math.random(), 1.08);
        radiusFactor = 0.2 + 0.8 * Math.sqrt(Math.random());
      }

      const maxRadius = TREE_RADIUS * Math.pow(1 - t, 1.06);
      const tierFraction = (t * TIERS) % 1;
      const flare = 0.54 + 0.63 * Math.pow(1 - tierFraction, 1.25);
      const angle = Math.random() * Math.PI * 2;
      const branch = 1 + 0.05 * Math.cos(angle * 7);
      const r = maxRadius * radiusFactor * flare * branch;

      const droop = radiusFactor * radiusFactor * 0.07;

      position[i * 3] = Math.cos(angle) * r + (Math.random() - 0.5) * 0.045;
      position[i * 3 + 1] = TREE_BASE_Y + t * TREE_HEIGHT - droop + (Math.random() - 0.5) * 0.035;
      position[i * 3 + 2] = (Math.sin(angle) * r + (Math.random() - 0.5) * 0.045) * 0.62;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const coreRadius = 0.12 + 0.62 * Math.pow(Math.random(), 0.6);
      core[i * 3] = Math.sin(phi) * Math.cos(theta) * coreRadius;
      core[i * 3 + 1] = 0.12 + Math.cos(phi) * coreRadius * 1.15;
      core[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * coreRadius;

      makeCloud(cloud, i);

      const isSpark = Math.random() < 0.022;
      spark[i] = isSpark ? 1 : 0;
      size[i] = isSpark ? 0.03 + Math.random() * 0.018 : 0.02 + Math.random() * 0.013;
      seed[i] = Math.random();
      mix[i] = THREE.MathUtils.clamp(t * 0.72 + radiusFactor * 0.24 + (Math.random() - 0.5) * 0.3, 0, 1);
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('aCore', new THREE.BufferAttribute(core, 3));
    geometry.setAttribute('aCloud', new THREE.BufferAttribute(cloud, 3));
    geometry.setAttribute('aBend', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geometry.setAttribute('aMix', new THREE.BufferAttribute(mix, 1));
    geometry.setAttribute('aSpark', new THREE.BufferAttribute(spark, 1));

    this.material = makeBodyMaterial(
      this.colors,
      this.sizeScale,
      this.dotTexture,
      new THREE.Vector2(TREE_BASE_Y, FOLIAGE_TOP),
      0,
    );

    this.body = new THREE.Points(geometry, this.material);
    this.body.frustumCulled = false;
    this.group.add(this.body);
  }

  buildDust(count) {
    const geometry = new THREE.BufferGeometry();
    const position = new Float32Array(count * 3);
    const bend = new Float32Array(count * 3);
    const core = new Float32Array(count * 3);
    const cloud = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const seed = new Float32Array(count);
    const mix = new Float32Array(count);
    const spark = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const radius = 1.8 + 2.2 * Math.pow(Math.random(), 0.7);

      // loose spherical halo around where the tree will stand
      position[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
      position[i * 3 + 1] = 0.15 + Math.cos(phi) * radius * 1.15;
      position[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius;

      // ...which settles into the shell of the tree once it is lit
      const t = THREE.MathUtils.clamp((position[i * 3 + 1] - TREE_BASE_Y) / TREE_HEIGHT, 0, 1);
      const maxRadius = TREE_RADIUS * Math.pow(1 - t, 1.06);
      const angle = Math.random() * Math.PI * 2;
      const r = maxRadius * (0.3 + 0.7 * Math.pow(Math.random(), 0.6));
      bend[i * 3] = (Math.cos(angle) * r - position[i * 3]) * 0.92;
      bend[i * 3 + 1] = (
        TREE_BASE_Y + t * TREE_HEIGHT + (Math.random() - 0.5) * 0.12 - position[i * 3 + 1]
      ) * 0.95;
      bend[i * 3 + 2] = (Math.sin(angle) * r * 0.68 - position[i * 3 + 2]) * 0.92;

      const t2 = Math.random() * Math.PI * 2;
      const p2 = Math.acos(2 * Math.random() - 1);
      const coreRadius = 0.12 + 0.6 * Math.pow(Math.random(), 0.6);
      core[i * 3] = Math.sin(p2) * Math.cos(t2) * coreRadius;
      core[i * 3 + 1] = 0.12 + Math.cos(p2) * coreRadius;
      core[i * 3 + 2] = Math.sin(p2) * Math.sin(t2) * coreRadius;

      makeCloud(cloud, i);
      size[i] = 0.013 + Math.random() * 0.011;
      seed[i] = Math.random();
      mix[i] = Math.random();
      spark[i] = 0;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('aBend', new THREE.BufferAttribute(bend, 3));
    geometry.setAttribute('aCore', new THREE.BufferAttribute(core, 3));
    geometry.setAttribute('aCloud', new THREE.BufferAttribute(cloud, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geometry.setAttribute('aMix', new THREE.BufferAttribute(mix, 1));
    geometry.setAttribute('aSpark', new THREE.BufferAttribute(spark, 1));

    this.dustMaterial = makeBodyMaterial(
      this.colors,
      this.sizeScale,
      this.dotTexture,
      new THREE.Vector2(TREE_BASE_Y, FOLIAGE_TOP),
      0,
    );
    this.dustMaterial.defines = { DUST: 1 };
    this.dustMaterial.uniforms.uDust.value = 1;
    this.dustMaterial.uniforms.uDustLevel.value = 0;

    this.dust = new THREE.Points(geometry, this.dustMaterial);
    this.dust.frustumCulled = false;
    this.group.add(this.dust);
  }

  buildTrunk() {
    const count = 2800;
    const geometry = new THREE.BufferGeometry();
    const position = new Float32Array(count * 3);
    const core = new Float32Array(count * 3);
    const cloud = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const seed = new Float32Array(count);
    const mix = new Float32Array(count);
    const spark = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const isRoot = i < count * 0.22;

      if (isRoot) {
        // A few low roots keep the stump anchored to the point-cloud ground.
        const rootAngle = Math.random() * Math.PI * 2;
        const reach = 0.24 + Math.random() * 0.5;
        position[i * 3] = Math.cos(rootAngle) * reach;
        position[i * 3 + 1] = TREE_BASE_Y + Math.random() * 0.06;
        position[i * 3 + 2] = Math.sin(rootAngle) * reach * 0.72;
      } else {
        // Only the lowest trunk section exists; it never reaches into the canopy.
        const t = Math.pow(Math.random(), 0.72);
        const y = TREE_BASE_Y + t * TRUNK_HEIGHT;
        const radius = THREE.MathUtils.lerp(0.29, 0.19, t) + Math.random() * 0.04;
        const grain = 1 + 0.13 * Math.sin(angle * 7 + t * 18);
        position[i * 3] = Math.cos(angle) * radius * grain;
        position[i * 3 + 1] = y + (Math.random() - 0.5) * 0.035;
        position[i * 3 + 2] = Math.sin(angle) * radius * 0.8 * grain;
      }

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const coreRadius = 0.1 + 0.4 * Math.pow(Math.random(), 0.6);
      core[i * 3] = Math.sin(phi) * Math.cos(theta) * coreRadius;
      core[i * 3 + 1] = 0.1 + Math.cos(phi) * coreRadius;
      core[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * coreRadius;

      makeCloud(cloud, i);
      size[i] = 0.016 + Math.random() * 0.022;
      if (i % 23 === 0) size[i] = 0.036 + Math.random() * 0.018;
      seed[i] = Math.random();
      mix[i] = Math.random();
      spark[i] = Math.random() < 0.035 ? 1 : 0;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('aCore', new THREE.BufferAttribute(core, 3));
    geometry.setAttribute('aCloud', new THREE.BufferAttribute(cloud, 3));
    geometry.setAttribute('aBend', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geometry.setAttribute('aMix', new THREE.BufferAttribute(mix, 1));
    geometry.setAttribute('aSpark', new THREE.BufferAttribute(spark, 1));

    this.trunkMaterial = makeBodyMaterial(
      this.colors,
      this.sizeScale,
      this.dotTexture,
      new THREE.Vector2(TREE_BASE_Y, TREE_BASE_Y + TRUNK_HEIGHT),
      0,
    );
    this.trunkMaterial.defines = { TRUNK: 1 };
    this.trunkMaterial.uniforms.uTrunkReveal.value = 0;
    this.trunkMaterial.uniforms.uColorLow.value.set('#36150d');
    this.trunkMaterial.uniforms.uColorHigh.value.set('#bd6a38');
    this.trunkMaterial.uniforms.uColorSpark.value.set('#ffe0a8');

    this.trunk = new THREE.Points(geometry, this.trunkMaterial);
    this.trunk.frustumCulled = false;
    this.group.add(this.trunk);

    this.trunkGlowMaterial = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: 0xffb469,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.trunkGlow = new THREE.Sprite(this.trunkGlowMaterial);
    this.trunkGlow.position.set(0, TREE_BASE_Y + TRUNK_HEIGHT * 0.45, 0);
    this.trunkGlow.scale.set(2.4, 1.7, 1);
    this.group.add(this.trunkGlow);
  }

  buildGarland(count) {
    const geometry = new THREE.BufferGeometry();
    const tAttr = new Float32Array(count);
    const strand = new Float32Array(count);
    const pick = new Float32Array(count);
    const size = new Float32Array(count);
    const seed = new Float32Array(count);
    const cloud = new Float32Array(count * 3);

    for (let i = 0; i < count; i += 1) {
      tAttr[i] = Math.random();
      strand[i] = i % 3;
      pick[i] = Math.random();
      size[i] = 0.014 + Math.random() * 0.018;
      if (i % 15 === 0) size[i] = 0.045 + Math.random() * 0.022;
      seed[i] = Math.random();
      makeCloud(cloud, i);
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('aT', new THREE.BufferAttribute(tAttr, 1));
    geometry.setAttribute('aStrand', new THREE.BufferAttribute(strand, 1));
    geometry.setAttribute('aPick', new THREE.BufferAttribute(pick, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geometry.setAttribute('aCloud', new THREE.BufferAttribute(cloud, 3));

    this.garlandMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uGrow: { value: 0 },
        uDisperse: { value: 0 },
        uSizeScale: { value: this.sizeScale },
        uColorA: { value: this.lightColors[0].clone() },
        uColorB: { value: this.lightColors[1].clone() },
        uColorC: { value: this.lightColors[2].clone() },
        uColorD: { value: this.lightColors[3].clone() },
        uTex: { value: this.dotTexture },
      },
      vertexShader: garlandVertexShader,
      fragmentShader: pointFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.garland = new THREE.Points(geometry, this.garlandMaterial);
    this.garland.frustumCulled = false;
    this.garland.visible = false;
    this.group.add(this.garland);
  }

  buildFestiveLights(count) {
    const geometry = new THREE.BufferGeometry();
    const position = new Float32Array(count * 3);
    const cloud = new Float32Array(count * 3);
    const tAttr = new Float32Array(count);
    const pick = new Float32Array(count);
    const size = new Float32Array(count);
    const seed = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      const t = 0.06 + Math.random() * 0.86;
      const angle = Math.random() * Math.PI * 2;
      const radius = TREE_RADIUS * Math.pow(1 - t, 1.08) * (0.84 + Math.random() * 0.18);
      position[i * 3] = Math.cos(angle) * radius;
      position[i * 3 + 1] = TREE_BASE_Y + t * TREE_HEIGHT;
      position[i * 3 + 2] = Math.sin(angle) * radius;
      tAttr[i] = t;
      pick[i] = Math.random();
      size[i] = 0.055 + Math.random() * 0.07;
      if (i % 11 === 0) size[i] = 0.14 + Math.random() * 0.055;
      seed[i] = Math.random();
      makeCloud(cloud, i);
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('aCloud', new THREE.BufferAttribute(cloud, 3));
    geometry.setAttribute('aT', new THREE.BufferAttribute(tAttr, 1));
    geometry.setAttribute('aPick', new THREE.BufferAttribute(pick, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));

    this.festiveLightMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uGrow: { value: 0 },
        uDisperse: { value: 0 },
        uSizeScale: { value: this.sizeScale },
        uColorA: { value: this.lightColors[0].clone() },
        uColorB: { value: this.lightColors[1].clone() },
        uColorC: { value: this.lightColors[2].clone() },
        uColorD: { value: this.lightColors[3].clone() },
        uTex: { value: this.dotTexture },
      },
      vertexShader: bulbVertexShader,
      fragmentShader: pointFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.festiveLights = new THREE.Points(geometry, this.festiveLightMaterial);
    this.festiveLights.frustumCulled = false;
    this.group.add(this.festiveLights);
  }

  buildGrowthSweep() {
    this.growthRingMaterial = new THREE.MeshBasicMaterial({
      color: this.colors.high,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.growthRing = new THREE.Mesh(new THREE.RingGeometry(0.986, 1, 160), this.growthRingMaterial);
    this.growthRing.rotation.x = -Math.PI / 2;
    this.growthRing.visible = false;
    this.group.add(this.growthRing);

    this.growthSweepMaterial = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: this.colors.spark,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.growthSweep = new THREE.Sprite(this.growthSweepMaterial);
    this.growthSweep.visible = false;
    this.group.add(this.growthSweep);
  }

  buildLightSweep() {
    this.lightRingMaterial = new THREE.MeshBasicMaterial({
      color: this.colors.spark,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.lightRing = new THREE.Mesh(new THREE.RingGeometry(0.988, 1, 180), this.lightRingMaterial);
    this.lightRing.rotation.x = -Math.PI / 2;
    this.lightRing.visible = false;
    this.group.add(this.lightRing);

    this.lightSweepMaterial = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: this.colors.spark,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.lightSweep = new THREE.Sprite(this.lightSweepMaterial);
    this.lightSweep.visible = false;
    this.group.add(this.lightSweep);
  }

  buildOrbLights(count) {
    const geometry = new THREE.SphereGeometry(1, 10, 8);
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      toneMapped: false,
      depthWrite: false,
    });
    this.orbLightMaterial = material;
    this.orbLightMesh = new THREE.InstancedMesh(geometry, material, count);
    this.orbLightMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.orbLightMesh.frustumCulled = false;
    this.orbLightMesh.renderOrder = 3;
    this.orbLightMesh.visible = true;
    this.group.add(this.orbLightMesh);

    this.orbLights = [];
    const cloud = new Float32Array(count * 3);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i += 1) {
      const t = 0.06 + Math.random() * 0.86;
      const angle = Math.random() * Math.PI * 2;
      const radius = TREE_RADIUS * Math.pow(1 - t, 1.08) * (0.82 + Math.random() * 0.2);
      const base = new THREE.Vector3(
        Math.cos(angle) * radius,
        TREE_BASE_Y + t * TREE_HEIGHT,
        Math.sin(angle) * radius,
      );
      makeCloud(cloud, i);
      this.orbLights.push({
        base,
        cloud: new THREE.Vector3(cloud[i * 3], cloud[i * 3 + 1], cloud[i * 3 + 2]),
        t,
        size: 0.052 + Math.random() * 0.065 + (i % 9 === 0 ? 0.05 : 0),
        phase: Math.random() * Math.PI * 2,
        color: new THREE.Color(),
      });
      this.orbLightMesh.setColorAt(i, this.lightColors[i % this.lightColors.length]);
      dummy.position.copy(base);
      dummy.scale.setScalar(0);
      dummy.updateMatrix();
      this.orbLightMesh.setMatrixAt(i, dummy.matrix);
    }
    if (this.orbLightMesh.instanceColor) this.orbLightMesh.instanceColor.needsUpdate = true;
    this.orbLightMesh.instanceMatrix.needsUpdate = true;
  }

  buildOrnaments() {
    const count = 92;
    const geometry = new THREE.BufferGeometry();
    const position = new Float32Array(count * 3);
    const pick = new Float32Array(count);
    const size = new Float32Array(count);
    const seed = new Float32Array(count);
    const cloud = new Float32Array(count * 3);

    for (let i = 0; i < count; i += 1) {
      const t = 0.08 + Math.random() * 0.82;
      const angle = Math.random() * Math.PI * 2;
      const radius = TREE_RADIUS * Math.pow(1 - t, 1.02) * 0.95;
      position[i * 3] = Math.cos(angle) * radius;
      position[i * 3 + 1] = TREE_BASE_Y + t * TREE_HEIGHT;
      position[i * 3 + 2] = Math.sin(angle) * radius;
      pick[i] = Math.random();
      size[i] = 0.08 + Math.random() * 0.085;
      if (i % 8 === 0) size[i] = 0.16 + Math.random() * 0.06;
      seed[i] = Math.random();
      makeCloud(cloud, i);
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('aCloud', new THREE.BufferAttribute(cloud, 3));
    geometry.setAttribute('aPick', new THREE.BufferAttribute(pick, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));

    this.ornamentMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uGrow: { value: 0 },
        uDisperse: { value: 0 },
        uSizeScale: { value: this.sizeScale },
        uColorA: { value: this.colors.baubleA.clone() },
        uColorB: { value: this.colors.baubleB.clone() },
        uColorC: { value: this.colors.baubleC.clone() },
        uColorD: { value: this.colors.baubleD.clone() },
        uTex: { value: this.dotTexture },
      },
      vertexShader: ornamentVertexShader,
      fragmentShader: pointFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.ornaments = new THREE.Points(geometry, this.ornamentMaterial);
    this.ornaments.frustumCulled = false;
    this.group.add(this.ornaments);
  }

  buildStar() {
    this.starMaterial = new THREE.SpriteMaterial({
      map: starTexture(),
      color: this.colors.star.clone(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0,
    });
    this.star = new THREE.Sprite(this.starMaterial);
    this.star.scale.set(0.001, 0.001, 1);
    this.star.position.set(0, TREE_APEX_Y + 0.24, 0);
    this.group.add(this.star);

    this.starHaloMaterial = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: this.colors.high.clone(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0,
    });
    this.starHalo = new THREE.Sprite(this.starHaloMaterial);
    this.starHalo.scale.set(0.001, 0.001, 1);
    this.starHalo.position.copy(this.star.position);
    this.group.add(this.starHalo);
  }

  setProjection(heightPx, pixelRatio, fovDeg) {
    this.sizeScale = (heightPx * pixelRatio) / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg / 2)));
    this.material.uniforms.uSizeScale.value = this.sizeScale;
    this.dustMaterial.uniforms.uSizeScale.value = this.sizeScale;
    this.trunkMaterial.uniforms.uSizeScale.value = this.sizeScale;
    this.garlandMaterial.uniforms.uSizeScale.value = this.sizeScale;
    this.festiveLightMaterial.uniforms.uSizeScale.value = this.sizeScale;
    this.ornamentMaterial.uniforms.uSizeScale.value = this.sizeScale;
  }

  setTheme(theme) {
    Object.assign(this.targetColors, makeColors(theme));
    const lights = theme.lights || ['#ff4757', '#ffd34d', '#4fc7ff', '#fff4d6'];
    lights.forEach((color, index) => {
      if (this.targetLightColors[index]) this.targetLightColors[index].set(color);
    });
    if (this.orbLightMesh) {
      this.orbLights.forEach((orb, index) => {
        orb.color.set(lights[index % lights.length]);
        this.orbLightMesh.setColorAt(index, orb.color);
      });
      if (this.orbLightMesh.instanceColor) this.orbLightMesh.instanceColor.needsUpdate = true;
    }
  }

  /** Toggle the finale between a formed tree and a drifting card-and-light cloud. */
  setScatter(scattered) {
    this.disperseTarget = scattered ? 1 : 0;
    this.triggerBurst(scattered ? 1.5 : 0.75);
  }

  /** Jump straight to a point of the growth without animating (used after skipping). */
  snapGrow(value, { animate = true } = {}) {
    const v = THREE.MathUtils.clamp(value, 0, 1);
    this.grow = v;
    this.growLead = v;
    // the target trails a little so ornaments animate in
    this.growTarget = animate ? Math.max(v, this.growTarget) : v;
    this.applyToMaterials((material) => {
      material.uniforms.uGrow.value = v;
      material.uniforms.uOpacity.value = this.opacity;
    });
    this.dustLevel = v > 0.8 ? 1 : 0;
    this.dustMaterial.uniforms.uDustLevel.value = this.dustLevel;
    this.ornamentMaterial.uniforms.uGrow.value = THREE.MathUtils.clamp(v * 1.25 - 0.1, 0, 1);
    if (!animate) {
      this.ornamentMaterial.uniforms.uGrow.value = 1;
      this.dustMaterial.uniforms.uDust.value = 0;
    }
  }

  /** 0 → 1. Foliage and baubles rise from the base to the tip. */
  setGrow(value) {
    this.growTarget = THREE.MathUtils.clamp(value, 0, 1);
  }

  /** 0 → 1. Garland lights and warm bulbs rain down from the tip. */
  setLights(value) {
    this.lightTarget = THREE.MathUtils.clamp(value, 0, 1);
  }

  /** Reveal only the short particle stump at the bottom of the scene. */
  showTrunkSegment() {
    this.trunkOnly = true;
    this.trunkReveal = 0;
    this.trunkRevealTarget = 1;
    this.opacity = 1;
    this.opacityTarget = 1;
    this.body.visible = false;
    this.dust.visible = false;
    this.ornaments.visible = false;
    this.garland.visible = false;
    this.trunk.visible = true;
    this.trunkMaterial.uniforms.uGrow.value = 1;
    this.trunkMaterial.uniforms.uTrunkReveal.value = 0;
    this.trunkGlow.visible = true;
  }

  /** Leave trunk-only mode; the same stump remains as the base of the tree. */
  beginFoliage() {
    this.trunkOnly = false;
    this.trunkRevealTarget = 1;
    this.body.visible = true;
    this.dust.visible = true;
    this.ornaments.visible = true;
    this.trunk.visible = true;
    this.trunkGlow.visible = false;
  }

  hideDust() {
    this.dustMaterial.uniforms.uDust.value = 0;
  }

  /** Show or hide the loose halo of stray particles around the tree. */
  setHalo(visible) {
    this.dust.visible = Boolean(visible);
  }

  debug() {
    return {
      grow: this.grow,
      growLead: this.growLead,
      growTarget: this.growTarget,
      lightGrow: this.lightGrow,
      lightTarget: this.lightTarget,
      trunkOnly: this.trunkOnly,
      trunkReveal: this.trunkReveal,
      disperse: this.disperse,
      rotationY: this.group.rotation.y,
      opacity: this.opacity,
      body: this.body.visible,
      count: this.body.geometry.attributes.position.count,
      uGrow: this.material.uniforms.uGrow.value,
      uOpacity: this.material.uniforms.uOpacity.value,
      bodyScale: this.material.uniforms.uSizeScale.value,
    };
  }

  setDisperse(value) {
    this.disperseTarget = value ? 1 : 0;
  }

  setOpacity(value) {
    this.opacityTarget = THREE.MathUtils.clamp(value, 0, 1);
  }

  revealStar() {
    this.starTarget = 1;
  }

  hideStar() {
    this.starTarget = 0;
  }

  triggerBurst(strength = 0.55) {
    this.burst = Math.max(this.burst, strength);
  }

  updateLightSweep(time) {
    const active = this.lightGrow > 0.003 && this.lightGrow < 0.94 && this.opacity > 0.08;
    this.lightRing.visible = active;
    this.lightSweep.visible = active;
    if (!active) return;

    const t = 1 - this.lightGrow * 0.99;
    const y = TREE_BASE_Y + t * TREE_HEIGHT;
    const radius = Math.max(0.12, TREE_RADIUS * Math.pow(1 - t, 1.06));
    const pulse = 0.8 + 0.2 * Math.sin(time * 5.2);
    const fadeIn = THREE.MathUtils.smoothstep(this.lightGrow, 0, 0.04);
    const fadeOut = 1 - THREE.MathUtils.smoothstep(this.lightGrow, 0.78, 0.92);
    const alpha = fadeIn * fadeOut * this.opacity;

    this.lightRing.position.y = y;
    this.lightRing.scale.set(radius * 1.02, radius * 1.02, 1);
    this.lightRingMaterial.opacity = (0.07 + 0.045 * pulse) * alpha;
    this.lightSweep.position.y = y;
    this.lightSweep.scale.set(radius * 3.2, Math.max(0.45, radius * 0.8), 1);
    this.lightSweepMaterial.opacity = (0.035 + 0.03 * pulse) * alpha;
  }

  updateGrowthSweep(time) {
    const active = !this.trunkOnly
      && this.growLead > 0.012
      && this.growLead < 0.985
      && this.opacity > 0.1;
    this.growthRing.visible = active;
    this.growthSweep.visible = active;
    if (!active) return;

    const t = THREE.MathUtils.clamp(-0.12 + this.growLead * 1.14, 0, 1);
    const y = TREE_BASE_Y + t * (FOLIAGE_TOP - TREE_BASE_Y);
    const radius = Math.max(0.1, TREE_RADIUS * Math.pow(1 - t, 1.06));
    const pulse = 0.82 + 0.18 * Math.sin(time * 4.6);

    this.growthRing.position.y = y;
    this.growthRing.scale.set(radius * 1.02, radius * 1.02, 1);
    this.growthRingMaterial.opacity = (0.09 + 0.07 * pulse) * this.opacity;
    this.growthSweep.position.y = y;
    this.growthSweep.scale.set(radius * 2.8, Math.max(0.35, radius * 0.72), 1);
    this.growthSweepMaterial.opacity = (0.035 + 0.025 * pulse) * this.opacity;
  }

  reset() {
    this.grow = 0;
    this.growTarget = 0;
    this.growLead = 0;
    this.lightGrow = 0;
    this.lightTarget = 0;
    this.trunkOnly = false;
    this.trunkReveal = 0;
    this.trunkRevealTarget = 0;
    this.body.visible = true;
    this.dust.visible = true;
    this.ornaments.visible = true;
    this.trunk.visible = true;
    this.trunkGlow.visible = false;
    this.trunkMaterial.uniforms.uTrunkReveal.value = 0;
    this.garland.visible = false;
    this.festiveLights.visible = false;
    this.orbLightMesh.visible = false;
    this.lightRing.visible = false;
    this.lightSweep.visible = false;
    this.growthRing.visible = false;
    this.growthSweep.visible = false;
    this.dustLevel = 1;
    this.disperse = 0;
    this.disperseTarget = 0;
    this.starLevel = 0;
    this.starTarget = 0;
    this.opacity = 0;
    this.opacityTarget = 0;
    this.burst = 0;
    this.gather = 0;
    this.spin = -0.5;
    this.userSpin = 0;
  }

  applyToMaterials(fn) {
    fn(this.material);
    fn(this.dustMaterial);
    fn(this.trunkMaterial);
  }

  update(dt) {
    this.time += dt;
    const time = this.time;

    const follow = (current, target, speed) => current + (target - current) * (1 - Math.exp(-speed * dt));

    // the fill line leads a little, the dust body trails behind it
    this.growLead = follow(this.growLead, this.growTarget, 9.0);
    this.grow = follow(this.grow, this.growTarget, 2.0);
    this.lightGrow = follow(this.lightGrow, this.lightTarget, 1.7);
    this.disperse = follow(this.disperse, this.disperseTarget, 2.2);
    this.starLevel = follow(this.starLevel, this.starTarget, 4.0);
    this.opacity = follow(this.opacity, this.opacityTarget, 4.0);
    this.gather = follow(this.gather, this.gatherTarget, 7.5);
    this.burst *= Math.exp(-4.2 * dt);
    this.userSpin *= Math.exp(-2.2 * dt);
    this.trunkReveal = follow(this.trunkReveal, this.trunkRevealTarget, 2.5);
    this.trunkMaterial.uniforms.uTrunkReveal.value = this.trunkReveal;

    const ornamentGrow = THREE.MathUtils.clamp(this.grow * 1.25 - 0.1, 0, 1);

    this.applyToMaterials((material) => {
      material.uniforms.uTime.value = time;
      material.uniforms.uGrow.value = this.growLead;
      material.uniforms.uGather.value = this.gather;
      material.uniforms.uBurst.value = this.burst;
      material.uniforms.uDisperse.value = this.disperse;
      material.uniforms.uOpacity.value = this.opacity;
    });
    // The loose halo around the tree melts into the foliage as it fills in:
    // the cloud collapses toward its own shell (uDustLevel 1 -> 0) while it
    // fades out, so the stray particles are drawn *into* the tree rather than
    // simply vanishing.
    const melt = THREE.MathUtils.smoothstep(this.grow, 0.18, 0.92);
    this.dustLevel = 1 - melt;
    this.dustMaterial.uniforms.uDustLevel.value = this.dustLevel;
    this.dustMaterial.uniforms.uDust.value = 1 - THREE.MathUtils.smoothstep(this.grow, 0.72, 1.0);

    if (this.trunkOnly) {
      this.material.uniforms.uOpacity.value = 0;
      this.dustMaterial.uniforms.uOpacity.value = 0;
      this.trunkMaterial.uniforms.uOpacity.value = Math.min(1, this.trunkReveal * 1.6);
      this.trunkMaterial.uniforms.uGrow.value = 1;
      this.trunkGlowMaterial.opacity = 0.14 * Math.min(1, this.trunkReveal * 1.4);
    } else {
      this.trunkMaterial.uniforms.uOpacity.value = this.opacity * (1 - 0.88 * this.disperse);
      this.trunkGlowMaterial.opacity = 0;
    }

    this.garlandMaterial.uniforms.uTime.value = time;
    this.garlandMaterial.uniforms.uGrow.value = this.lightGrow;
    this.garlandMaterial.uniforms.uDisperse.value = this.disperse;
    this.garland.visible = this.lightGrow > 0.002 && this.opacity > 0.02;
    this.festiveLightMaterial.uniforms.uTime.value = time;
    this.festiveLightMaterial.uniforms.uGrow.value = this.lightGrow;
    this.festiveLightMaterial.uniforms.uDisperse.value = this.disperse;
    this.festiveLights.visible = this.lightGrow > 0.001 && this.opacity > 0.02;
    this.updateLightSweep(time);
    this.updateGrowthSweep(time);
    this.ornamentMaterial.uniforms.uTime.value = time;
    this.ornamentMaterial.uniforms.uGrow.value = ornamentGrow;
    this.ornamentMaterial.uniforms.uDisperse.value = this.disperse;

    const orbDummy = new THREE.Object3D();
    for (let i = 0; i < this.orbLights.length; i += 1) {
      const orb = this.orbLights[i];
      const frontier = 1.03 - this.lightGrow * 1.08;
      const reveal = THREE.MathUtils.smoothstep(orb.t, frontier - 0.012, frontier + 0.012);
      const pulse = 1 + Math.sin(time * 2.3 + orb.phase) * 0.14;
      orbDummy.position.lerpVectors(orb.base, orb.cloud, this.disperse);
      orbDummy.position.y += Math.sin(time * 1.4 + orb.phase) * 0.035 * (1 - this.disperse * 0.7);
      orbDummy.scale.setScalar(Math.max(0.0001, orb.size * pulse * reveal * this.opacity));
      orbDummy.updateMatrix();
      this.orbLightMesh.setMatrixAt(i, orbDummy.matrix);
    }
    this.orbLightMesh.instanceMatrix.needsUpdate = true;
    this.orbLightMesh.visible = this.opacity > 0.02;

    // sway is expressed in the child's local space so it never rolls the tree
    const swayX = Math.sin(time * 0.27) * 0.008 * Math.cos(this.spin) - Math.cos(time * 0.21) * 0.006 * Math.sin(this.spin);
    const swayZ = Math.sin(time * 0.27) * 0.008 * Math.sin(this.spin) + Math.cos(time * 0.21) * 0.006 * Math.cos(this.spin);
    this.spin += (this.idleSpin + this.userSpin) * dt;
    this.group.rotation.set(swayX, this.spin, swayZ, 'YXZ');
    this.group.updateMatrixWorld();

    const k = 1 - Math.exp(-2.8 * dt);
    for (const key of Object.keys(this.colors)) {
      this.colors[key].lerp(this.targetColors[key], k);
    }
    for (let i = 0; i < this.lightColors.length; i += 1) {
      if (this.targetLightColors[i]) this.lightColors[i].lerp(this.targetLightColors[i], k);
    }

    this.applyToMaterials((material) => {
      material.uniforms.uColorLow.value.copy(this.colors.low);
      material.uniforms.uColorHigh.value.copy(this.colors.high);
      material.uniforms.uColorSpark.value.copy(this.colors.spark);
    });
    this.trunkMaterial.uniforms.uColorLow.value.set('#36150d');
    this.trunkMaterial.uniforms.uColorHigh.value.set('#bd6a38');
    this.trunkMaterial.uniforms.uColorSpark.value.set('#ffe0a8');
    this.ornamentMaterial.uniforms.uColorA.value.copy(this.colors.baubleA);
    this.ornamentMaterial.uniforms.uColorB.value.copy(this.colors.baubleB);
    this.ornamentMaterial.uniforms.uColorC.value.copy(this.colors.baubleC);
    this.ornamentMaterial.uniforms.uColorD.value.copy(this.colors.baubleD);
    this.garlandMaterial.uniforms.uColorA.value.copy(this.lightColors[0]);
    this.garlandMaterial.uniforms.uColorB.value.copy(this.lightColors[1]);
    this.garlandMaterial.uniforms.uColorC.value.copy(this.lightColors[2]);
    this.garlandMaterial.uniforms.uColorD.value.copy(this.lightColors[3]);
    this.festiveLightMaterial.uniforms.uColorA.value.copy(this.lightColors[0]);
    this.festiveLightMaterial.uniforms.uColorB.value.copy(this.lightColors[1]);
    this.festiveLightMaterial.uniforms.uColorC.value.copy(this.lightColors[2]);
    this.festiveLightMaterial.uniforms.uColorD.value.copy(this.lightColors[3]);
    this.starMaterial.color.copy(this.colors.star);
    this.starHaloMaterial.color.copy(this.colors.high);
    this.lightRingMaterial.color.copy(this.colors.spark);
    this.lightSweepMaterial.color.copy(this.colors.spark);
    this.growthRingMaterial.color.copy(this.colors.high);
    this.growthSweepMaterial.color.copy(this.colors.spark);

    const pulse = 0.94 + 0.06 * Math.sin(time * 1.8);
    const starScale = 0.001 + this.starLevel * 0.98 * pulse;
    this.star.scale.setScalar(starScale);
    this.starHalo.scale.setScalar(0.001 + this.starLevel * 1.8 * (0.96 + 0.06 * Math.sin(time * 1.3)));
    this.starMaterial.opacity = this.starLevel * (0.9 + 0.1 * Math.sin(time * 2.2));
    this.starHaloMaterial.opacity = this.starLevel * 0.12;
    this.star.visible = this.starLevel > 0.01;
    this.starHalo.visible = this.starLevel > 0.01;
  }
}
