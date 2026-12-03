import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { THEMES } from './themes.js';
import { SweepDetector } from './sweep.js';
import { ChristmasTree, TREE_BASE_Y, TREE_HEIGHT, TREE_APEX_Y } from './tree.js';
import { Environment } from './environment.js';
import { Snowfall } from './snow.js';
import { Fireworks } from './fireworks.js';
import { HandTracker } from './gestures.js';
import { HeartField } from './heart.js';
import { PhotoOrnaments } from './photos.js';
import { ParticleEffects } from './effects.js';
import { GalleryDecor } from './gallery.js';
import { FaceDetector, FilesetResolver } from '../../vendor/mediapipe/vision_bundle.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const canvas = $('#scene');
const cameraButton = $('#camera-btn');
const cameraPanel = $('#camera-panel');
const cameraClose = $('#camera-close');
const cameraExpand = $('#camera-expand');
const cameraVideo = $('#cam');
const booth = $('#booth');
const boothVideo = $('#booth-video');
const boothMedia = $('#booth-media');
const boothEmojis = $('#booth-emojis');
const boothResult = $('#booth-result');
const boothPhoto = $('#booth-photo');
const boothDownload = $('#booth-download');
const boothShare = $('#booth-share');
const boothFlash = $('#booth-flash');
const emojiTray = $('#emoji-tray');
const emojiSize = $('#emoji-size');
const emojiSizeValue = $('#emoji-size-value');
const emojiSmaller = $('#emoji-smaller');
const emojiBigger = $('#emoji-bigger');
const boothCountdown = $('#booth-countdown');
const boothCountdownNumber = $('#booth-countdown-number');
const boothFx = $('#booth-fx');
const boothGestureLabel = $('#booth-gesture');
const boothDoodles = $('#booth-doodles');
const boothFilters = $('#booth-filters');
const boothAddTree = $('#booth-add-tree');
const boothLimitNote = $('#booth-limit-note');
const boothManage = $('#booth-manage');
const boothAutoHat = $('#booth-auto-hat');
const skeletonCanvas = $('#skeleton');
const gestureName = $('#gesture-name');
const helpButton = $('#help-btn');
const helpModal = $('#help-modal');
const toast = $('#toast');
const cursor = $('#hand-cursor');
const magicRing = $('#magic-ring');
const flashEl = $('#flash');
const loader = $('#loader');
const loaderTitle = $('.loader-title');
const loaderSub = $('.loader-sub');
const ritualHint = $('#ritual-hint');
const ritualSteps = $$('#ritual-steps li');
const skipButton = $('#skip-btn');
const resetButton = $('#reset-btn');
const themesEl = $('#themes');
const photoButton = $('#photo-btn');
const photoInput = $('#photo-input');
const photoCount = $('#photo-count');
const photoCallout = $('#photo-callout');
const calloutAdd = $('#callout-add');
const photoTools = $('#photo-tools');
const photoPrev = $('#photo-prev');
const photoNext = $('#photo-next');
const photoClose = $('#photo-close');
const photoDelete = $('#photo-delete');
const photoClear = $('#photo-clear');
const photoSound = $('#photo-sound');
const bgmBtn = $('#bgm-btn');
const bgmAudio = $('#bgm-audio');
const photoIndexLabel = $('#photo-index');
const focusScrim = $('#focus-scrim');
const dropVeil = $('#drop-veil');

// The module URL carries its own query (?debug=1), so read the page's too:
// composition options live on the visible address, hooks on the module URL.
const params = new URLSearchParams(window.location.search);
for (const [key, value] of new URLSearchParams(window.location.search)) {
  if (!params.has(key)) params.set(key, value);
}
const frameSearch = params;
// ?timing shows frame-rate / budget diagnostics in the console
const timing = params.has('timing');
const isMobile = window.matchMedia('(max-width: 760px)').matches;
// ?low / ?high force a quality tier; otherwise start high and drop after a
// frame-time check, which is what saves software-rendered VMs from stutter.
const forceLow = params.has('low');
const forceHigh = params.has('high');
// ?frame=vertical switches on the portrait recording layout (vertical.html).
// The card layout (vertical.html). ?frame= is still honoured for old links.
const frameModeValue = frameSearch.get('frame');
let verticalFrame = frameModeValue === 'vertical' || frameModeValue === 'card';
// Landscape windows on a laptop get a phone-sized 9:16 stage, but the tree
// should still be framed for a full portrait screen, not for a phone crop.
const framedMobile = verticalFrame && window.matchMedia('(orientation: portrait)').matches;
// Portrait crops need the tree pulled in: the default lands it as a small dot.
const zoomParam = Number.parseFloat(frameSearch.get('zoom'));
// Frame layout defaults: tuned so the lit tree fills the picture below the
// camera band (see README-vertical-recording.md).
const portraitZoom = THREE.MathUtils.clamp(
  Number.isFinite(zoomParam) ? zoomParam : 1.3,
  0.6,
  2,
);
// Optional composition nudges; both are no-ops on the original landscape page.
const frameY = Number.parseFloat(frameSearch.get('framey'));
// Two meanings: on vertical.html it is the extra lift for the look-at point;
// on recap.html main.js copies the portrait target from <html data-look-y>.
// Portrait zoom uses the default 42° vertical FOV; ?zoom= only moves the
// camera. Kept as a constant so the layout code below has one name for it.
const frameFitFov = NaN;
// Lift/lower the look-at point in fit mode (world units); the tree base is
// ~-2.9, the apex ~3.4.
const frameYOffset = Number.isFinite(frameY)
  ? frameY - 0.88
  : (Number.isFinite(Number.parseFloat(document.documentElement.dataset.lookY))
    ? Number.parseFloat(document.documentElement.dataset.lookY) - 0.88
    : 0);
const frameDistance = Number.parseFloat(frameSearch.get('framedist'));
// An explicit start=heart wins over a leftover ?skip=1 after a reload.
const startTree = frameSearch.get('start') === 'tree'
  || (frameSearch.get('start') !== 'heart' && frameSearch.get('skip') === '1');
const reduceQuality = forceLow || (!forceHigh && (isMobile || window.devicePixelRatio > 2.5));

const GESTURE_LABELS = {
  none: '待机',
  idle: '待机',
  open: '张开手掌',
  fist: '握拳',
  pinch: '捏合',
  peace: '剪刀手',
  point: '指向',
  heart: '双手比心',
  'two-open': '双手张开',
};

const STAGES = {
  idle: { step: 0, hint: '左手张开 · 空格开始' },
  intro: { step: 0, hint: '爱心落向树根' },
  trunk: { step: 1, hint: '树干凝聚 · 右手挥动' },
  grow: { step: 1, hint: '右手画圈 / 点击生长' },
  lights: { step: 2, hint: '左右来回扫 · 撒下彩灯' },
  finale: { step: 3, hint: '双手比心 · 空格炸开' },
  gallery: { step: 4, hint: '捏合看照片 · 握拳聚树' },
  browse: { step: 4, hint: '点击照片 · 放大浏览' },
};

const clamp = THREE.MathUtils.clamp;
const follow = (current, target, speed, dt) => current + (target - current) * (1 - Math.exp(-speed * dt));

/* ------------------------------------------------------------------ */
/* renderer                                                            */
/* ------------------------------------------------------------------ */

let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isMobile,
    alpha: true,
    powerPreference: 'high-performance',
  });
} catch (error) {
  $('#stage').innerHTML = '<p class="noscript">当前浏览器不支持 WebGL。</p>';
  throw error;
}

// Quality tiers: [pixelRatioCap, bloom resolution scale]
const QUALITY_TIERS = [
  { name: 'high', ratio: framedMobile ? 2 : 1.75, bloom: 1 },
  { name: 'medium', ratio: 1.25, bloom: 0.7 },
  { name: 'low', ratio: 1, bloom: 0.5 },
];
let qualityTier = forceLow ? 2 : 0;
const qualityProbe = [];

renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY_TIERS[qualityTier].ratio));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  verticalFrame && Number.isFinite(frameFitFov) ? frameFitFov : 42,
  window.innerWidth / window.innerHeight,
  0.1,
  220,
);
const CAMERA_TARGET = new THREE.Vector3(0, 0.88, 0);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

const defaultDistance = framedMobile ? 20.2 : 15.1;
const BASE_DISTANCE = Number.isFinite(frameDistance)
  ? frameDistance
  : (verticalFrame ? defaultDistance / portraitZoom : defaultDistance);
const bloomOverride = Number.parseFloat(params.get('bloom'));
const baseBloom = params.has('nobloom')
  ? 0
  : Number.isFinite(bloomOverride)
    ? THREE.MathUtils.clamp(bloomOverride, 0, 1.2)
    : (isMobile ? 0.34 : 0.35);
const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  baseBloom,
  0.32,
  0.48,
);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* ------------------------------------------------------------------ */
/* world                                                               */
/* ------------------------------------------------------------------ */

let themeIndex = 1;
const tree = new ChristmasTree(scene, THEMES[themeIndex], {
  particles: reduceQuality ? 30000 : 52000,
  garlandParticles: reduceQuality ? 1200 : 2400,
});
tree.setOpacity(0);
const environment = new Environment(scene, THEMES[themeIndex], {
  quality: reduceQuality ? 'low' : 'high',
});
environment.setStageVisible(false);
const snow = new Snowfall(scene, { count: reduceQuality ? 380 : 650 });
const fireworks = new Fireworks(scene);
fireworks.setTheme(THEMES[themeIndex]);
const effects = new ParticleEffects(scene, { quality: reduceQuality ? 'low' : 'high' });
effects.setTheme(THEMES[themeIndex]);
const galleryDecor = new GalleryDecor(tree.group, THEMES[themeIndex], {
  quality: reduceQuality ? 'low' : 'high',
});
const heart = new HeartField(scene, THEMES[themeIndex], {
  particles: reduceQuality ? 1800 : 3400,
});
const photos = new PhotoOrnaments(scene, camera, THEMES[themeIndex], tree.group, {
  onFocus: (photo) => handlePhotoFocus(photo),
});

photos.loadManifest('./assets/memories/manifest.json').then((loaded) => {
  if (loaded > 0) {
    updatePhotoUI();
  }
});

/* ------------------------------------------------------------------ */
/* UI: themes                                                          */
/* ------------------------------------------------------------------ */

THEMES.forEach((theme, index) => {
  const dot = document.createElement('button');
  dot.type = 'button';
  dot.className = 'theme-dot';
  dot.style.background = theme.accent;
  dot.style.color = theme.accent;
  dot.setAttribute('aria-label', `切换配色：${theme.name}`);
  dot.title = `${theme.name} · ${theme.en}`;
  dot.addEventListener('click', () => setTheme(index));
  themesEl.appendChild(dot);
});

const themeDots = Array.from(themesEl.children);

function setTheme(index) {
  themeIndex = (index + THEMES.length) % THEMES.length;
  const theme = THEMES[themeIndex];

  tree.setTheme(theme);
  environment.setTheme(theme);
  heart.setTheme(theme);
  photos.setTheme(theme);
  fireworks.setTheme(theme);
  effects.setTheme(theme);
  galleryDecor.setTheme(theme);

  const root = document.documentElement;
  root.style.setProperty('--accent', theme.accent);
  root.style.setProperty('--accent-soft', theme.accentSoft);
  root.style.setProperty('--accent-rgb', theme.accentRgb);

  themeDots.forEach((dot, i) => dot.classList.toggle('is-active', i === themeIndex));
}

/* ------------------------------------------------------------------ */
/* UI helpers                                                          */
/* ------------------------------------------------------------------ */

let toastTimer = 0;
let flashTimer = 0;

function showToast(message, duration = 2600) {
  toast.textContent = message;
  toast.classList.add('is-shown');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-shown'), duration);
}

// The vertical recording page mirrors the hint text into its own caption
// (the landscape ritual bar is hidden there). Declared before the scene
// constructs so anything can call it during boot.
const caption = {
  enabled: false,
  skip: false,
  hint: null,
  meter: null,
  count: null,

  edge: null,
  fittedStage: '',
};

const HINT_LABELS = {
  idle: '把右手伸到镜头前',
  idleSkip: '左手张开 · 开始',
  intro: '爱心落向树根',
  trunk: '树干凝聚',
  grow: '右手挥动 · 生长',
  lights: '拇指食指捏合 · 左右横扫',
  finale: '双手比心 · 炸开星云',
  gallery: '握拳聚树 · 张开放散',
  browse: '点击照片 · 放大浏览',
};

function syncVerticalCaption() {
  if (!caption.enabled) {
    // Portrait recordings: main.js copies ?frame=vertical from <html data-frame>.
    if (document.querySelector('.v-caption-hint')) enableVerticalLayout({ skip: false });
    return;
  }
  if (!caption.hint) return;
  const stage = caption.skip ? 'idle' : story.stage;
  const hint = (caption.skip && stage === 'idle' ? HINT_LABELS.idleSkip : HINT_LABELS[stage]) || '';
  if (caption.hint.textContent !== hint) caption.hint.textContent = hint;

  let ratio = null;
  let label = '';
  if (stage === 'lights') {
    const lit = clamp(story.sweepCount || 0, 0, 3);
    ratio = lit / 3;
    label = `${lit} / 3`;
  } else if (stage === 'grow' && !caption.skip) {
    // ?skip=1 jumps straight into the lit tree, so the growth meter is moot.
    const fill = clamp(story.fill || 0, 0, 1);
    ratio = fill;
    label = `${Math.round(fill * 100)}%`;
  }

  // The whole bar (number included) shows only while there is progress.
  caption.meter.parentElement.hidden = ratio === null;
  caption.meter.firstElementChild.style.width = `${Math.round((ratio || 0) * 100)}%`;
  caption.count.textContent = label;
  document.body.classList.toggle('tree-ready', ['finale', 'gallery', 'browse'].includes(stage));
  document.body.classList.toggle('stage-grow', stage === 'grow');
  document.body.classList.toggle('stage-lights', stage === 'lights');
  applyFrameFit();
}

/**
 * Called by the vertical page once the scene is live. It hides the
 * landscape HUD, pins the camera card to the top slot and mirrors the stage
 * hint into the caption between the camera and the tree.
 *
 * `zoom` scales how tightly the tree fills the bottom half of a portrait
 * screen (the desktop composition is tuned for a wide crop).
 */
function enableVerticalLayout({ skip = false, zoom = 1 } = {}) {
  document.body.classList.add('is-recording-vertical');
  camera.fov = 42 / clamp(zoom, 0.6, 1.8);
  camera.updateProjectionMatrix();
  // Card layout: keep the tree in view above the small card.
  if (verticalFrame) {
    state.targetY = 0.35;
    state.targetYTarget = 0.35;
  }
  // First write of the distance target after BASE_DISTANCE was computed:
  // start every take on the finished framing, whatever the initial guess.
  state.distanceTarget = BASE_DISTANCE;
  if (Math.abs(state.distance - (BASE_DISTANCE + 0.7)) > 6) state.distance = BASE_DISTANCE + 3.5;
  // Start slightly further out; skipStage() then pushes the camera in.
  if (skip) {
    state.distance = BASE_DISTANCE + 3.5;
    state.distanceTarget = BASE_DISTANCE + 3.5;
  }

  if (!caption.enabled) {
    // The switch is a one-way door once flipped.
    caption.enabled = true;
    caption.skip = skip;
    caption.hint = document.querySelector('.v-caption-hint');
    caption.meter = document.querySelector('.v-caption-meter');
    caption.count = document.querySelector('.v-caption-count');
    caption.edge = document.querySelector('.v-caption-edge');

    // Only the presence of the camera card drives the layout swap.
    new MutationObserver(() => {
      document.body.classList.toggle('has-camera', !cameraPanel.hidden);
      syncVerticalCaption();
    }).observe(cameraPanel, { attributes: true, attributeFilter: ['hidden'] });
  }

  document.body.classList.toggle('has-camera', !cameraPanel.hidden);
  syncVerticalCaption();
  resize();
  return true;
}

/**
 * Portrait framing (camera-card layout). The scene fills the whole screen and
 * the small camera card floats over the bottom, so no positional work is
 * needed: the tree is framed to end above the card by the camera aim.
 */
function applyFrameFit() {
  // Kept as a hook for the caption sync; the card layout needs no measurement.
}

// The card layouts aim at the tree as a whole, a little above its middle.
const cardAim = 0.35;
/** ?zoom= re-frames the scene (also used by rec.html's slider-free links). */
function setZoom(value) {
  const zoom = Number.parseFloat(value);
  if (!Number.isFinite(zoom)) return;
  camera.fov = 42 / THREE.MathUtils.clamp(zoom, 0.6, 2);
  camera.updateProjectionMatrix();
  resize();
}

function flash(duration = 700) {
  flashEl.classList.remove('is-active');
  void flashEl.offsetWidth;
  flashEl.classList.add('is-active');
  clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => flashEl.classList.remove('is-active'), duration);
}

function setLoader(visible, title, sub) {
  if (visible) {
    if (title) loaderTitle.textContent = title;
    if (sub) loaderSub.textContent = sub;
    loader.hidden = false;
  } else {
    loader.hidden = true;
  }
}

function openHelp() { helpModal.hidden = false; }
function closeHelp() { helpModal.hidden = true; }

helpButton.addEventListener('click', openHelp);
helpModal.addEventListener('click', (event) => {
  if (event.target.closest('[data-close]')) closeHelp();
});

/* ------------------------------------------------------------------ */
/* camera                                                              */
/* ------------------------------------------------------------------ */

const cameraLookY = verticalFrame ? 0.35 : 0.88;

const state = {
  yaw: 0,
  yawTarget: 0,
  pitch: 0.15,
  pitchTarget: 0.15,
  distance: BASE_DISTANCE + 3.5,
  distanceTarget: BASE_DISTANCE,
  targetY: cameraLookY,
  targetYTarget: cameraLookY,
};

/** Portrait card layout: keep the view on the tree for every phase. */
function fitAim(defaultY) {
  if (!verticalFrame) return defaultY;
  // The early phases used to look at the ground; with the card at the bottom
  // the tree must stay in the picture, so aim at the lower crown instead.
  return Math.max(defaultY, cardAim);
}

/** True while the photo booth is open; the camera holds perfectly still. */
let boothCameraLock = false;
/** Suppress transition punches for one call (used when the booth assembles). */
let suppressImpact = false;

function updateCamera(dt, time) {
  state.yaw += (state.yawTarget - state.yaw) * (1 - Math.exp(-3.4 * dt));
  state.pitch += (state.pitchTarget - state.pitch) * (1 - Math.exp(-3.4 * dt));
  state.distance += (state.distanceTarget - state.distance) * (1 - Math.exp(-2.2 * dt));
  state.targetY += (state.targetYTarget - state.targetY) * (1 - Math.exp(-2.0 * dt));

  // ?framey= lifts the look-at point so portrait framing can sit the tree low.
  const targetY = state.targetY + (Number.isFinite(frameYOffset) ? frameYOffset : 0);
  const yaw = state.yaw + Math.sin(time * 0.1) * 0.012;
  const pitch = state.pitch;
  // The booth needs a locked-off camera: no kick, no shake, whatever happened
  // in the gallery a moment ago.
  const locked = boothCameraLock;
  const distance = state.distance - (locked ? 0 : story.cameraKick);
  // Below a pixel of travel the shake only shows up as a per-frame jitter of
  // the fine background points, so let it settle to a true zero.
  const shake = locked ? 0 : (story.cameraShake < 0.0012 ? 0 : story.cameraShake);

  camera.position.set(
    Math.sin(yaw) * Math.cos(pitch) * distance + Math.sin(time * 37) * shake,
    targetY + Math.sin(pitch) * distance + Math.cos(time * 31) * shake * 0.62,
    Math.cos(yaw) * Math.cos(pitch) * distance,
  );
  camera.lookAt(0, targetY, 0);
}

const tracker = new HandTracker({
  video: cameraVideo,
  overlay: skeletonCanvas,
  onStage: (stage) => {
    if (stage === 'camera') {
      setLoader(true, '正在连接摄像头', '请在浏览器弹窗中允许访问');
    } else if (stage === 'model') {
      setLoader(true, '正在加载手势模型', '本地推理 · 画面不会离开这台设备');
    } else if (stage === 'ready') {
      setLoader(false);
    }
  },
  onUpdate: (latest) => {
    gestureName.textContent = latest ? (GESTURE_LABELS[latest.gesture] || GESTURE_LABELS.none) : GESTURE_LABELS.none;
    updateCursor(latest);
    if (typeof handleBoothHandUpdate === 'function') handleBoothHandUpdate(latest);
  },
});

function updateCursor(latest) {
  const show = latest && !['idle', 'intro'].includes(story.stage);
  if (!show) {
    cursor.classList.remove('is-visible');
    return;
  }
  const hand = latest.primary;
  cursor.style.left = `${hand.x * window.innerWidth}px`;
  cursor.style.top = `${hand.y * window.innerHeight}px`;
  cursor.classList.add('is-visible');
}

async function startCamera(options = {}) {
  if (tracker.running) return;

  if (!window.isSecureContext) {
    showToast('摄像头需要 HTTPS 或 localhost 环境', 5000);
    return;
  }

  // Hold the ritual while the model loads, so the first gesture can actually
  // start the story instead of joining halfway through. Never when the scene
  // is already under way (start=tree): a paused story also freezes the camera
  // move, which left the tree a distant dot while the model warmed up.
  story.paused = story.stage === 'idle' && !verticalFrame;
  cameraButton.disabled = true;
  setLoader(true, '正在连接摄像头', '请在浏览器弹窗中允许访问');

  try {
    await tracker.start(options);
    cameraPanel.hidden = false;
    cameraPanel.classList.add('is-tracking');
    cameraButton.classList.add('is-live');
    cameraButton.querySelector('.pill-label').textContent = '手势已开启';
    gestureName.textContent = GESTURE_LABELS.none;
    showToast('手势已就绪 · 点预览里的「合照」可放大镜头自拍', 4200);
  } catch (error) {
    console.error(error);
    setLoader(false);
    tracker.stop();
    let message = '手势识别启动失败，请刷新页面重试';
    if (error && error.name === 'NotAllowedError') {
      message = '摄像头权限被拒绝，可在地址栏的权限设置里重新允许';
    } else if (error && error.name === 'NotFoundError') {
      message = '没有找到摄像头，仍可拖动画面浏览';
    } else if (!window.isSecureContext) {
      message = '摄像头只在 localhost 或 HTTPS 下可用';
    } else if (error instanceof TypeError || /fetch|wasm|model/i.test(String(error))) {
      message = '手势模型加载失败，请检查 vendor 文件是否完整';
    }
    showToast(message, 6000);
  } finally {
    cameraButton.disabled = false;
    // A hard start (?start=tree) may have run while the model was loading;
    // resume whichever phase it is in instead of rewinding to the ritual.
    story.paused = false;
    cameraPanel.hidden = !tracker.running;
    cameraPanel.classList.toggle('is-tracking', tracker.running);
  }
}

function stopCamera() {
  closeBooth({ silent: true });
  tracker.stop();
  story.paused = false;
  cameraPanel.hidden = true;
  cameraPanel.classList.remove('is-tracking');
  cameraButton.classList.remove('is-live');
  cameraButton.querySelector('.pill-label').textContent = '开启手势控制';
  cursor.classList.remove('is-visible');
  magicRing.classList.remove('is-active');
  if (story.stage === 'browse') photos.close();
  showToast('手势控制已关闭', 2000);
}

cameraButton.addEventListener('click', () => {
  if (tracker.running) stopCamera();
  else startCamera();
});
cameraClose.addEventListener('click', stopCamera);

/* ------------------------------------------------------------------ */
/* story                                                               */
/* ------------------------------------------------------------------ */

const story = {
  stage: 'idle',
  timer: 0,
  full: false,
  fill: 0,
  lightFill: 0,
  gestureHeat: 0,
  magicEnergy: 0,
  magicTimestamp: -1,
  heartHold: 0,
  bothOpenHold: 0,
  pinchArmedAt: 0,
  pinchCooldown: 0,
  wasPinching: false,
  lastOpenSeen: 0,
  lastWideSeen: 0,
  lastSeen: 0,
  lastChangeAt: 0,
  prevX: undefined,
  prevY: undefined,
  detectionPrice: 1 / 30,
  heartExploded: false,
  heartExplodeAt: 0,
  cameraKick: 0,
  cameraShake: 0,
  bloomBoost: 0,
  paused: false,
  galleryAssembled: false,
  galleryGatherHold: 0,
  galleryScatterHold: 0,
  galleryLockUntil: 0,
  galleryAutoDone: false,
  galleryPrevX: undefined,
  galleryWasPinching: false,
  galleryPinchArmedAt: 0,
  galleryPinchCooldown: 0,
  photoCloseHold: 0,
  peaceSince: 0,
  peaceArmed: false,
  lastGrowthFx: 0,
  lastLightFx: 0,
  hintAt: 0,
};

const magic = {
  centerX: null,
  centerY: null,
  angle: null,
};

// A closed fist swept across the frame sprinkles lights over the tree.
const sweepDetector = new SweepDetector();

/**
 * Debug only: while ?debug scripts a sweep, feed the detector a hand moving
 * side to side instead of the real one.
 */
function scriptedSweepHand(hand, dt) {
  if (!window.__sweepScript) return hand;
  const script = window.__sweepScript;
  // Alternate the replayed strokes so the debug path matches a real zig-zag.
  const forward = [0.18, 0.28, 0.38, 0.48, 0.58, 0.7, 0.82];
  const curve = (script.stroke || 0) % 2 === 0 ? forward : [...forward].reverse();
  script.elapsed = (script.elapsed || 0) + dt;
  const slot = 0.05;
  const total = slot * curve.length;
  if (script.elapsed >= total) {
    script.elapsed -= total;
    script.remaining -= 1;
    script.stroke = (script.stroke || 0) + 1;
    script.frame = 0;
    if (script.remaining <= 0) window.__sweepScript = null;
  } else {
    script.frame = Math.min(curve.length - 1, Math.floor(script.elapsed / slot));
    script.x = curve[script.frame];
  }
  return { ...(hand || {}), gesture: 'open', count: 5, x: script.x ?? 0.18, y: 0.5 };
}

/** Keep the light progress hint short and gesture-agnostic. */
function nextSweepHint() {
  const pct = Math.round(story.lightFill * 100);
  if (story.lightFill >= 1) return '彩灯已点亮';
  return `撒下彩灯 · ${pct}%`;
}

/** Apply one sprinkle: light a third of the tree and shower it with stars. */
function applySweep(sweep, now) {
  story.sweepCount = (story.sweepCount || 0) + 1;
  const from = story.lightFill;
  story.lightFill = Math.min(1, story.lightFill + 1 / 3);
  tree.setLights(story.lightFill);
  emitLightSnow(sweep.from, sweep.to);
  emitLightBurst(from, story.lightFill - from);
  impact(0.8, { bloom: 0.12, shake: 0.03, flashMs: 200 });
  ritualHint.textContent = nextSweepHint();
  story.hintAt = now + 1200;
}

/** Snowflakes drifting down onto the tree where the hand let go. */
function emitLightSnow(fromX, toX) {
  const theme = THEMES[themeIndex];
  const colors = theme.lights || ['#ffd84f', '#55d6ff', theme.accent, '#fff4d6'];
  const steps = 11;
  for (let i = 0; i < steps; i += 1) {
    const t = steps === 1 ? 0.5 : i / (steps - 1);
    const x = (fromX + (toX - fromX) * t - 0.5) * 4.2;
    const y = 3.2 - Math.abs(t - 0.5) * 0.45;
    effects.shower(new THREE.Vector3(x, y, -0.3 + (t - 0.5) * 0.7), {
      count: 120,
      radius: 1.25,
      speed: 0.9,
      size: 0.115,
      life: 2.4,
      colors,
    });
  }
}

let pendingLightBurst = null;

function setStage(stage) {
  story.stage = stage;
  // The stray-particle halo is part of the tree still being built; the
  // scattered cloud (gallery, not assembled) keeps its own particles.
  if (stage === 'finale') tree.setHalo(false);
  else if (stage === 'gallery' || stage === 'browse') tree.setHalo(!story.galleryAssembled);
  else if (stage !== 'idle') tree.setHalo(true);
  story.timer = 0;
  const info = STAGES[stage];
  ritualHint.textContent = info.hint;
  ritualSteps.forEach((el, index) => {
    el.classList.toggle('is-active', index === info.step);
    el.classList.toggle('is-done', index < info.step);
  });
  if (stage === 'gallery') {
    ritualHint.textContent = story.galleryAssembled ? '张开放散 · 捏合看照片' : '捏合看照片 · 握拳聚树';
  }
  document.body.dataset.stage = stage;
  document.body.classList.toggle('stage-lights', stage === 'lights');
  document.body.classList.toggle('stage-grow', stage === 'grow');
  updateActionLabel();
  syncPhotoTools();
  syncVerticalCaption();
}

setInterval(() => syncVerticalCaption(), 240);

function resetMagic() {
  magic.centerX = null;
  magic.centerY = null;
  magic.angle = null;
  magicRing.classList.remove('is-active');
}

function effectColors(extra = []) {
  const theme = THEMES[themeIndex];
  return [theme.accent, theme.spark, theme.star || '#fff4fd', theme.baubleA, ...extra];
}

/** A short camera punch + bloom bloom, used by every big gesture transition. */
function impact(strength = 1, { bloom = 0.14, shake = 0.035, flashMs = 420 } = {}) {
  // While a photo is being framed the camera is locked and the screen must not
  // flash: any transition that happens behind the booth stays invisible.
  if (boothCameraLock || suppressImpact) return;
  story.cameraKick = Math.max(story.cameraKick, 0.58 * strength);
  story.cameraShake = Math.max(story.cameraShake, shake * strength);
  story.bloomBoost = Math.max(story.bloomBoost, bloom * strength);
  if (flashMs) flash(flashMs);
}

/* --- continuous beats ------------------------------------------------ */

function startIntro() {
  if (story.stage !== 'idle' && story.stage !== 'intro') return;
  if (story.stage === 'idle') {
    tree.reset();
    effects.clear();
  }
  story.heartExploded = false;
  story.heartExplodeAt = 0;
  story.cameraKick = 0;
  story.cameraShake = 0;
  heart.beginFall(1.15);
  tree.setOpacity(0);
  state.distanceTarget = BASE_DISTANCE - 0.6;
  state.targetYTarget = fitAim(-0.5);
  flash(0.2);
  setStage('intro');
}

/** The tiny heart lands, then shatters into a dense, slow-drifting spark cloud. */
function triggerHeartExplosion({ instant = false } = {}) {
  if (story.heartExploded) return;
  story.heartExploded = true;
  story.heartExplodeAt = story.timer;
  if (instant) heart.landNow();
  heart.explode();
  if (story.stage === 'intro') ritualHint.textContent = '爱心炸裂 · 星尘凝聚';

  const origin = new THREE.Vector3(0, -2.42, 0);
  const base = new THREE.Vector3(0, -2.9, 0);
  effects.clear();
  effects.burst(origin, {
    count: 780,
    speed: 3.8,
    size: 0.042,
    life: 2.3,
    gravity: 1.8,
    upBias: 0.55,
    colors: ['#ffb2d4', '#ffe4b0', THEMES[themeIndex].spark, '#ffffff'],
    ring: false,
  });
  effects.burst(origin, {
    count: 220,
    speed: 7.2,
    size: 0.024,
    life: 1.6,
    gravity: 0.8,
    colors: ['#ffd6e8', '#fff2cf', '#ffffff'],
    ring: false,
  });
  effects.rise(base, {
    count: 240,
    radius: 0.45,
    height: 1.6,
    size: 0.026,
    life: 1.35,
    colors: ['#ffd6a0', THEMES[themeIndex].spark, '#ffb2d4'],
    ring: false,
  });
  effects.groundRipple(base, {
    color: THEMES[themeIndex].spark,
    maxRadius: 4.2,
    duration: 1.5,
    opacity: 0.32,
  });
  impact(0.9, { bloom: 0.14, shake: 0.045, flashMs: 320 });
}

/** After the burst: only the bottom section of the trunk is allowed to form. */
function enterTrunk() {
  if (story.stage !== 'intro' && story.stage !== 'trunk') return;
  if (!story.heartExploded) triggerHeartExplosion({ instant: true });

  resetMagic();
  environment.setStageVisible(false);
  tree.setOpacity(1);
  tree.showTrunkSegment();
  tree.setGrow(0);
  tree.setLights(0);
  story.fill = 0;
  story.lightFill = 0;
  state.distanceTarget = BASE_DISTANCE + 0.15;
  state.targetYTarget = fitAim(-0.95);

  const base = new THREE.Vector3(0, -2.92, 0);
  effects.rise(base, {
    count: 560,
    radius: 0.7,
    height: 2.4,
    size: 0.042,
    life: 1.9,
    colors: [THEMES[themeIndex].spark, THEMES[themeIndex].baubleB, THEMES[themeIndex].accent],
    ring: false,
  });
  effects.groundRipple(base, {
    color: THEMES[themeIndex].spark,
    maxRadius: 3.4,
    duration: 1.4,
    opacity: 0.28,
  });
  impact(0.72, { bloom: 0.12, shake: 0.035, flashMs: 320 });
  setStage('trunk');
}

/** Right-hand wave: the stump sends a shuttle of star dust up into the canopy. */
function enterGrow() {
  if (!['idle', 'intro', 'trunk'].includes(story.stage)) return;
  resetMagic();
  heart.reset();
  environment.setStageVisible(true);
  tree.beginFoliage();
  tree.setOpacity(1);
  tree.setGrow(0);
  tree.setLights(0);
  story.fill = 0;
  story.lightFill = 0;
  state.distanceTarget = BASE_DISTANCE;
  state.targetYTarget = fitAim(0.88);

  const base = new THREE.Vector3(0, -2.75, 0);
  effects.rise(base, {
    count: 1050,
    radius: 1.55,
    height: 6.4,
    size: 0.052,
    life: 2.4,
    colors: effectColors([THEMES[themeIndex].baubleB]),
    ring: true,
  });
  effects.warp(new THREE.Vector3(0, 0.3, 0), {
    count: 420,
    radius: 4.2,
    speed: 3.6,
    size: 0.034,
    life: 1.7,
    colors: effectColors(),
    ring: false,
  });
  impact(0.95, { bloom: 0.15, shake: 0.05, flashMs: 380 });
  setStage('grow');
}

/** Foliage is complete. The hand keeps moving and the lights pour down. */
function enterLights() {
  if (['finale', 'gallery', 'browse'].includes(story.stage)) return;
  story.fill = 1;
  story.lightFill = 0;
  story.magicTimestamp = -1;
  heart.reset();
  tree.setOpacity(1);
  tree.opacity = 1;
  tree.snapGrow(1, { animate: false });
  tree.setGrow(1);
  tree.setLights(0);
  story.sweepCount = 0;
  resetMagic();

  const crown = new THREE.Vector3(0, 1.7, 0);
  effects.burst(crown, {
    count: 980,
    speed: 6.4,
    size: 0.07,
    life: 2.6,
    gravity: 0.9,
    upBias: 0.2,
    colors: effectColors([THEMES[themeIndex].high]),
    ring: true,
  });
  effects.shower(new THREE.Vector3(0, 1.0, 0), {
    count: 620,
    radius: 3.6,
    speed: 1.35,
    size: 0.045,
    life: 2.6,
    colors: [THEMES[themeIndex].spark, THEMES[themeIndex].accent, '#ffffff'],
  });
  effects.ring(new THREE.Vector3(0, 0.8, 0), {
    color: THEMES[themeIndex].accent,
    maxRadius: 7.4,
    duration: 1.7,
    opacity: 0.28,
    delay: 0.12,
  });
  impact(1.1, { bloom: 0.18, shake: 0.06, flashMs: 450 });
  setStage('lights');
}

/** The last light lands; let the whole tree exhale before the star wish. */
function enterWish() {
  if (['finale', 'gallery', 'browse'].includes(story.stage)) return;
  story.lightFill = 1;
  story.magicTimestamp = -1;
  story.heartHold = 0;
  tree.setLights(1);
  tree.revealStar();
  state.distanceTarget = BASE_DISTANCE;
  resetMagic();

  effects.burst(new THREE.Vector3(0, TREE_APEX_Y + 0.24, 0), {
    count: 260,
    speed: 2.6,
    size: 0.036,
    life: 1.7,
    gravity: 0.35,
    upBias: 0.2,
    colors: [THEMES[themeIndex].star, THEMES[themeIndex].spark, '#ffffff'],
    ring: false,
  });

  effects.burst(new THREE.Vector3(0, 0.1, 0), {
    count: 620,
    speed: 4.2,
    size: 0.052,
    life: 2.2,
    gravity: 0.65,
    colors: effectColors(),
    ring: true,
  });
  effects.ring(new THREE.Vector3(0, 0.1, 0), {
    color: THEMES[themeIndex].spark,
    maxRadius: 6.8,
    duration: 1.4,
    opacity: 0.22,
    delay: 0.1,
  });
  impact(0.7, { bloom: 0.1, shake: 0.028, flashMs: 300 });
  setStage('finale');
  showToast('彩灯填满 · 圣诞星已点亮', 2300);
}

function enterGallery() {
  if (story.stage !== 'finale' && story.stage !== 'gallery') return;
  resetMagic();
  heart.reset();

  tree.setOpacity(1);
  tree.opacity = 1;
  tree.snapGrow(1, { animate: false });
  tree.setGrow(1);
  tree.setLights(1);
  tree.revealStar();
  tree.setScatter(true);

  galleryDecor.show();
  galleryDecor.setScatter(true);
  photos.enterGallery(0.12);
  fireworks.startShow();

  story.galleryAssembled = false;
  story.galleryGatherHold = 0;
  story.galleryScatterHold = 0;
  story.galleryLockUntil = performance.now() + 850;
  story.galleryAutoDone = false;
  story.galleryWasPinching = false;
  story.galleryPinchArmedAt = 0;
  story.galleryPinchCooldown = performance.now() + 900;
  state.distanceTarget = BASE_DISTANCE + (isMobile ? 1.0 : 0.7);
  state.targetYTarget = fitAim(0.6);
  setStage('gallery');
  if (!photos.count) photoButton.classList.add('is-attention');
  showToast('移动手掌旋转 · 捏合看照片 · 握拳聚树', 4600);

  const center = new THREE.Vector3(0, 0.55, 0);
  effects.clear();
  effects.burst(center, {
    count: 2100,
    speed: 9.2,
    size: 0.072,
    life: 3.0,
    gravity: 0.65,
    upBias: 0.15,
    colors: effectColors(['#ffffff']),
    ring: true,
  });
  effects.warp(center, {
    count: 1150,
    radius: 6.2,
    speed: 5.4,
    size: 0.042,
    life: 2.4,
    colors: effectColors(['#fffaf0']),
    ring: false,
  });
  impact(1.7, { bloom: 0.28, shake: 0.11, flashMs: 560 });
}

function setGalleryState(assembled) {
  if (boothCameraLock) return;
  if (story.galleryAssembled === assembled) return;
  story.galleryAssembled = assembled;
  story.galleryGatherHold = 0;
  story.galleryScatterHold = 0;
  story.galleryLockUntil = performance.now() + 450;
  // Once the viewer has interacted, don't let the idle demo override them.
  story.galleryAutoDone = true;

  tree.setOpacity(1);
  tree.setScatter(!assembled);
  // A formed tree is a clean silhouette; the loose halo of same-coloured
  // particles around it only makes sense while it is still a cloud.
  tree.setHalo(!assembled);
  galleryDecor.setScatter(!assembled);
  photos.setGalleryAssembled(assembled);

  const center = new THREE.Vector3(0, 0.55, 0);
  effects.clear();
  if (assembled) {
    effects.warp(center, {
      count: 1450,
      radius: 6.0,
      speed: 5.8,
      size: 0.042,
      life: 2.3,
      colors: effectColors([THEMES[themeIndex].spark]),
      ring: true,
    });
    impact(1.1, { bloom: 0.16, shake: 0.05, flashMs: 380 });
    ritualHint.textContent = '张开放散 · 捏合看照片';
    updateActionLabel();
  } else {
    effects.burst(center, {
      count: 1900,
      speed: 8.4,
      size: 0.07,
      life: 2.9,
      gravity: 0.7,
      upBias: 0.1,
      colors: effectColors(['#ffffff']),
      ring: true,
    });
    impact(1.35, { bloom: 0.22, shake: 0.085, flashMs: 480 });
    ritualHint.textContent = '捏合看照片 · 握拳聚树';
    updateActionLabel();
  }
  syncPhotoTools();
}

function updateGallery(latest, dt) {
  const hands = latest?.hands || [];
  const now = performance.now();

  const lead = hands.find((hand) => hand.gesture === 'open') || hands[0];

  // A moving palm spins the whole card, light and photo constellation.
  // Using horizontal velocity (rather than absolute position) means the cloud
  // slows down when the hand rests and spins when the hand moves.
  if (lead) {
    if (story.galleryPrevX !== undefined) {
      const vx = (lead.x - story.galleryPrevX) / Math.max(dt, 0.016);
      tree.userSpin = THREE.MathUtils.clamp(vx * 1.15, -2.6, 2.6);
    }
    story.galleryPrevX = lead.x;
  } else {
    story.galleryPrevX = undefined;
  }

  if (latest?.heart?.active || now < story.galleryLockUntil) return;

  const fist = hands.some((hand) => hand.gesture === 'fist' || hand.count === 0);
  const pinching = !fist && hands.some((hand) => hand.pinch < 0.33);
  const open = hands.some((hand) => hand.count >= 3 && hand.pinch > 0.46) || Boolean(latest?.bothOpen);

  // While the photo booth is open the very same palm is driving the shutter, so
  // the gallery must stop reacting: otherwise the tree keeps gathering and
  // scattering behind the preview, and every swap kicks the camera.
  if (boothState.open) return;

  // Pinch opens a photograph from the cloud.
  if (pinching && !story.galleryWasPinching) {
    story.galleryPinchArmedAt = now;
  }
  if (!pinching && story.galleryWasPinching) {
    const held = now - story.galleryPinchArmedAt;
    if (held > 140 && now > story.galleryPinchCooldown && photos.count) {
      story.galleryPinchCooldown = now + 700;
      story.galleryWasPinching = pinching;
      story.galleryGatherHold = 0;
      beginBrowse();
      focusPhotoWithFX(null, 1);
      return;
    }
  }
  story.galleryWasPinching = pinching;

  if (!story.galleryAssembled) {
    // A closed fist gathers the tree. If there are no photos yet, pinch also
    // works as the legacy gather gesture.
    const gathering = fist || (pinching && !photos.count);
    story.galleryGatherHold = gathering ? story.galleryGatherHold + dt : 0;
    story.galleryScatterHold = 0;
    if (story.galleryGatherHold > 0.18) setGalleryState(true);
  } else {
    story.galleryScatterHold = open ? story.galleryScatterHold + dt : 0;
    story.galleryGatherHold = 0;
    if (story.galleryScatterHold > 0.24) setGalleryState(false);
  }
}

function beginBrowse() {
  if (story.stage === 'browse') return;
  resetMagic();
  story.wasPinching = false;
  story.bothOpenHold = 0;
  story.photoCloseHold = 0;
  story.pinchArmedAt = performance.now() + 700;
  state.distanceTarget = BASE_DISTANCE + 0.6;
  setStage('browse');
}

/* --- gestures accelerate the sequence -------------------------------- */

function noteGesture(latest, dt) {
  const now = performance.now();
  const hands = latest?.hands || [];
  story.detectionPrice = Math.max(1 / 60, Math.min(dt, 0.2));

  const lead = hands[0];
  const moving = lead && story.prevX !== undefined
    ? Math.hypot(lead.x - story.prevX, lead.y - story.prevY)
    : 0;

  // any deliberate hand motion feeds the tree growth
  if (lead && now - story.lastOpenSeen < 400 && moving > 0.006) {
    story.lastChangeAt = now;
    story.gestureHeat = Math.min(1.4, story.gestureHeat + 0.05);
  }

  story.prevX = lead ? lead.x : undefined;
  story.prevY = lead ? lead.y : undefined;
  if (lead && ['open', 'pinch', 'point', 'peace'].includes(lead.gesture)) story.lastOpenSeen = now;

  const hold = (key, active) => {
    story[key] = active
      ? story[key] + story.detectionPrice
      : Math.max(0, story[key] - story.detectionPrice * 2);
  };

  const heartActive = Boolean(latest?.heart?.active);
  const openHands = hands.filter((hand) => hand.count >= 3).length >= 2;
  // Two hands making a heart are also technically "open" — don't read that as
  // the come-in gesture for the photo album.
  const wideOpen = Boolean(latest?.bothOpen) || (openHands && !heartActive);
  hold('heartHold', heartActive);
  hold('bothOpenHold', wideOpen);
  if (wideOpen) story.lastWideSeen = now;
}

function updateCursorRing(latest) {
  const hands = latest?.hands || [];
  const hand = hands.find((item) => item.side === 'right') || hands[0];
  if (!hand) {
    magicRing.classList.remove('is-active');
    return;
  }
  magicRing.classList.add('is-active');
  magicRing.style.left = `${hand.x * window.innerWidth}px`;
  magicRing.style.top = `${hand.y * window.innerHeight}px`;
}

function updateMagic(hand, dt, timestamp, target = 'fill') {
  if (story.magicTimestamp === timestamp) return;
  story.magicTimestamp = timestamp;

  const x = hand.x;
  const y = hand.y;

  if (magic.centerX === null) {
    magic.centerX = x;
    magic.centerY = y;
  }
  magic.centerX += (x - magic.centerX) * 0.045;
  magic.centerY += (y - magic.centerY) * 0.045;

  const dx = x - magic.centerX;
  const dy = y - magic.centerY;
  const radius = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);

  if (magic.angle !== null && radius > 0.024) {
    const delta = Math.atan2(Math.sin(angle - magic.angle), Math.cos(angle - magic.angle));
    if (Math.abs(delta) > 0.0015 && Math.abs(delta) < 0.55) {
      const amount = Math.abs(delta) / (Math.PI * 2) * (target === 'lightFill' ? 0.17 : 0.15);
      story[target] = clamp(story[target] + amount, 0, 1);
      story.magicEnergy = Math.min(1, story.magicEnergy + dt * 2.4);
      story.gestureHeat = Math.min(1.4, story.gestureHeat + Math.abs(delta) * 1.5);
      if (target === 'fill') tree.setGrow(story.fill);
      else tree.setLights(story.lightFill);
    }
  }

  magic.angle = angle;
  story.magicEnergy = Math.max(0, story.magicEnergy - dt * 0.5);
}

function updatePinchBrowse(latest) {
  const now = performance.now();
  const hands = latest?.hands || [];
  // One hand can pinch even if the other hand is still in frame. A fist is
  // reserved for closing the viewer, so it must not read as a pinch.
  const fist = hands.some((hand) => hand.gesture === 'fist' || hand.count === 0);
  const pinching = !fist && hands.some((hand) => hand.pinch < 0.34);

  if (pinching && !story.wasPinching) {
    story.pinchArmedAt = now;
  }

  if (!pinching && story.wasPinching) {
    const held = now - story.pinchArmedAt;
    if (held > 170 && now > story.pinchCooldown) {
      story.pinchCooldown = now + 720;
      if (!photos.count) {
        showToast('先添加照片，再捏合浏览', 3200);
        photoButton.classList.add('is-attention');
      } else {
        focusPhotoWithFX(null, 1);
        photoButton.classList.remove('is-attention');
        showToast(`照片 ${photos.focusIndex + 1} / ${photos.count} · 捏合切换 · 握拳收起`, 2400);
      }
    }
  }

  story.wasPinching = pinching;
}

function growthFeedbackOrigin(progress) {
  const t = clamp(-0.12 + progress * 1.14, 0, 1);
  return new THREE.Vector3(0, TREE_BASE_Y + t * TREE_HEIGHT * 0.84, 0);
}

function emitGrowthSparks() {
  const now = performance.now();
  if (now - story.lastGrowthFx < 240) return;
  story.lastGrowthFx = now;
  const origin = growthFeedbackOrigin(story.fill);
  effects.rise(origin, {
    count: 42,
    radius: 0.55,
    height: 1.1,
    size: 0.027,
    life: 0.95,
    colors: effectColors([THEMES[themeIndex].high, '#ffffff']),
    ring: false,
  });
  tree.triggerBurst(0.035);
}

function emitLightSparks() {
  const now = performance.now();
  if (now - story.lastLightFx < 240) return;
  story.lastLightFx = now;
  const t = 1 - story.lightFill * 0.99;
  const origin = new THREE.Vector3(0, TREE_BASE_Y + t * TREE_HEIGHT, 0);
  const theme = THEMES[themeIndex];
  effects.burst(origin, {
    count: 34,
    speed: 2.1,
    size: 0.032,
    life: 0.9,
    gravity: 0.6,
    upBias: 0.15,
    colors: theme.lights || ['#ffd84f', '#55d6ff', theme.accent, '#fff4d6'],
    ring: false,
  });
}

/** Bottom-to-top sweep used when a double tap lights a whole band. */
function emitLightBurst(fromFill, amount) {
  const theme = THEMES[themeIndex];
  const colors = theme.lights || ['#ffd84f', '#55d6ff', theme.accent, '#fff4d6'];
  const steps = 7;
  for (let i = 0; i < steps; i += 1) {
    const t = clamp(fromFill + amount * (i / steps), 0, 1);
    const y = TREE_BASE_Y + (1 - t * 0.99) * TREE_HEIGHT;
    const radius = 0.28 + t * 1.05;
    effects.rise(new THREE.Vector3(0, y, 0), {
      count: 58,
      radius,
      height: 0.9,
      size: 0.03,
      life: 0.95,
      colors,
      ring: true,
    });
  }
  // A single bright halo at the band that was lit.
  const top = clamp(fromFill + amount, 0, 1);
  effects.burst(new THREE.Vector3(0, TREE_BASE_Y + (1 - top * 0.99) * TREE_HEIGHT, 0), {
    count: 90,
    speed: 2.6,
    size: 0.034,
    life: 1.1,
    gravity: 0.5,
    upBias: 0.35,
    colors,
    ring: true,
  });
}

/** Small confirmation pulse for the first tap of a double tap. */
function pulseTapFeedback(hand) {
  if (!hand) return;
  magicRing.classList.add('is-tap');
  magicRing.style.left = `${hand.x * window.innerWidth}px`;
  magicRing.style.top = `${hand.y * window.innerHeight}px`;
  window.clearTimeout(pulseTapFeedback.timer);
  pulseTapFeedback.timer = window.setTimeout(() => magicRing.classList.remove('is-tap'), 260);
  const theme = THEMES[themeIndex];
  effects.burst(new THREE.Vector3(0, TREE_APEX_Y - 0.6, 0), {
    count: 16,
    speed: 0.9,
    size: 0.022,
    life: 0.5,
    gravity: 0.2,
    upBias: 0.4,
    colors: theme.lights || [theme.accent],
    ring: false,
  });
}

/* --- per-frame story update ----------------------------------------- */

function updateStory(dt, time) {
  if (story.paused) {
    // Idle camera card only: let the view settle so nothing freezes mid-move.
    state.distance += (state.distanceTarget - state.distance) * (1 - Math.exp(-2.2 * dt));
    state.targetY += (state.targetYTarget - state.targetY) * (1 - Math.exp(-2.0 * dt));
    return;
  }
  story.timer += dt;
  const latest = tracker.latest;
  const now = performance.now();

  if (latest) noteGesture(latest, dt);

  const handMotion = latest ? now - (story.lastChangeAt || 0) < 340 : false;
  const hand = latest?.hands?.find((item) => item.side === 'right')
    || latest?.hands?.find((item) => item.gesture !== 'none')
    || latest?.primary;
  const fastFactor = params.has('fast') ? 0.16 : 0;
  const bothOpen = Boolean(latest?.bothOpen) || story.bothOpenHold > 0.28;

  switch (story.stage) {
    case 'idle': {
      const leftOpen = latest?.hands?.some((item) => item.side === 'left' && item.count >= 3);
      const anyOpen = latest?.hands?.some((item) => item.count >= 3);
      if (leftOpen || anyOpen || (handMotion && story.timer > 0.5)) startIntro();
      break;
    }

    case 'intro': {
      heart.setFallSpeed(1.15 + (handMotion ? 0.12 : 0));

      if (!story.heartExploded) {
        if (heart.fall >= 0.995 || story.timer > 3.6) triggerHeartExplosion();
      } else if (story.timer - story.heartExplodeAt > 0.55) {
        enterTrunk();
      }
      break;
    }

    case 'trunk': {
      // Let the stump settle; the first wave sends foliage upward.
      if (handMotion && story.timer > 0.9) enterGrow();
      break;
    }

    case 'grow': {
      const fillBefore = story.fill;
      if (hand) {
        updateMagic(hand, dt, latest?.timestamp ?? now, 'fill');
        updateCursorRing(latest);
      } else {
        magic.angle = null;
        story.magicEnergy = Math.max(0, story.magicEnergy - dt);
        magicRing.classList.remove('is-active');
      }

      // Nothing moves unless a hand or the keyboard/mouse action drives it.
      story.fill = Math.min(
        1,
        story.fill + dt * (story.magicEnergy * 0.12 + story.gestureHeat * 0.085 + fastFactor * 0.06),
      );
      tree.setGrow(story.fill);
      if (story.fill > fillBefore + 0.0002) emitGrowthSparks();
      if (now > story.hintAt) {
        story.hintAt = now + 220;
        // The per-frame text has to agree with the finished state, otherwise it
        // overwrites the "leaves done" message on the next tick.
        ritualHint.textContent = story.fill >= 1
          ? '树叶已完成 · 撒下彩灯'
          : `画圈 / 点击 · 树叶 ${Math.round(story.fill * 100)}%`;
      }

      // The leaves finish here; the lights wait for a deliberate gesture so
      // the tree never jumps ahead on its own.
      if (story.fill >= 1) {
        if (!story.growCompleteShown) {
          story.growCompleteShown = true;
          showToast('手掌左右来回扫 · 撒下彩灯（三次）', 3400);
        }
        // The sprinkle also works right here, without entering the lights
        // stage first, so one sweep is enough after the leaves finish.
        const sweepHere = sweepDetector.update(scriptedSweepHand(hand, dt), now);
        if (sweepHere) {
          enterLights();
          applySweep(sweepHere, now);
          // The hand is still moving when the stage flips. Forget the stroke so
          // the first sweep inside the lights stage is measured from wherever
          // the hand is next seen, not from the tail of this one.
          sweepDetector.reanchor(null, now);
          break;
        }
      }
      break;
    }

    case 'lights': {
      const lightBefore = story.lightFill;

      // ---- any hand swept across the frame: sprinkle the lights ----
      const sweepHand = scriptedSweepHand(hand, dt);
      const sweep = sweepDetector.update(sweepHand, now);
      if (sweep) applySweep(sweep, now);

      if (hand) {
        updateMagic(hand, dt, latest?.timestamp ?? now, 'lightFill');
        updateCursorRing(latest);
      } else {
        magic.angle = null;
        story.magicEnergy = Math.max(0, story.magicEnergy - dt);
        magicRing.classList.remove('is-active');
      }

      // Only the sweeps (or the keyboard/click fallback) add lights now.
      story.lightFill = Math.min(
        1,
        story.lightFill + dt * (story.magicEnergy * 0.02 + fastFactor * 0.06),
      );
      tree.setLights(story.lightFill);
      if (story.lightFill > lightBefore + 0.0002) emitLightSparks();
      if (now > story.hintAt) {
        story.hintAt = now + 220;
        ritualHint.textContent = nextSweepHint();
      }

      if (story.lightFill >= 1) {
        enterWish();
      }
      break;
    }

    case 'finale': {
      if (story.heartHold > 0.26) enterGallery();
      break;
    }

    case 'gallery': {
      updateGallery(latest, dt);
      break;
    }

    case 'browse': {
      const hands = latest?.hands || [];
      updatePinchBrowse(latest);

      const free = hands.find((item) => item.pinch > 0.46);
      if (free) tree.userSpin = (free.x - 0.5) * 1.8;

      const fist = hands.some((item) => item.gesture === 'fist' || item.count === 0);
      story.photoCloseHold = fist ? story.photoCloseHold + dt : 0;
      if (photos.focusIndex >= 0 && (story.photoCloseHold > 0.24 || story.bothOpenHold > 0.35)) {
        photos.close();
        story.photoCloseHold = 0;
        story.bothOpenHold = 0;
        showToast('已回到星云', 1500);
      }
      break;
    }

    default:
      break;
  }

  story.gestureHeat = Math.max(0, story.gestureHeat - dt * 0.32);
  story.cameraKick *= Math.exp(-3.0 * dt);
  story.cameraShake *= Math.exp(-4.4 * dt);
  story.bloomBoost *= Math.exp(-2.0 * dt);

  // the magic ring keeps following the working hand
  if ((story.stage === 'grow' || story.stage === 'lights') && latest?.hands?.length) {
    updateCursorRing(latest);
  }

  // bloom settles a little while a close-up is open
  const target = (photos.focusIndex >= 0 ? baseBloom * 0.5 : baseBloom) + story.bloomBoost;
  bloom.strength += (target - bloom.strength) * (1 - Math.exp(-2.4 * dt));
}

function bumpStageProgress(amount = 0.24) {
  if (story.stage === 'grow') {
    story.fill = Math.min(1, story.fill + amount);
    tree.setGrow(story.fill);
    tree.triggerBurst(0.22);
    emitGrowthSparks();
    if (story.fill >= 1) {
      // Leaves are done; the next click/key starts the lights so the tree does
      // not jump ahead on its own, but keyboard and touch still work.
      enterLights();
      return true;
    }
    ritualHint.textContent = `树叶 ${Math.round(story.fill * 100)}% · 点击或空格继续`;
    return true;
  }
  if (story.stage === 'lights') {
    story.lightFill = Math.min(1, story.lightFill + amount);
    tree.setLights(story.lightFill);
    tree.triggerBurst(0.16);
    emitLightSparks();
    ritualHint.textContent = `彩灯 ${Math.round(story.lightFill * 100)}% · 点击或空格继续`;
    if (story.lightFill >= 1) enterWish();
    return true;
  }
  return false;
}

function updateActionLabel() {
  const stage = story.stage;
  const map = {
    idle: '开始',
    intro: '跳过',
    trunk: '长树叶',
    grow: '生长 +',
    lights: '点亮 +',
    finale: '炸开',
    gallery: story.galleryAssembled ? '散开' : '聚树',
    browse: photos.focused ? '下一张' : '看照片',
  };
  skipButton.textContent = map[stage] || '继续';
  skipButton.title = stage === 'idle'
    ? '开始（空格 / 回车）'
    : stage === 'browse'
      ? '切换下一张照片'
      : stage === 'gallery'
        ? (story.galleryAssembled ? '散开星云（G / X / 空格）' : '聚成圣诞树（G / 空格）')
        : '继续（点击画面或按空格 / 回车）';
}

function skipStage() {
  // Armed failure capture: if one of the stage builders throws (e.g. a gesture
  // handler firing mid-load on a busy GPU), record the reason and keep the page
  // usable instead of dying on the first frame. Cleared at the end of the load.
  try {
    skipStageNow();
  } catch (error) {
    // Do not mark the page booted: start=tree must be retried, not swallowed.
    document.documentElement.dataset.bootError = String(error?.stack || error).slice(0, 300);
    console.error(error);
    return false;
  }
  return true;
}

function skipStageNow() {
  if (bumpStageProgress()) return;
  switch (story.stage) {
    case 'idle':
      startIntro();
      break;
    case 'intro':
      triggerHeartExplosion({ instant: true });
      enterTrunk();
      break;
    case 'trunk':
      enterGrow();
      break;
    case 'finale':
      enterGallery();
      break;
    case 'gallery':
      setGalleryState(!story.galleryAssembled);
      break;
    case 'browse': {
      if (!photos.count) {
        showToast('先在右上角添加照片', 3000);
        photoButton.classList.add('is-attention');
        return;
      }
      focusPhotoWithFX(null, 1);
      break;
    }
    default:
      break;
  }
}

function resetStory() {
  photos.close();
  fireworks.stopShow();
  fireworks.clear();
  effects.clear();
  galleryDecor.hide();
  galleryDecor.setScatter(true);
  tree.reset();
  tree.opacity = 0;
  heart.reset();
  photos.reset();
  environment.setStageVisible(false);
  story.full = false;
  story.fill = 0;
  story.lightFill = 0;
  story.gestureHeat = 0;
  story.magicEnergy = 0;
  story.heartHold = 0;
  story.bothOpenHold = 0;
  story.wasPinching = false;
  story.magicTimestamp = -1;
  story.lastOpenSeen = 0;
  story.heartExploded = false;
  story.heartExplodeAt = 0;
  story.cameraKick = 0;
  story.cameraShake = 0;
  story.bloomBoost = 0;
  story.galleryAssembled = false;
  story.galleryGatherHold = 0;
  story.galleryScatterHold = 0;
  story.galleryLockUntil = 0;
  story.galleryAutoDone = false;
  story.galleryPrevX = undefined;
  story.galleryWasPinching = false;
  story.galleryPinchArmedAt = 0;
  story.galleryPinchCooldown = 0;
  story.photoCloseHold = 0;
  resetMagic();
  state.yawTarget = 0;
  state.pitchTarget = 0.15;
  state.distanceTarget = BASE_DISTANCE;
  state.targetYTarget = cameraLookY;
  state.targetY = cameraLookY;
  CAMERA_TARGET.set(0, cameraLookY, 0);
  photoButton.classList.remove('is-attention');
  updatePhotoTools(false);
  setStage('idle');
}

skipButton.addEventListener('click', skipStage);
resetButton.addEventListener('click', resetStory);

/* ------------------------------------------------------------------ */
/* photos                                                              */
/* ------------------------------------------------------------------ */

function focusPhotoWithFX(index = null, step = 1) {
  flash(0.2);
  impact(0.55, { bloom: 0.1, shake: 0.024, flashMs: 200 });
  effects.warp(new THREE.Vector3(0, 0.6, 0), {
    count: 430,
    radius: 3.6,
    speed: 3.8,
    size: 0.034,
    life: 1.25,
    colors: effectColors(),
    ring: true,
  });
  return index == null ? photos.focusNext(step) : photos.focusAt(index);
}

function updatePhotoUI() {
  photoCount.textContent = String(photos.count);
  syncPhotoTools();
}

function updatePhotoTools(visible) {
  const photo = visible === false ? null : photos.focused;
  photoTools.hidden = !photo;
  photoTools.classList.toggle('is-shown', Boolean(photo));
  focusScrim.classList.toggle('is-shown', Boolean(photo));
  document.body.classList.toggle('is-focusing', Boolean(photo));
  if (photo) {
    photoIndexLabel.textContent = `${photos.focusIndex + 1} / ${photos.count}${photo.isVideo ? ' · LIVE' : ''}`;
    toast.classList.remove('is-shown');
  }
  if (photoSound) {
    const isVideo = Boolean(photo?.isVideo && photo?.video);
    photoSound.hidden = !isVideo;
    if (isVideo) {
      const muted = photo.video.muted;
      photoSound.classList.toggle('is-unmuted', !muted);
      photoSound.textContent = muted ? '🔇 开启声音' : '🔊 声音已开';
    }
  }
  syncBgmDucking();
}

let photoCalloutDismissed = false;

function syncPhotoTools() {
  const active = photos.focused;
  updatePhotoTools(Boolean(active));

  // The recording page keeps the album chip in the top-left corner, so the
  // full-screen album card is only an optional nudge; it can be dismissed.
  const wantsPhoto = !active && (story.stage === 'gallery' || story.stage === 'browse') && photos.count === 0
    && !photoCalloutDismissed;
  photoCallout.hidden = !wantsPhoto;
  photoCallout.classList.toggle('is-shown', wantsPhoto);
  document.body.classList.toggle('has-photo-prompt', wantsPhoto);
  if (story.stage === 'gallery' || story.stage === 'browse') {
    photoButton.classList.toggle('is-attention', photos.count === 0);
  }
  updateActionLabel();
}

function handlePhotoFocus(photo) {
  updatePhotoTools(Boolean(photo));
  if (!photo && story.stage === 'browse') {
    setStage('gallery');
    syncPhotoTools();
  }
}

photoButton.addEventListener('click', () => photoInput.click());
const calloutClose = $('#callout-close');
if (calloutClose) {
  calloutClose.addEventListener('click', () => {
    photoCalloutDismissed = true;
    syncPhotoTools();
  });
}
calloutAdd.addEventListener('click', () => photoInput.click());
photoPrev.addEventListener('click', () => focusPhotoWithFX(null, -1));
photoNext.addEventListener('click', () => focusPhotoWithFX(null, 1));
photoClose.addEventListener('click', () => {
  photos.close();
  showToast('已收起照片', 1400);
});

if (photoSound) {
  photoSound.addEventListener('click', () => {
    const muted = photos.toggleFocusedMute();
    photoSound.classList.toggle('is-unmuted', !muted);
    photoSound.textContent = muted ? '🔇 开启声音' : '🔊 声音已开';
    syncBgmDucking();
  });
}

const BGM_BASE_VOLUME = 0.48;
const BGM_DUCK_VOLUME = 0.08;
let bgmUserPaused = false;
let bgmDuckRaf = 0;

function updateBgmUI() {
  if (!bgmBtn || !bgmAudio) return;
  const playing = !bgmAudio.paused && !bgmAudio.muted;
  bgmBtn.classList.toggle('is-playing', playing);
  const label = bgmBtn.querySelector('.bgm-label');
  if (label) label.textContent = playing ? '音乐' : '静音';
}

function fadeBgmVolume(target) {
  if (!bgmAudio) return;
  if (bgmDuckRaf) cancelAnimationFrame(bgmDuckRaf);
  const step = () => {
    const diff = target - bgmAudio.volume;
    if (Math.abs(diff) < 0.015) {
      bgmAudio.volume = target;
      bgmDuckRaf = 0;
      return;
    }
    bgmAudio.volume = clamp(bgmAudio.volume + diff * 0.16, 0, 1);
    bgmDuckRaf = requestAnimationFrame(step);
  };
  bgmDuckRaf = requestAnimationFrame(step);
}

function syncBgmDucking() {
  if (!bgmAudio) return;
  const videoUnmuted = Boolean(photos.focused?.isVideo && photos.focused?.video && !photos.focused.video.muted);
  fadeBgmVolume(videoUnmuted ? BGM_DUCK_VOLUME : BGM_BASE_VOLUME);
}

async function startBgm(fromGesture = false) {
  if (!bgmAudio || bgmUserPaused) return;
  if (!bgmAudio.paused) {
    updateBgmUI();
    return;
  }
  bgmAudio.volume = BGM_BASE_VOLUME;
  try {
    await bgmAudio.play();
    updateBgmUI();
    if (fromGesture) syncBgmDucking();
  } catch {
    updateBgmUI();
  }
}

async function toggleBgm() {
  if (!bgmAudio) return;
  if (!bgmAudio.paused) {
    bgmUserPaused = true;
    bgmAudio.pause();
    updateBgmUI();
    showToast('背景音乐已暂停', 1600);
  } else {
    bgmUserPaused = false;
    bgmAudio.volume = BGM_BASE_VOLUME;
    try {
      await bgmAudio.play();
      syncBgmDucking();
      showToast('背景音乐已开启', 2000);
    } catch {
      showToast('点击页面即可开启音乐', 2000);
    }
    updateBgmUI();
  }
}

if (bgmBtn && bgmAudio) {
  bgmAudio.volume = BGM_BASE_VOLUME;
  bgmAudio.addEventListener('play', updateBgmUI);
  bgmAudio.addEventListener('pause', updateBgmUI);
  bgmBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleBgm();
  });
  startBgm(false);
  const unlockBgm = () => {
    if (!bgmUserPaused && bgmAudio.paused) startBgm(true);
  };
  window.addEventListener('pointerdown', unlockBgm, { passive: true });
  window.addEventListener('keydown', unlockBgm, { passive: true });
}

photoDelete.addEventListener('click', () => {
  if (photos.focusIndex < 0) return;
  const removedAt = photos.focusIndex;
  const deleted = photos.removeAt(removedAt);
  if (!deleted) return;
  updatePhotoUI();
  showToast('已删除这张照片', 1600);
  if (photos.count) {
    const nextIndex = Math.min(removedAt, photos.count - 1);
    focusPhotoWithFX(nextIndex);
  }
});

photoClear.addEventListener('click', () => {
  if (!photos.count) return;
  if (!window.confirm('清空树上全部照片？')) return;
  const count = photos.count;
  photos.clearAll();
  updatePhotoUI();
  showToast(`已清空 ${count} 张照片`, 2200);
});

async function handlePhotoFiles(files) {
  const list = Array.from(files || []);
  if (!list.length) return;
  if (photos.count >= 24) {
    showToast('最多添加 24 份回忆', 2400);
    return;
  }

  photoButton.disabled = true;
  try {
    const added = await photos.addFiles(list);
    updatePhotoUI();
    if (!added) {
      showToast('这些照片读不出来，换几张试试', 3000);
      return;
    }
    showToast(`已把 ${added} 张照片放进星云`, 2200);
    photoButton.classList.remove('is-attention');

    // In the finale cloud, new photos drift straight in with the rest.
    if (story.stage === 'gallery' || story.stage === 'browse') {
      if (!photos.galleryMode) photos.enterGallery(0.1);
    }
    syncPhotoTools();
  } finally {
    photoButton.disabled = false;
  }
}

photoInput.addEventListener('change', async () => {
  const files = Array.from(photoInput.files || []);
  photoInput.value = '';
  await handlePhotoFiles(files);
});

/* drag & drop: a second, roomy way to add photos */
let dragDepth = 0;
window.addEventListener('dragenter', (event) => {
  if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return;
  event.preventDefault();
  dragDepth += 1;
  dropVeil.classList.add('is-shown');
});
window.addEventListener('dragover', (event) => {
  if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return;
  event.preventDefault();
});
window.addEventListener('dragleave', (event) => {
  event.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) dropVeil.classList.remove('is-shown');
});
window.addEventListener('drop', async (event) => {
  event.preventDefault();
  dragDepth = 0;
  dropVeil.classList.remove('is-shown');
  await handlePhotoFiles(event.dataTransfer?.files);
});

/* ------------------------------------------------------------------ */
/* pointer & keyboard                                                  */
/* ------------------------------------------------------------------ */

let dragging = false;
let lastPointer = { x: 0, y: 0 };
let pointerStart = { x: 0, y: 0 };
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();

function pickPhotoAt(clientX, clientY) {
  if (story.stage !== 'gallery' && story.stage !== 'browse') return;
  const rect = canvas.getBoundingClientRect();
  pointerNdc.set(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(pointerNdc, camera);
  const index = photos.pick(raycaster);
  if (index < 0) return;
  if (story.stage === 'gallery') beginBrowse();
  focusPhotoWithFX(index);
}

canvas.addEventListener('pointerdown', (event) => {
  dragging = true;
  lastPointer = { x: event.clientX, y: event.clientY };
  pointerStart = { x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener('pointermove', (event) => {
  if (!dragging) return;
  const dx = event.clientX - lastPointer.x;
  const dy = event.clientY - lastPointer.y;
  lastPointer = { x: event.clientX, y: event.clientY };

  // In the final cloud, horizontal dragging spins the particle constellation.
  if (story.stage === 'gallery' && !photos.focused) {
    tree.userSpin = clamp(tree.userSpin - dx * 0.055, -3.2, 3.2);
    return;
  }
  state.yawTarget -= dx * 0.0042;
  state.pitchTarget = clamp(state.pitchTarget + dy * 0.0035, -0.02, 0.55);
});

canvas.addEventListener('pointerup', (event) => {
  const tapped = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) < 7;
  dragging = false;
  if (!tapped) return;
  if (story.stage === 'grow' || story.stage === 'lights') {
    bumpStageProgress();
    return;
  }
  pickPhotoAt(event.clientX, event.clientY);
});
canvas.addEventListener('pointercancel', () => { dragging = false; });

canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  if (story.stage === 'grow' || story.stage === 'lights') {
    bumpStageProgress(event.deltaY < 0 ? 0.08 : 0.04);
    return;
  }
  state.distanceTarget = clamp(state.distanceTarget + event.deltaY * 0.002, 7.6, 21);
}, { passive: false });

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (photos.focusIndex >= 0) {
      photos.close();
      showToast('已收起照片', 1400);
    }
    closeHelp();
    return;
  }
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if ((event.key === ' ' || event.key === 'Enter') && event.target.closest('button, input, textarea, select, a')) {
    return;
  }

  const key = event.key.toLowerCase();
  if (event.key === 'Escape' && boothState.open) {
    event.preventDefault();
    closeBooth();
    return;
  }
  if (key === 'b') {
    if (boothState.open) closeBooth();
    else openBooth();
    return;
  }
  if (key >= '1' && key <= '4') setTheme(Number(key) - 1);
  else if (key === 'm') toggleBgm();
  else if (key === 'p') photoInput.click();
  else if (key === 'f') {
    if (photos.count) {
      if (story.stage === 'gallery') {
        beginBrowse();
        focusPhotoWithFX(0);
      } else if (story.stage === 'browse') {
        focusPhotoWithFX(null, 1);
      }
    } else {
      showToast('先添加照片，再浏览星云', 2600);
      photoButton.classList.add('is-attention');
    }
  } else if (key === 'g') {
    if (story.stage === 'gallery' && !photos.focused) setGalleryState(true);
  } else if (key === 'x') {
    if (story.stage === 'gallery' && !photos.focused) setGalleryState(false);
  } else if (key === 'arrowleft' || key === 'arrowright') {
    if (photos.focused) {
      event.preventDefault();
      photos.focusNext(key === 'arrowright' ? 1 : -1);
    } else if (story.stage === 'gallery') {
      event.preventDefault();
      tree.userSpin = clamp(tree.userSpin + (key === 'arrowright' ? 1.5 : -1.5), -3.2, 3.2);
    }
  } else if (key === 's' || key === ' ' || key === 'enter') {
    if (key === ' ') event.preventDefault();
    skipStage();
  } else if (key === 'r') resetStory();
  else if (key === 'c') {
    if (tracker.running) stopCamera();
    else startCamera();
  } else if (key === 'h' || event.key === '?') {
    if (helpModal.hidden) openHelp();
    else closeHelp();
  }
});

/* ------------------------------------------------------------------ */
/* resize & loop                                                       */
/* ------------------------------------------------------------------ */

let resizeCount = 0;
function resize() {
  resizeCount += 1;
  const width = window.innerWidth;
  const height = window.innerHeight;

  camera.aspect = width / height;
  camera.updateProjectionMatrix();

  renderer.setSize(width, height);
  composer.setSize(width, height);
  bloom.setSize(width, height);

  const pixelRatio = renderer.getPixelRatio();
  tree.setProjection(height, pixelRatio, camera.fov);
  effects.setProjection(height, pixelRatio, camera.fov);
  environment.setProjection(height, pixelRatio, camera.fov);
  fireworks.setProjection(height, pixelRatio, camera.fov);
  heart.setProjection(height, pixelRatio, camera.fov);
}

window.addEventListener('resize', resize);

/* ------------------------------------------------------------------ */
/* start                                                               */
/* ------------------------------------------------------------------ */

// ?theme=0-3 picks a palette on load (rec.html links use it).
const initialTheme = Number.parseInt(frameSearch.get('theme'), 10);
setTheme(Number.isInteger(initialTheme) ? initialTheme : 1);
resize();
updateCamera(0, 0);
setStage('idle');

const clock = new THREE.Clock();
let elapsed = 0;

let timingFrames = 0;
let timingLast = performance.now();
let faceTrackingTick = null;

/**
 * Drop one quality tier. Software renderers (common inside VMs) run this scene
 * at a few frames per second, and lowering the backing-store size is by far the
 * cheapest large win.
 */
function stepDownQuality() {
  if (qualityTier >= QUALITY_TIERS.length - 1) return false;
  qualityTier += 1;
  const tier = QUALITY_TIERS[qualityTier];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, tier.ratio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (typeof bloom !== 'undefined' && bloom) {
    bloom.setSize(window.innerWidth * tier.bloom, window.innerHeight * tier.bloom);
  }
  showToast('已自动降低画质以保证流畅', 2600);
  return true;
}

function animate() {
  requestAnimationFrame(animate);

  if (faceTrackingTick && boothState.open) faceTrackingTick({ timestamp: performance.now() });

  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.05);

  // Watch frame pacing for the first few seconds and step down if the device
  // (or a VM without GPU acceleration) cannot keep up.
  if (!forceHigh && !forceLow && qualityTier < QUALITY_TIERS.length - 1 && elapsed < 12) {
    qualityProbe.push(rawDt);
    if (qualityProbe.length >= 45) {
      qualityProbe.sort((a, b) => a - b);
      const median = qualityProbe[Math.floor(qualityProbe.length / 2)];
      qualityProbe.length = 0;
      // 1/34s ≈ 29 fps: below this the scene visibly stutters.
      if (median > 1 / 34) stepDownQuality();
    }
  }
  elapsed += dt;
  const time = elapsed;

  if (timing) {
    timingFrames += 1;
    const now = performance.now();
    if (now - timingLast > 2000) {
      const fps = (timingFrames * 1000) / (now - timingLast);
      console.info(`[timing] fps ${fps.toFixed(1)} · raw dt ${(rawDt * 1000).toFixed(1)}ms · stage ${story.stage} · grow ${tree.grow.toFixed(2)}`);
      timingFrames = 0;
      timingLast = now;
    }
  }

  updateStory(dt, time);
  updateCamera(dt, time);

  environment.update(dt);
  snow.update(dt);
  tree.update(dt);
  heart.update(dt);
  fireworks.update(dt);
  effects.update(dt, camera);
  galleryDecor.update(dt, camera);
  photos.update(dt, camera);

  composer.render();
}

animate();

/** Paint the finished, lit tree in one go (portrait recording boot). */
function startOnTree() {
  photos.close();

  tree.reset();
  tree.opacity = 1;
  tree.setOpacity(1);
  tree.snapGrow(1, { animate: false });
  tree.setGrow(1);
  tree.setLights(1);
  tree.revealStar();
  tree.setScatter(true);

  galleryDecor.show();
  galleryDecor.setScatter(true);
  photos.enterGallery(0.12);
  fireworks.startShow();
  environment.setStageVisible(true);

  story.full = true;
  story.fill = 1;
  story.lightFill = 1;
  story.heartExploded = true;
  story.galleryAssembled = false;
  story.galleryGatherHold = 0;
  story.galleryScatterHold = 0;
  story.galleryLockUntil = performance.now() + 1200;
  story.galleryAutoDone = false;
  story.galleryPinchCooldown = performance.now() + 900;

  state.distanceTarget = BASE_DISTANCE + 0.7;
  state.targetYTarget = fitAim(0.6);
  // Open on the assembled tree directly: arming the gallery mid-boot can be
  // undone by the intro's own transitions, so paint the settled state.
  tree.snapGrow(1, { animate: false });
  story.galleryAssembled = true;
  story.galleryGatherHold = 0;
  story.galleryScatterHold = 0;
  story.galleryLockUntil = performance.now() + 900;
  tree.setOpacity(1);
  tree.setGrow(1);
  tree.setLights(1);
  tree.setScatter(false);
  tree.setHalo(false);
  galleryDecor.setScatter(false);
  photos.setGalleryAssembled(true);
  setStage('gallery');
}

// The portrait page (vertical.html) drives the scene through these hooks even
// without ?debug=: it needs them for camera start, theme and the booth button.
if (params.has('debug') || window.__PORTRAIT_PAGE) {
  window.__story = {
    start: startIntro,
    skip: skipStage,
    setZoom,
    setTheme,
    // 竖屏录制：点亮后的完整圣诞树（一步到位，不经过仪式各阶段）。
    tree: startOnTree,
    // Let the host page switch on the portrait layout before ?start=tree runs.
    setFrame: (frame) => {
      verticalFrame = frame === 'vertical';
      if (verticalFrame) document.body.classList.add('is-recording-vertical');
    },
    reset: resetStory,
    grow: (value) => {
      story.fill = clamp(value, 0, 1);
      tree.snapGrow(value, { animate: false });
    },
    light: (value) => {
      story.lightFill = clamp(value, 0, 1);
      tree.setLights(story.lightFill);
    },
    finalize: () => { enterWish(); enterGallery(); },
    wish: enterWish,
    gallery: enterGallery,
    assemble: () => setGalleryState(true),
    scatter: () => setGalleryState(false),
    browse: beginBrowse,
    trunk: enterTrunk,
    explode: () => triggerHeartExplosion(),
    focus: () => (photos.count ? focusPhotoWithFX(null, 1) : null),
    focusAt: (i) => (photos.count ? focusPhotoWithFX(i) : null),
    lights: () => enterLights(),
    fire: () => fireworks.spawnShowBurst(),
    fireInfo: () => ({ active: fireworks.activeCount, show: fireworks.showActive }),
    photoFocus: () => photos.focusIndex,
    close: () => photos.close(),
    stage: () => story.stage,
    flow: () => ({ stage: story.stage, timer: story.timer, lastChangeAt: story.lastChangeAt, heartExploded: story.heartExploded }),
    photos: () => photos.count,
    fill: () => story.fill,
    treeGrow: () => tree.grow,
    treeDebug: () => tree.debug(),
    heartDebug: () => ({
      methods: Object.getOwnPropertyNames(Object.getPrototypeOf(heart)),
      exploding: heart.exploding,
      fall: heart.fall,
    }),
    galleryDebug: () => ({
      assembled: story.galleryAssembled,
      active: galleryDecor.active,
      scatter: galleryDecor.scatter,
    }),
    effects: () => ({
      hearts: story.heartExploded,
      kick: story.cameraKick,
      shake: story.cameraShake,
      bloom: story.bloomBoost,
    }),
    dustDebug: () => ({ fade: tree.dustMaterial.uniforms.uDust.value, level: tree.dustMaterial.uniforms.uDustLevel.value, visible: tree.dust.visible }),
    envState: () => ({
      sizeScale: environment.sizeScale,
      iceSize: environment.iceMaterial?.uniforms.uSizeScale.value,
      groundSize: environment.groundMaterial?.uniforms.uSizeScale.value,
      starsY: environment.stars?.rotation.y,
      pineOpacity: environment.pineLayers?.map((p) => +p.points.material.opacity.toFixed(4)),
      camPos: [camera.position.x, camera.position.y, camera.position.z].map((v) => +v.toFixed(5)),
      time: +environment.time.toFixed(3),
      renderer: [renderer.domElement.width, renderer.domElement.height, renderer.getPixelRatio()],
      resizes: resizeCount,
      stage: story.stage,
      shake: story.cameraShake,
    }),
    // Toggle the ambient layers so each one can be previewed on its own.
    skyLayers: (flags = {}) => {
      if ('forest' in flags && environment.forest) environment.forest.visible = Boolean(flags.forest);
      if ('glints' in flags && environment.glints) environment.glints.visible = Boolean(flags.glints);
      if ('bright' in flags && environment.brightStars) environment.brightStars.visible = Boolean(flags.brightStars);
      if ('ice' in flags && environment.iceSparkle) environment.iceSparkle.visible = Boolean(flags.ice);
      if ('meteor' in flags) {
        for (const meteor of environment.meteors) {
          meteor.line.visible = Boolean(flags.meteor);
          if (!flags.meteor) { meteor.active = false; meteor.material.opacity = 0; }
        }
      }
      return {
        forest: Boolean(environment.forest?.visible),
        glints: Boolean(environment.glints?.visible),
        bright: Boolean(environment.brightStars?.visible),
        ice: Boolean(environment.iceSparkle?.visible),
      };
    },
    hideDust: () => tree.hideDust(),
    dust: () => ({
      fade: tree.dustMaterial.uniforms.uDust.value,
      level: tree.dustMaterial.uniforms.uDustLevel.value,
    }),
    inject: (payload) => {
      const sample = { ...payload, timestamp: performance.now() };
      tracker.latest = sample;
      handleBoothHandUpdate(sample);
    },
    sweep: (times = 3) => {
      // Debug helper: the frame loop replays a fist sweeping left to right.
      window.__sweepScript = { remaining: times, elapsed: 0, frame: 0, stroke: 0, x: 0.18 };
      return { scheduled: true, stage: story.stage };
    },
    lightFill: () => story.lightFill,
    boothOpen: openBooth,
    boothClose: closeBooth,
    boothCapture: captureBooth,
    boothState: () => ({
      open: boothState.open,
      stickers: boothState.stickers.length,
      result: !boothResult.hidden,
      hasBlob: Boolean(boothState.blob),
      counting: boothState.counting,
      selectedSize: boothState.selected ? Number(boothState.selected.dataset.size) : null,
      treeBlob: Boolean(boothState.treeBlob),
    }),
  };
}

/* ------------------------------------------------------------------ */
/* photo booth                                                         */
/* ------------------------------------------------------------------ */

const EMOJI_BASE = './assets/emoji/';
const PIXEL_BASE = './assets/pixel/';
const BOOTH_EMOJIS = [
  { char: '🎄', file: '1f384' },
  { char: '🎅', file: '1f385' },
  { char: '⛄', file: '26c4' },
  { char: '🦌', file: '1f98c' },
  { char: '✨', file: '2728' },
  { char: '🎁', file: '1f381' },
  { char: '❤️', file: '2764' },
  { char: '🎀', file: '1f380' },
  { char: '🍬', file: '1f36c' },
  { char: '🧸', file: '1f9f8' },
  { char: '❄️', file: '2744' },
  { char: '😊', file: '1f60a' },
  { char: '🥰', file: '1f970' },
  { char: '👑', file: '1f451' },
  { char: '🕶️', file: '1f576' },
];
const DOODLE_BASE = './assets/pixel/';
const DOODLE_ITEMS = [
  { char: '像素圣诞帽', file: 'santa-hat', ext: 'png', base: DOODLE_BASE, kind: 'hat' },
  { char: '像素红星星', file: 'star-red', base: DOODLE_BASE },
  { char: '像素绿星星', file: 'star-green', base: DOODLE_BASE },
  { char: '像素蓝星星', file: 'star-blue', base: DOODLE_BASE },
  { char: '像素金星', file: 'star-gold', base: DOODLE_BASE },
  { char: '像素粉星星', file: 'star-pink', base: DOODLE_BASE },
  { char: '像素雪花', file: 'snowflake', base: DOODLE_BASE },
  { char: '像素暖雪花', file: 'snowflake-warm', base: DOODLE_BASE },
  { char: '像素冬青', file: 'holly', base: DOODLE_BASE },
  { char: '像素拐杖糖', file: 'candycane', base: DOODLE_BASE },
];
const TRAY_ITEMS = [...DOODLE_ITEMS, ...BOOTH_EMOJIS];
const boothEmojiImages = new Map();
const boothEmojiCanvases = new Map();
const boothEmojiPreviewUrls = new Map();

function boothAssetSrc(item) {
  const ext = item.ext || 'svg';
  if (item.base === DOODLE_BASE) return `${DOODLE_BASE}${item.file}.${ext}`;
  return boothEmojiPreviewUrls.get(item.file) || `${EMOJI_BASE}${item.file}.${ext}`;
}

function makeCrayonEmoji(image) {
  const size = 256;
  const pad = 20;
  const outSize = size + pad * 2;
  const source = document.createElement('canvas');
  source.width = size;
  source.height = size;
  const sctx = source.getContext('2d');
  sctx.drawImage(image, 0, 0, size, size);

  // Roughen the flat emoji pixels into a crayon-like texture.
  const pixels = sctx.getImageData(0, 0, size, size);
  for (let i = 0; i < pixels.data.length; i += 4) {
    if (pixels.data[i + 3] < 16) continue;
    const noise = (Math.random() - 0.5) * 24;
    pixels.data[i] = Math.max(0, Math.min(255, pixels.data[i] + noise));
    pixels.data[i + 1] = Math.max(0, Math.min(255, pixels.data[i + 1] + noise));
    pixels.data[i + 2] = Math.max(0, Math.min(255, pixels.data[i + 2] + noise));
    if (Math.random() < 0.022) pixels.data[i + 3] = 0;
    else if (Math.random() < 0.03) pixels.data[i + 3] = Math.min(255, pixels.data[i + 3] + 45);
  }
  sctx.putImageData(pixels, 0, 0);

  // Crayon grain and short waxy strokes, clipped to the emoji pixels.
  sctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 720; i += 1) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 0.5 + Math.random() * 1.6;
    sctx.fillStyle = Math.random() > 0.5 ? 'rgba(255, 249, 232, 0.11)' : 'rgba(34, 20, 14, 0.09)';
    sctx.fillRect(x, y, r, r);
  }
  for (let i = 0; i < 180; i += 1) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    sctx.strokeStyle = `rgba(255, 250, 238, ${0.05 + Math.random() * 0.11})`;
    sctx.lineWidth = 0.8 + Math.random() * 1.4;
    sctx.beginPath();
    sctx.moveTo(x, y);
    sctx.lineTo(x + 3 + Math.random() * 10, y + (Math.random() - 0.5) * 4);
    sctx.stroke();
  }
  sctx.globalCompositeOperation = 'source-over';

  // A rough, hand-cut cream outline around the sticker.
  const mask = document.createElement('canvas');
  mask.width = size;
  mask.height = size;
  const mctx = mask.getContext('2d');
  mctx.drawImage(source, 0, 0);
  mctx.globalCompositeOperation = 'source-in';
  mctx.fillStyle = '#fff9e9';
  mctx.fillRect(0, 0, size, size);

  const out = document.createElement('canvas');
  out.width = outSize;
  out.height = outSize;
  const octx = out.getContext('2d');
  for (let i = 0; i < 32; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 1.4 + Math.random() * 4.2;
    octx.globalAlpha = 0.36 + Math.random() * 0.5;
    octx.drawImage(
      mask,
      pad + Math.cos(angle) * radius,
      pad + Math.sin(angle) * radius,
    );
  }
  octx.globalAlpha = 1;
  octx.drawImage(source, pad, pad);
  return out;
}

function preloadBoothAsset(item) {
  const image = new Image();
  image.src = `${item.base || EMOJI_BASE}${item.file}.${item.ext || 'svg'}`;
  image.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, 0, 0, 256, 256);
    // Everything is pixel art now, so keep the crisp source (no crayon pass).
    boothEmojiCanvases.set(item.file, canvas);
    if (item.pixel) boothEmojiPreviewUrls.set(item.file, image.src);
  };
  boothEmojiImages.set(item.file, image);
}

for (const item of TRAY_ITEMS) preloadBoothAsset(item);

const BOOTH_FILTERS = {
  none: {
    canvas: 'none',
    tint: null,
    snow: 0,
    gold: 0,
    stars: 0,
    confetti: 0,
    snowCover: 0,
    grain: 0,
    leak: 0,
    vignette: 0,
  },
  film: {
    canvas: 'sepia(16%) saturate(92%) contrast(106%) brightness(104%)',
    tint: 'rgba(255, 190, 120, 0.1)',
    snow: 26,
    gold: 11,
    stars: 5,
    confetti: 0,
    snowCover: 0.35,
    grain: 0.34,
    leak: 0.14,
    vignette: 0.12,
  },
  snow: {
    canvas: 'saturate(84%) contrast(104%) brightness(102%) hue-rotate(-7deg)',
    tint: 'rgba(140, 205, 255, 0.09)',
    snow: 150,
    gold: 4,
    stars: 8,
    confetti: 0,
    snowCover: 0.85,
    grain: 0.08,
    leak: 0,
    vignette: 0.16,
  },
  gold: {
    canvas: 'sepia(20%) saturate(108%) contrast(103%) brightness(106%)',
    tint: 'rgba(255, 205, 120, 0.12)',
    snow: 16,
    gold: 28,
    stars: 6,
    confetti: 26,
    snowCover: 0.3,
    grain: 0.08,
    leak: 0.17,
    vignette: 0.1,
  },
  dream: {
    // Soft pastel bloom: lifted shadows, lilac/rose haze, heavy grain and a
    // chromatic fringe so it reads like an old lens.
    canvas: 'saturate(90%) contrast(90%) brightness(110%) hue-rotate(-6deg)',
    tint: 'rgba(196, 176, 255, 0.16)',
    snow: 18,
    gold: 14,
    stars: 7,
    confetti: 0,
    snowCover: 0.55,
    grain: 0.52,
    leak: 0.26,
    vignette: 0.1,
    dreamy: 1,
    fringe: 1,
  },
  warm: {
    // Golden-hour interior: amber highlights, warm brown shadows.
    canvas: 'sepia(18%) saturate(112%) contrast(96%) brightness(105%)',
    tint: 'rgba(255, 186, 104, 0.12)',
    snow: 6,
    gold: 26,
    stars: 4,
    confetti: 0,
    snowCover: 0.2,
    grain: 0.36,
    leak: 0.34,
    vignette: 0.2,
    warmGlow: 1,
  },
};

function activeBoothFilter() {
  return BOOTH_FILTERS[boothMedia.dataset.filter] || BOOTH_FILTERS.none;
}

function generateAutoDoodles(filterId) {
  const count = { none: 0, film: 7, snow: 8, gold: 8, dream: 7, warm: 7 }[filterId] || 0;
  const slots = [
    [0.12, 0.16], [0.88, 0.14], [0.08, 0.56],
    [0.93, 0.58], [0.18, 0.91], [0.82, 0.9],
  ];
  const pool = [
    'star-red', 'star-green', 'star-blue', 'star-gold', 'star-pink',
    'snowflake', 'snowflake-warm', 'holly', 'candycane',
    'emoji:1f384', 'emoji:1f381', 'emoji:2764', 'emoji:1f380',
    'emoji:1f36c', 'emoji:1f9f8', 'emoji:2744', 'emoji:2728',
  ];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  // Keep the auto stickers away from the manual ones and from each other.
  const taken = boothState.stickers
    .filter((sticker) => sticker.style.display !== 'none')
    .map((sticker) => ({ x: Number(sticker.dataset.x) || 0.5, y: Number(sticker.dataset.y) || 0.5 }));
  const free = (x, y) => taken.every((p) => Math.hypot(p.x - x, (p.y - y) * 0.8) > 0.2);
  boothState.doodles = [];
  boothDoodles.replaceChildren();
  for (let i = 0; i < count; i += 1) {
    let slot = slots[i % slots.length];
    // Walk the slot ring until a free spot turns up.
    for (let attempt = 0; attempt < 14; attempt += 1) {
      const candidate = slots[(i + attempt) % slots.length];
      if (free(candidate[0], candidate[1])) { slot = candidate; break; }
      slot = null;
    }
    if (!slot) continue;
    taken.push({ x: slot[0], y: slot[1] });
    const pick = pool[(i + Math.floor(Math.random() * pool.length)) % pool.length];
    const isEmoji = pick.startsWith('emoji:');
    const doodle = {
      file: isEmoji ? pick.slice(6) : pick,
      emoji: isEmoji,
      x: slot[0] + (Math.random() - 0.5) * 0.05,
      y: slot[1] + (Math.random() - 0.5) * 0.05,
      size: 7 + Math.random() * 5,
      rot: (Math.random() - 0.5) * 34,
    };
    boothState.doodles.push(doodle);
    const image = document.createElement('img');
    image.src = doodle.emoji
      ? `${EMOJI_BASE}${doodle.file}.svg`
      : `${DOODLE_BASE}${doodle.file}.svg`;
    image.alt = '';
    image.className = 'booth-doodle pixel-sprite';
    image.style.left = `${doodle.x * 100}%`;
    image.style.top = `${doodle.y * 100}%`;
    image.style.width = `${doodle.size}%`;
    image.style.transform = `translate(-50%, -50%) rotate(${doodle.rot}deg)`;
    boothDoodles.appendChild(image);
  }
}

function setBoothFilter(id) {
  const next = BOOTH_FILTERS[id] ? id : 'none';
  boothMedia.dataset.filter = next;
  for (const button of boothFilters.querySelectorAll('.filter-chip[data-filter]')) {
    button.classList.toggle('is-active', button.dataset.filter === next);
  }
  boothFx.replaceChildren();

  const preset = BOOTH_FILTERS[next];
  const addParticles = (count, kind) => {
    for (let i = 0; i < count; i += 1) {
      const particle = document.createElement('i');
      particle.className = kind === 'snow' ? 'fx-snow' : 'fx-gold';
      // A few big soft flakes + many small ones reads as heavier snow.
      const big = kind === 'snow' && Math.random() < 0.28;
      const size = kind === 'snow'
        ? (big ? 5 + Math.random() * 6 : 1.6 + Math.random() * 3.4)
        : 4 + Math.random() * 9;
      particle.style.left = `${Math.random() * 100}%`;
      particle.style.top = `${Math.random() * 100}%`;
      particle.style.width = `${size}px`;
      particle.style.height = `${size}px`;
      particle.style.animationDuration = `${(kind === 'snow' ? 3.2 : 4) + Math.random() * (kind === 'snow' ? 4.5 : 3)}s`;
      if (big) particle.style.opacity = '0.85';
      particle.style.animationDelay = `${-Math.random() * 6}s`;
      boothFx.appendChild(particle);
    }
  };
  addParticles(preset.snow, 'snow');
  addParticles(preset.gold, 'gold');

  // Twinkling stars scattered like real snow lights.
  for (let i = 0; i < (preset.stars || 0); i += 1) {
    const star = document.createElement('i');
    star.className = 'fx-star';
    const size = 4 + Math.random() * 9;
    star.style.left = `${Math.random() * 96}%`;
    star.style.top = `${Math.random() * 92}%`;
    star.style.width = `${size}px`;
    star.style.height = `${size}px`;
    star.style.animationDuration = `${1.6 + Math.random() * 2.4}s`;
    star.style.animationDelay = `${-Math.random() * 3}s`;
    boothFx.appendChild(star);
  }

  // Little holiday confetti for the gold filter.
  const confettiColors = ['#ff6b81', '#ffd166', '#7ef0b0', '#8fd8ff', '#ffb0e0'];
  for (let i = 0; i < (preset.confetti || 0); i += 1) {
    const bit = document.createElement('i');
    bit.className = 'fx-confetti';
    bit.style.left = `${Math.random() * 100}%`;
    bit.style.top = `${Math.random() * 100}%`;
    bit.style.background = confettiColors[Math.floor(Math.random() * confettiColors.length)];
    bit.style.animationDuration = `${3.2 + Math.random() * 3.2}s`;
    bit.style.animationDelay = `${-Math.random() * 5}s`;
    boothFx.appendChild(bit);
  }

  generateAutoDoodles(next);
}
const BOOTH_SLOTS = [
  [0.16, 0.18], [0.84, 0.18], [0.12, 0.56], [0.88, 0.56],
  [0.33, 0.1], [0.67, 0.1], [0.28, 0.9], [0.72, 0.9],
];
faceTrackingTick = ({ timestamp = performance.now() } = {}) => {
  updateFaceTracking();
  updateBoothGesture(timestamp);
};

const boothState = {
  open: false,
  stickers: [],
  blob: null,
  url: null,
  shareFile: null,
  drag: null,
  selected: null,
  counting: false,
  countTimer: null,
  remaining: 0,
  timerSource: null,
  openSince: 0,
  palmCooldownUntil: 0,
  lastHandAt: 0,
  lastHandOpen: false,
  lastHandShownAt: 0,
  openOpenedAt: 0,
  ratio: 'landscape',
  treeBlob: null,
  doodles: [],
  faceMode: null,
  faceDetection: null,
  faceLandmarks: null,
  faceTrackedAt: 0,
  faceChecking: false,
};

function setStickerPosition(sticker, x, y) {
  const nx = clamp(x, 0.035, 0.965);
  const ny = clamp(y, 0.035, 0.965);
  sticker.dataset.x = String(nx);
  sticker.dataset.y = String(ny);
  sticker.style.left = `${nx * 100}%`;
  sticker.style.top = `${ny * 100}%`;
}

function removeSticker(sticker) {
  if (!sticker) return;
  sticker.remove();
  boothState.stickers = boothState.stickers.filter((item) => item !== sticker);
}

function clearStickers() {
  for (const sticker of boothState.stickers) sticker.remove();
  boothState.stickers = [];
  boothState.drag = null;
  selectSticker(null);
  for (const sticker of boothState.autoStickers || []) sticker.remove();
  boothState.autoStickers = [];
}

function applyStickerSize(sticker, percent) {
  if (!sticker) return;
  // Auto headwear can grow past the manual sticker slider range.
  const size = sticker.classList.contains('is-auto') ? clamp(percent, 6, 100) : clamp(percent, 6, 30);
  sticker.dataset.size = String(size);
  const mediaWidth = boothMedia.clientWidth || 300;
  const mediaHeight = boothMedia.clientHeight || mediaWidth;
  const base = Math.min(mediaWidth, mediaHeight);
  sticker.style.fontSize = `${(base * size) / 100}px`;
}

function selectSticker(sticker) {
  if (boothState.selected && boothState.selected !== sticker) {
    boothState.selected.classList.remove('is-selected');
  }
  boothState.selected = sticker || null;
  if (boothState.selected) {
    boothState.selected.classList.add('is-selected');
    const size = Number(boothState.selected.dataset.size) || 12;
    emojiSize.value = String(size);
    emojiSizeValue.textContent = `${size}%`;
  }
}

function resizeBoothStickers() {
  for (const sticker of boothState.stickers) {
    applyStickerSize(sticker, Number(sticker.dataset.size) || 12);
  }
}

function addSticker(emoji, placement = null) {
  if (!boothState.open) return;
  if (!placement && boothState.stickers.length >= 24) {
    showToast('贴纸已经很多啦，先清空一些吧', 2200);
    return;
  }

  const sticker = document.createElement('span');
  sticker.className = 'emoji-sticker';
  sticker.dataset.emoji = emoji.file;
  sticker.setAttribute('role', 'img');
  sticker.setAttribute('aria-label', emoji.char);
  const image = document.createElement('img');
  image.dataset.boothAsset = emoji.file;
  image.src = boothAssetSrc(emoji);
  image.alt = '';
  image.draggable = false;
  image.className = 'pixel-sprite';
  sticker.classList.add('is-pixel');
  sticker.appendChild(image);
  const rotation = emoji.kind === 'hat' ? 0 : Math.round((Math.random() - 0.5) * 6);
  sticker.dataset.rot = String(rotation);
  sticker.style.transform = `translate(-50%, -50%) rotate(${rotation}deg)`;

  const slot = placement
    ? [placement.x, placement.y]
    : (emoji.kind === 'hat' ? [0.5, 0.16] : BOOTH_SLOTS[boothState.stickers.length % BOOTH_SLOTS.length]);
  const jitter = () => (Math.random() - 0.5) * 0.1;
  setStickerPosition(
    sticker,
    slot[0] + (placement || emoji.kind === 'hat' ? 0 : jitter()),
    slot[1] + (placement || emoji.kind === 'hat' ? 0 : jitter()),
  );
  applyStickerSize(
    sticker,
    placement?.size || (emoji.kind === 'hat' ? 21 : Number(emojiSize.value) || 12),
  );

  sticker.addEventListener('pointerdown', (event) => {
    if (!boothState.open) return;
    event.preventDefault();
    event.stopPropagation();
    selectSticker(sticker);
    sticker.setPointerCapture(event.pointerId);
    const rect = boothMedia.getBoundingClientRect();
    boothState.drag = { sticker, rect };
    sticker.style.zIndex = '10';
  });

  sticker.addEventListener('pointermove', (event) => {
    if (!boothState.drag || boothState.drag.sticker !== sticker) return;
    event.preventDefault();
    const rect = boothState.drag.rect;
    setStickerPosition(sticker, (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
  });

  const stopDrag = (event) => {
    if (!boothState.drag || boothState.drag.sticker !== sticker) return;
    if (event) event.stopPropagation();
    sticker.style.zIndex = '2';
    boothState.drag = null;
  };
  sticker.addEventListener('pointerup', stopDrag);
  sticker.addEventListener('pointercancel', stopDrag);

  // Double-tap / double-click removes a single sticker.
  sticker.addEventListener('dblclick', (event) => {
    event.stopPropagation();
    if (boothState.selected === sticker) selectSticker(null);
    removeSticker(sticker);
  });

  boothEmojis.appendChild(sticker);
  boothState.stickers.push(sticker);
  selectSticker(sticker);
}

function updateCountdownDisplay(number) {
  const digit = String(number);
  const digitImg = boothCountdownNumber.querySelector('.pixel-digit');
  if (digitImg) digitImg.src = `${PIXEL_BASE}digit-${digit}.svg`;
  else boothCountdownNumber.textContent = digit;
  boothCountdownNumber.classList.remove('is-pop');
  void boothCountdownNumber.offsetWidth;
  boothCountdownNumber.classList.add('is-pop');
}

function cancelCountdown() {
  boothState.openSince = 0;
  if (boothState.countTimer) {
    clearInterval(boothState.countTimer);
    boothState.countTimer = null;
  }
  boothState.counting = false;
  boothState.remaining = 0;
  boothState.timerSource = null;
  boothCountdown.hidden = true;
  const shutter = $('#booth-shutter');
  shutter.classList.remove('is-counting');
  shutter.setAttribute('aria-label', '拍合照');
}

function startCountdown({ source = 'tap' } = {}) {
  if (!boothState.open) return;
  if (boothState.counting) {
    if (source === 'tap') {
      cancelCountdown();
      showToast('已取消倒计时', 1400);
    }
    return;
  }
  if (!boothVideo.videoWidth || !boothVideo.videoHeight || boothVideo.readyState < 2) {
    // One more frame usually fixes the 0×0 that Safari reports right after
    // reopening the booth; retry instead of silently capturing a black frame.
    waitForVideoFrame(900).then((ok) => {
      if (ok) captureBooth();
      else showToast('摄像头画面还没准备好，请稍等一下', 2200);
    });
    return;
  }

  boothState.counting = true;
  boothState.remaining = 5;
  boothState.timerSource = source;
  boothCountdown.hidden = false;
  const label = boothCountdown.querySelector('.booth-countdown-label');
  if (label) label.textContent = '准备好，看镜头';
  const shutter = $('#booth-shutter');
  shutter.classList.add('is-counting');
  shutter.setAttribute('aria-label', '取消倒计时');
  updateCountdownDisplay(boothState.remaining);

  boothState.countTimer = setInterval(() => {
    if (!boothState.open) {
      cancelCountdown();
      return;
    }
    boothState.remaining -= 1;
    if (boothState.remaining <= 0) {
      cancelCountdown();
      captureBooth();
      return;
    }
    updateCountdownDisplay(boothState.remaining);
  }, 1000);
}

const FACE_WASM_PATH = new URL('../../vendor/mediapipe/wasm', import.meta.url).href;
const FACE_MODEL_PATH = new URL('../../vendor/models/blaze_face_short_range.tflite', import.meta.url).href;
let faceDetectorPromise = null;

function getFaceDetector() {
  if (!faceDetectorPromise) {
    faceDetectorPromise = (async () => {
      const fileset = await FilesetResolver.forVisionTasks(FACE_WASM_PATH);
      return FaceDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: FACE_MODEL_PATH, delegate: 'CPU' },
        runningMode: 'VIDEO',
        minDetectionConfidence: 0.3,
      });
    })().catch((error) => {
      faceDetectorPromise = null;
      throw error;
    });
  }
  return faceDetectorPromise;
}

function faceBounds(landmarks) {
  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;
  for (const point of landmarks) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  return { minX, maxX, minY, maxY };
}

function pickBoothItem(file) {
  return DOODLE_ITEMS.find((item) => item.file === file);
}

function syncFaceButtons() {
  boothAutoHat.classList.toggle('is-active', boothState.faceMode === 'hat');
  document.body.classList.toggle('face-tracking-pending', Boolean(boothState.faceMode) && !boothState.faceLandmarks);
}

async function setFaceMode(mode) {
  const next = boothState.faceMode === mode ? null : mode;
  boothState.faceMode = next;
  if (!next) boothState.faceLandmarks = null;
  syncFaceButtons();

  if (!next) {
    showToast('已关闭头顶跟随', 1600);
    return;
  }

  try {
    await getFaceDetector();
    showToast('头顶跟随中 · 会自动戴上圣诞帽', 2400);
  } catch (error) {
    console.warn('face detector unavailable', error);
    boothState.faceMode = null;
    syncFaceButtons();
    showToast('人脸跟随加载失败，可以手动拖动贴纸', 3000);
  }
}

/** Rebuild the auto stickers so they follow every detected face. */
function hideAutoFaceStickers() {
  for (const sticker of boothState.autoStickers || []) {
    sticker.style.display = 'none';
  }
}

function faceStickerFit(face, mode) {
  // Face width as a fraction of the photo card width.
  const cardW = boothMedia.clientWidth || 300;
  const cardH = boothMedia.clientHeight || 225;
  const vw = face.video ? face.video[0] : 640;
  const vh = face.video ? face.video[1] : 480;

  // The card uses object-fit: cover, so map video pixels through the crop.
  const cover = Math.max(cardW / vw, cardH / vh);
  const faceCardW = face.facePx * cover;
  const px = Math.min(cardW, vw * cover);
  const py = Math.min(cardH, vh * cover);
  const offsetX = (cardW - px) / 2;
  const offsetY = (cardH - py) / 2;

  // Mirror the preview horizontally.
  const left = offsetX + (1 - face.cx) * px;
  const top = offsetY + face.cy * py;

  const facePercent = (faceCardW / Math.min(cardW, cardH)) * 100;
  // Headwear is sized from the face width and the card height. Scaling by the
  // card height keeps the glyph the same size in landscape and portrait.
  // Original sizing from the version the user approved (no zoom).
  // Sprites are square with padding, so they need a slightly larger box.
  const size = clamp((faceCardW / cardH) * 100 * 1.07, 22, 42);

  // Hat sits on the hairline.
  const yPx = top - faceCardW * 1.05;
  return {
    x: clamp(left / cardW, 0.06, 0.94),
    y: clamp(yPx / cardH, -0.16, 0.94),
    size,
  };
}

function syncFaceStickers() {
  const mode = boothState.faceMode;
  if (!mode) {
    hideAutoFaceStickers();
    return;
  }
  const faces = Array.isArray(boothState.faceLandmarks) ? boothState.faceLandmarks : [];
  const item = pickBoothItem('santa-hat');
  if (!item) return;

  // Auto headwear lives outside the manual sticker limit.
  if (!boothState.autoStickers) boothState.autoStickers = [];
  while (boothState.autoStickers.length < faces.length) {
    const sticker = document.createElement('span');
    sticker.className = 'emoji-sticker is-auto';
    sticker.dataset.emoji = item.file;
    sticker.dataset.rot = '0';
    sticker.style.transform = 'translate(-50%, -50%)';
    sticker.setAttribute('role', 'img');
    const image = document.createElement('img');
    image.dataset.boothAsset = item.file;
    image.src = boothAssetSrc(item);
    image.alt = '';
    image.draggable = false;
    image.className = 'pixel-sprite';
    sticker.appendChild(image);
    sticker.classList.add('is-pixel');
    sticker.style.zIndex = '1';
    boothEmojis.appendChild(sticker);
    boothState.autoStickers.push(sticker);
  }

  for (let i = 0; i < boothState.autoStickers.length; i += 1) {
    const sticker = boothState.autoStickers[i];
    const face = faces[i];
    if (!face) {
      sticker.style.display = 'none';
      continue;
    }
    const image = sticker.firstChild;
    if (image.dataset.boothAsset !== item.file) {
      image.dataset.boothAsset = item.file;
      image.src = boothAssetSrc(item);
    }
    image.classList.add('pixel-sprite');
    const fit = faceStickerFit(face, mode);
    sticker.style.display = 'block';
    sticker.dataset.size = String(fit.size);
    sticker.dataset.x = String(fit.x);
    sticker.dataset.y = String(fit.y);
    sticker.style.left = `${fit.x * 100}%`;
    sticker.style.top = `${fit.y * 100}%`;
    applyStickerSize(sticker, fit.size);
  }
}

/**
 * Palm countdown. One open palm starts the 5 second timer; holding the palm
 * while it runs cancels it. It only re-arms after the hand leaves for a moment.
 */
/**
 * Palm countdown. The hand tracker records every detection into
 * `boothState.lastHandOpen`, so this works even when the render loop is slow.
 */
/** Called on every hand detection; drives the palm countdown immediately. */

function handleBoothHandUpdate(latest = null, at = null) {
  const now = at || latest?.timestamp || performance.now();
  const hands = latest?.hands || [];
  const peace = hands.some((hand) => hand.gesture === 'peace' || hand.raw === 'peace');

  // The result sheet owns the screen: gestures must not trigger another photo.
  if (boothState.open && !boothResult.hidden) {
    boothState.lastHandShownAt = 0;
    boothState.lastHandOpen = false;
    boothState.openSince = 0;
    story.peaceSince = 0;
    return;
  }

  // Victory sign on the finished tree opens the photo booth.
  if (peace && !boothState.open) {
    // Works both on the finished tree and in the scattered nebula.
    const ready = story.stage === 'gallery' && photos.focusIndex < 0;
    if (ready && !story.peaceArmed) {
      if (!story.peaceSince) story.peaceSince = now;
      if (now - story.peaceSince >= 140) {
        story.peaceArmed = true;
        story.peaceSince = 0;
        showToast('剪刀手 · 打开合照', 1800);
        openBooth(now);
      }
    } else if (!ready) {
      story.peaceSince = 0;
      story.peaceArmed = false;
    }
  } else if (!peace) {
    story.peaceSince = 0;
    story.peaceArmed = false;
  }

  if (!boothState.open) return;
  const open = hands.some((hand) => (
    hand.gesture === 'open' || (hand.count >= 4 && hand.pinch > 0.42)
  ));
  boothState.lastHandAt = now;
  boothState.lastHandOpen = open;
  if (typeof boothGestureLabel !== 'undefined' && boothGestureLabel) {
    boothGestureLabel.textContent = `手势：${latest ? (GESTURE_LABELS[latest.gesture] || GESTURE_LABELS.none) : '未检测到手'}`;
  }
  evaluateBoothPalm(now, open);
}

/** Palm state machine shared by the detection events and the frame loop. */
function evaluateBoothPalm(now, open) {
  if (!boothState.open) return;
  if (!boothResult.hidden) {
    boothState.openSince = 0;
    return;
  }
  if (!open) {
    boothState.openSince = 0;
    return;
  }
  if (!boothState.openSince) boothState.openSince = now;
  if (now - boothState.openSince < 120) return;
  if (now < (boothState.palmCooldownUntil || 0)) return;

  // Once the countdown starts, holding the palm must NOT interrupt it.
  if (boothState.counting) return;

  boothState.palmCooldownUntil = now + 1500;
  boothState.openSince = now;
  startCountdown({ source: 'gesture' });
  showToast('张开手掌 · 开始 5 秒倒计时', 2000);
}

function updateBoothGesture(now = performance.now()) {
  if (!boothState.open) return;

  // Mirror the tracker directly every frame: this is what drives the badge
  // and the palm countdown, even when no face mode is enabled.
  const latest = tracker.latest;
  if (tracker.running && latest && now - (latest.timestamp || 0) < 1500) {
    const hands = latest.hands || [];
    const open = hands.some((hand) => (
      hand.gesture === 'open' || (hand.count >= 4 && hand.pinch > 0.42)
    ));
    boothState.lastHandAt = now;
    boothState.lastHandOpen = open;
    if (open) boothState.lastHandShownAt = now;
    if (boothGestureLabel) {
      boothGestureLabel.textContent = `手势：${GESTURE_LABELS[latest.gesture] || GESTURE_LABELS.none}`;
    }
    evaluateBoothPalm(now, open);
    return;
  }

  // Keep the last known gesture visible for a moment so a quick glance at the
  // palm still shows "张开手掌" instead of flickering back to idle.
  if (boothGestureLabel) {
    const shown = now - (boothState.lastHandShownAt || 0) < 1400 && boothState.lastHandOpen;
    boothGestureLabel.textContent = !tracker.running
      ? '手势：摄像头未开启'
      : shown ? '手势：张开手掌' : '手势：未检测到手';
  }
  evaluateBoothPalm(now, false);
}

function updateFaceTracking() {
  if (!boothState.open) return;
  const mode = boothState.faceMode;
  if (!mode) return;
  const now = performance.now();

  if (!boothState.faceDetection) {
    if (boothState.faceChecking) return;
    boothState.faceChecking = true;
    Promise.race([
      getFaceDetector(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 15000)),
    ])
      .then((instance) => {
        boothState.faceDetection = instance;
        boothState.faceTrackedAt = 0;
        boothState.faceChecking = false;
      })
      .catch((error) => {
        console.warn('face detector unavailable', error);
        boothState.faceMode = null;
        boothState.faceChecking = false;
        syncFaceStickers();
        syncFaceButtons();
        showToast('人脸跟随不可用，可以手动拖动贴纸', 3000);
      });
    return;
  }

  if (now - boothState.faceTrackedAt > 320 && boothVideo.readyState >= 2) {
    boothState.faceTrackedAt = now;
    try {
      const result = boothState.faceDetection.detectForVideo(boothVideo, now);
      const vw = boothVideo.videoWidth || 640;
      const vh = boothVideo.videoHeight || 480;
      boothState.faceLandmarks = (result.detections || [])
        .map((detection) => {
          const box = detection.boundingBox || {};
          const keypoints = detection.keypoints || [];
          const eyes = keypoints.slice(0, 2);
          let cx = 0.5;
          let cy = 0.42;
          if (eyes.length === 2 && Number.isFinite(eyes[0].x) && Number.isFinite(eyes[1].x)) {
            // Keypoints are already normalized video coordinates.
            cx = (eyes[0].x + eyes[1].x) / 2;
            cy = (eyes[0].y + eyes[1].y) / 2;
          } else if (Number.isFinite(box.originX) && Number.isFinite(box.width)) {
            cx = (box.originX + box.width / 2) / vw;
            cy = (box.originY + box.height / 2) / vh;
          }
          // The face box is square; keep its pixel size for scaling.
          const facePx = Math.max(Math.abs(box.width || 0), Math.abs(box.height || 0), vw * 0.12);
          const faceNx = eyes.length === 2 && Number.isFinite(eyes[0].x)
            ? Math.abs(eyes[0].x - eyes[1].x) * 3.4
            : facePx / vw;
          return { cx, cy, w: faceNx, facePx, video: [vw, vh] };
        })
        .filter((face) => face.w > 0.04)
        .sort((a, b) => b.w - a.w)
        .slice(0, 3);
    } catch (error) {
      console.warn('face tracking failed', error);
    }
  }

  syncFaceStickers();
  const pending = document.body.classList.contains('face-tracking-pending');
  const shouldWait = !boothState.faceLandmarks;
  if (pending !== shouldWait) {
    document.body.classList.toggle('face-tracking-pending', shouldWait);
  }
}

function buildEmojiTray() {
  let doodleCount = 0;
  for (const item of TRAY_ITEMS) {
    if (item.base === DOODLE_BASE && doodleCount === 0) {
      const divider = document.createElement('span');
      divider.className = 'tray-divider';
      divider.textContent = '手绘';
      emojiTray.appendChild(divider);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'emoji-btn';
    const image = document.createElement('img');
    image.dataset.boothAsset = item.file;
    image.src = boothAssetSrc(item);
    image.alt = '';
    image.draggable = false;
    button.appendChild(image);
    button.setAttribute('aria-label', `添加 ${item.char} 贴纸`);
    button.addEventListener('click', () => addSticker(item));
    emojiTray.appendChild(button);
    if (item.base === DOODLE_BASE) doodleCount += 1;
  }
}

async function openBooth(now = null) {
  if (boothState.open) return;
  if (!['finale', 'gallery', 'browse'].includes(story.stage)) {
    showToast('等圣诞树亮起来，再和它拍合照', 2800);
    return;
  }
  if (!tracker.running) {
    if (cameraButton.disabled || cameraRestarting) {
      // A restart is already underway; join it instead of starting another one
      // (which used to leave the loading overlay up forever on phones).
      showToast('摄像头正在准备，稍等一下', 2000);
      const ok = await waitFor(() => tracker.running, 8000);
      if (!ok) {
        showToast('摄像头还没准备好，请再点一次合照', 2600);
        return;
      }
    } else {
      showToast('正在开启摄像头 · 准备合照', 2400);
      await startCamera();
      if (!tracker.running) return;
    }
  }
  if (!tracker.running || !tracker.stream) return;

  // The shared loader belongs to the main gesture flow; the booth has its own
  // preview, so never leave it covering the screen here.
  cameraRestarting = false;
  setLoader(false);

  if (!helpModal.hidden) closeHelp();
  if (photos.focused) photos.close();
  // Portrait recordings shoot 3:4 and keep the ungraded camera; the landscape
  // app shoots 4:3. "原片" starts selected on both.
  setBoothRatio(verticalFrame ? 'portrait' : 'landscape');
  setBoothFilter('none');
  // A photo with the finished tree: pull the nebula back into the tree first,
  // without the transition punch (it would shake and flash the live preview).
  suppressImpact = true;
  if (story.stage === 'gallery') setGalleryState(true);
  suppressImpact = false;

  boothState.open = true;
  boothCameraLock = true;
  story.cameraShake = 0;
  story.cameraKick = 0;
  // A still sky behind the shot: the ambient layers stop their slow drift so
  // nothing crawls or shimmers behind the preview.
  environment.setCalm(true);
  toast.classList.remove('is-shown');
  boothLimitNote.hidden = true;
  boothManage.hidden = true;
  booth.hidden = false;
  boothResult.hidden = true;
  boothFlash.classList.remove('is-active');
  document.body.classList.add('is-booth');
  story.paused = true;

  clearStickers();
  boothState.treeBlob = null;
  boothState.faceLandmarks = null;
  boothState.faceTrackedAt = 0;
  boothState.lastHandAt = 0;
  boothState.lastHandOpen = false;
  boothState.openSince = 0;
  boothState.palmCooldownUntil = performance.now() + 400;
  boothState.openOpenedAt = performance.now();
  // Portrait recordings open on the 3:4 print; the landscape app on 4:3.
  setBoothRatio(verticalFrame ? 'portrait' : 'landscape');
  boothGestureLabel.textContent = '手势：待机';
  syncFaceButtons();
  emojiSize.value = '12';
  emojiSizeValue.textContent = '12%';
  cancelCountdown();
  boothVideo.srcObject = tracker.stream;
  try {
    await boothVideo.play();
  } catch (error) {
    console.warn('booth preview could not autoplay', error);
  }
  // Safari/iOS reports 0×0 until the first frame lands, and a paused element
  // keeps reporting the old size. Capture waits for real dimensions so the
  // photo never gets letterboxed with black bars.
  await waitForVideoFrame();
  resizeBoothStickers();
}

/** Poll a condition until it is true or the timeout elapses. */
function waitFor(check, timeoutMs = 5000, intervalMs = 80) {
  return new Promise((resolve) => {
    const started = performance.now();
    const tick = () => {
      let ok = false;
      try { ok = Boolean(check()); } catch { ok = false; }
      if (ok) { resolve(true); return; }
      if (performance.now() - started > timeoutMs) { resolve(false); return; }
      setTimeout(tick, intervalMs);
    };
    tick();
  });
}

/** Wait one animation frame (lets the browser paint between heavy steps). */
function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/** Resolve once the preview has real, non-zero dimensions (or after a timeout). */
function waitForVideoFrame(timeoutMs = 2000) {
  return new Promise((resolve) => {
    const ready = () => boothVideo.videoWidth > 0 && boothVideo.videoHeight > 0 && boothVideo.readyState >= 2;
    if (ready()) { resolve(true); return; }
    const started = performance.now();
    const tick = () => {
      if (ready()) { resolve(true); return; }
      if (performance.now() - started > timeoutMs) { resolve(false); return; }
      requestAnimationFrame(tick);
    };
    tick();
  });
}

function closeBooth({ silent = false } = {}) {
  if (!boothState.open) return;
  boothState.open = false;
  boothCameraLock = false;
  environment.setCalm(false);
  booth.hidden = true;
  boothResult.hidden = true;
  boothFlash.classList.remove('is-active');
  boothLimitNote.hidden = true;
  boothManage.hidden = true;
  document.body.classList.remove('is-booth');
  story.paused = false;

  cancelCountdown();
  boothVideo.pause();
  boothVideo.srcObject = null;
  clearStickers();
  boothState.faceMode = null;
  boothState.faceLandmarks = null;
  boothState.faceChecking = false;
  syncFaceButtons();

  if (boothState.url) {
    URL.revokeObjectURL(boothState.url);
    boothState.url = null;
  }
  boothState.blob = null;
  boothState.shareFile = null;
  boothState.treeBlob = null;
  boothDownload.removeAttribute('href');

  if (!silent) showToast('合照模式已关闭', 1500);
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawVideoCover(ctx, video, x, y, w, h) {
  // A zero-sized video draws nothing but still fills black; bail out so the
  // caller can retry instead of baking a dark frame into the photo.
  if (!video.videoWidth || !video.videoHeight) return false;
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const targetAspect = w / h;
  const sourceAspect = vw / vh;
  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;
  if (sourceAspect > targetAspect) {
    sw = vh * targetAspect;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / targetAspect;
    sy = (vh - sh) / 2;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.translate(x + w, y);
  ctx.scale(-1, 1);
  try {
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
  } catch (error) {
    console.warn('video frame draw failed', error);
    ctx.restore();
    return false;
  }
  ctx.restore();
  return true;
}

/** Pastel bloom pass: a blurred, lifted copy of the frame under the sharp one. */
function drawDreamyBase(ctx, video, x, y, w, h, preset) {
  ctx.save();
  // Big soft bloom.
  ctx.filter = `blur(${Math.max(9, Math.min(w, h) * 0.044)}px) saturate(118%) brightness(124%)`;
  ctx.globalAlpha = 0.7;
  drawVideoCover(ctx, video, x, y, w, h);
  // Flush highlight wash.
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'screen';
  const wash = ctx.createLinearGradient(x, y, x + w, y + h);
  wash.addColorStop(0, 'rgba(255, 216, 242, 0.24)');
  wash.addColorStop(0.4, 'rgba(216, 204, 255, 0.19)');
  wash.addColorStop(1, 'rgba(186, 218, 255, 0.26)');
  ctx.fillStyle = wash;
  ctx.fillRect(x, y, w, h);
  // Lifted blacks so it feels airy rather than contrasty.
  ctx.globalCompositeOperation = 'lighten';
  ctx.filter = 'none';
  ctx.fillStyle = 'rgba(108, 92, 136, 0.16)';
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  // Soft focus: blur the border, keep the centre sharp (toy-lens look).
  ctx.save();
  const edge = ctx.createRadialGradient(
    x + w / 2, y + h / 2, Math.min(w, h) * 0.18,
    x + w / 2, y + h / 2, Math.max(w, h) * 0.62,
  );
  edge.addColorStop(0, 'rgba(255, 250, 255, 0)');
  edge.addColorStop(0.55, 'rgba(255, 244, 255, 0.13)');
  edge.addColorStop(1, 'rgba(240, 232, 255, 0.4)');
  ctx.fillStyle = edge;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  // Cheap chromatic fringe: re-draw offset colour channels.
  const shift = Math.max(1.6, Math.min(w, h) * 0.006);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.22;
  for (const [dx, dy, color] of [[-shift, 0, '#ff5fa8'], [shift, 0, '#59d6ff']]) {
    const layer = document.createElement('canvas');
    layer.width = Math.max(2, Math.round(w));
    layer.height = Math.max(2, Math.round(h));
    const lctx = layer.getContext('2d');
    lctx.drawImage(ctx.canvas, x, y, w, h, 0, 0, layer.width, layer.height);
    lctx.globalCompositeOperation = 'multiply';
    lctx.fillStyle = color;
    lctx.fillRect(0, 0, layer.width, layer.height);
    ctx.drawImage(layer, x + dx, y + dy, w, h);
  }
  ctx.restore();
}

/** Golden-hour pass: warm glow lifted from the highlights plus a soft light leak. */
function drawWarmBase(ctx, video, x, y, w, h, preset) {
  ctx.save();
  ctx.filter = `blur(${Math.max(8, Math.min(w, h) * 0.03)}px) brightness(118%) saturate(118%)`;
  ctx.globalAlpha = 0.46;
  ctx.globalCompositeOperation = 'screen';
  drawVideoCover(ctx, video, x, y, w, h);
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  const glow = ctx.createRadialGradient(
    x + w * 0.28, y + h * 0.18, Math.min(w, h) * 0.05,
    x + w * 0.28, y + h * 0.18, Math.max(w, h) * 0.78,
  );
  glow.addColorStop(0, 'rgba(255, 214, 148, 0.34)');
  glow.addColorStop(0.4, 'rgba(255, 184, 104, 0.16)');
  glow.addColorStop(1, 'rgba(120, 66, 22, 0.1)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

function drawBoothTint(ctx, x, y, w, h, preset) {
  if (!preset.tint) return;
  ctx.save();
  ctx.fillStyle = preset.tint;
  ctx.fillRect(x, y, w, h);
  if (preset.vignette) {
    const vignette = ctx.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.24, x + w / 2, y + h / 2, Math.max(w, h) * 0.74);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(0.7, `rgba(2, 7, 8, ${preset.vignette * 0.4})`);
    vignette.addColorStop(1, `rgba(2, 7, 8, ${preset.vignette})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

function drawBoothEffects(ctx, x, y, w, h, preset) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  if (preset.leak) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const leak = ctx.createLinearGradient(x, y, x + w, y + h);
    leak.addColorStop(0, 'rgba(255, 212, 138, 0)');
    leak.addColorStop(0.22, `rgba(255, 205, 125, ${preset.leak * 0.65})`);
    leak.addColorStop(0.52, 'rgba(255, 220, 160, 0)');
    leak.addColorStop(1, `rgba(255, 176, 87, ${preset.leak * 0.45})`);
    ctx.fillStyle = leak;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  if (preset.gold) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < preset.gold; i += 1) {
      const bx = x + Math.random() * w;
      const by = y + Math.random() * h;
      const radius = 3 + Math.random() * 12;
      const bokeh = ctx.createRadialGradient(bx, by, 0, bx, by, radius);
      bokeh.addColorStop(0, 'rgba(255, 235, 171, 0.55)');
      bokeh.addColorStop(0.45, 'rgba(255, 203, 112, 0.18)');
      bokeh.addColorStop(1, 'rgba(255, 189, 84, 0)');
      ctx.fillStyle = bokeh;
      ctx.beginPath();
      ctx.arc(bx, by, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (preset.snow) {
    ctx.save();
    for (let i = 0; i < preset.snow; i += 1) {
      const sx = x + Math.random() * w;
      const sy = y + Math.random() * h;
      const radius = 1.1 + Math.random() * 2.8;
      ctx.globalAlpha = 0.25 + Math.random() * 0.65;
      ctx.fillStyle = '#f6fbff';
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (preset.stars) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < preset.stars * 7; i += 1) {
      const sx = x + Math.random() * w;
      const sy = y + Math.random() * h;
      const radius = 2 + Math.random() * 6;
      const star = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
      star.addColorStop(0, 'rgba(255, 248, 220, 0.95)');
      star.addColorStop(0.4, 'rgba(255, 224, 160, 0.35)');
      star.addColorStop(1, 'rgba(255, 214, 140, 0)');
      ctx.fillStyle = star;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (preset.confetti) {
    const colors = ['#ff6b81', '#ffd166', '#7ef0b0', '#8fd8ff', '#ffb0e0'];
    for (let i = 0; i < preset.confetti; i += 1) {
      ctx.save();
      const px = x + Math.random() * w;
      const py = y + Math.random() * h;
      ctx.translate(px, py);
      ctx.rotate(Math.random() * Math.PI);
      ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)];
      ctx.globalAlpha = 0.82;
      const cw = 4 + Math.random() * 4;
      const ch = cw * (1.4 + Math.random());
      ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
      ctx.restore();
    }
  }

  if (preset.snowCover) {
    const cover = ctx.createLinearGradient(0, y + h * 0.5, 0, y + h);
    cover.addColorStop(0, 'rgba(224, 244, 255, 0)');
    cover.addColorStop(1, `rgba(224, 244, 255, ${preset.snowCover * 0.2})`);
    ctx.fillStyle = cover;
    ctx.fillRect(x, y, w, h);
  }

  if (preset.grain) {
    ctx.save();
    const dots = Math.floor(w * h * 0.005);
    for (let i = 0; i < dots; i += 1) {
      const gx = x + Math.random() * w;
      const gy = y + Math.random() * h;
      ctx.globalAlpha = preset.grain * (0.25 + Math.random() * 0.55);
      ctx.fillStyle = Math.random() > 0.45 ? '#fff6e5' : '#12100b';
      const grainSize = Math.random() > 0.82 ? 2 : 1;
      ctx.fillRect(gx, gy, grainSize, grainSize);
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawBoothVideo(ctx, video, x, y, w, h) {
  const preset = activeBoothFilter();
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (preset.dreamy) drawDreamyBase(ctx, video, x, y, w, h, preset);
  else if (preset.warmGlow) drawWarmBase(ctx, video, x, y, w, h, preset);
  ctx.filter = preset.canvas;
  drawVideoCover(ctx, video, x, y, w, h);
  ctx.filter = 'none';
  drawBoothTint(ctx, x, y, w, h, preset);
  drawBoothEffects(ctx, x, y, w, h, preset);
  drawBoothDoodles(ctx, x, y, w, h);
  ctx.restore();
}

function drawBoothDoodles(ctx, x, y, w, h) {
  for (const doodle of boothState.doodles) {
    const raster = boothEmojiCanvases.get(doodle.file);
    const image = boothEmojiImages.get(doodle.file);
    const source = raster || (image && image.complete && image.naturalWidth ? image : null);
    if (!source) continue;
    const size = Math.max(18, (w * doodle.size) / 100);
    ctx.save();
    ctx.translate(x + doodle.x * w, y + doodle.y * h);
    ctx.rotate((doodle.rot * Math.PI) / 180);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.2)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    ctx.drawImage(source, -size / 2, -size / 2, size, size);
    ctx.restore();
  }
}

function drawBoothEmojis(ctx, x, y, w, h) {
  const all = [...(boothState.autoStickers || []).filter((s) => s.style.display !== 'none'), ...boothState.stickers];
  for (const sticker of all) {
    const sizePercent = Number(sticker.dataset.size) || 12;
    const stickerSize = Math.round((Math.min(w, h) * sizePercent) / 100);
    const ex = x + Number(sticker.dataset.x || 0.5) * w;
    const ey = y + Number(sticker.dataset.y || 0.5) * h;
    const raster = boothEmojiCanvases.get(sticker.dataset.emoji);
    const image = boothEmojiImages.get(sticker.dataset.emoji);
    const source = raster || (image && image.complete && image.naturalWidth ? image : null);
    if (!source) continue;
    const rotation = ((Number(sticker.dataset.rot) || 0) * Math.PI) / 180;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(rotation);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.26)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.drawImage(source, -stickerSize / 2, -stickerSize / 2, stickerSize, stickerSize);
    ctx.restore();
  }
}

function buildTreePortraitCanvas() {
  // The photo that hangs on the tree keeps the chosen framing.
  const canvas = document.createElement('canvas');
  const media = boothMedia.getBoundingClientRect();
  const cardAspect = media.width > 0 && media.height > 0 ? media.width / media.height : 4 / 3;
  const longSide = 1200;
  if (cardAspect >= 1) {
    canvas.width = longSide;
    canvas.height = Math.round(longSide / cardAspect);
  } else {
    canvas.height = longSide;
    canvas.width = Math.round(longSide * cardAspect);
  }
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#050208';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawBoothVideo(ctx, boothVideo, 0, 0, canvas.width, canvas.height);
  drawBoothEmojis(ctx, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function captureBooth() {
  if (!boothState.open) return;
  cancelCountdown();
  if (!boothVideo.videoWidth || !boothVideo.videoHeight || boothVideo.readyState < 2) {
    // One more frame usually fixes the 0×0 that Safari reports right after
    // reopening the booth; retry instead of silently capturing a black frame.
    waitForVideoFrame(900).then((ok) => {
      if (ok) captureBooth();
      else showToast('摄像头画面还没准备好，请稍等一下', 2200);
    });
    return;
  }

  const shutter = $('#booth-shutter');
  shutter.disabled = true;
  boothState.treeBlob = null;
  boothLimitNote.hidden = true;
  boothManage.hidden = true;
  boothFlash.classList.remove('is-active');
  void boothFlash.offsetWidth;
  boothFlash.classList.add('is-active');

  // The saved photo is the Polaroid itself: no tree, no background, no cord.
  // The same print is what "挂到树上" adds to the tree.
  const portrait = buildTreePortraitCanvas();
  portrait.toBlob((treeBlob) => {
    boothState.treeBlob = treeBlob;
  }, 'image/png');

  const print = buildPolaroidCanvas(portrait);
  print.toBlob((blob) => {
    shutter.disabled = false;
    if (!blob) {
      showToast('照片生成失败，请重试', 2600);
      return;
    }

    if (boothState.url) URL.revokeObjectURL(boothState.url);
    boothState.blob = blob;
    boothState.url = URL.createObjectURL(blob);
    boothPhoto.src = boothState.url;
    boothDownload.href = boothState.url;
    boothDownload.download = `christmas-photo-${Date.now()}.png`;

    let file = null;
    try {
      file = new File([blob], 'christmas-photo.png', { type: 'image/png' });
    } catch (error) {
      file = null;
    }
    boothState.shareFile = file;
    let shareable = false;
    try {
      shareable = Boolean(file && navigator.canShare && navigator.canShare({ files: [file] }));
    } catch (error) {
      shareable = false;
    }
    boothShare.hidden = !shareable;
    boothResult.hidden = false;
    boothResult.scrollTop = 0;
  }, 'image/png');
}

/**
 * The Polaroid print: the graded portrait in a cream frame with the
 * "Merry Christmas" caption. Sized like the on-screen card (4:3 or 3:4
 * picture), 1080px on the long side.
 */
function buildPolaroidCanvas(printCanvas) {
  const aspect = printCanvas.width / printCanvas.height;
  const isPortrait = aspect < 1;
  const longSide = 1080;
  const cardW = isPortrait ? Math.round(longSide * 0.82) : longSide;
  const pad = Math.round(cardW * 0.045);
  const captionH = Math.round(cardW * 0.1);
  const mediaW = cardW - pad * 2;
  const mediaH = Math.round(mediaW / aspect);
  const cardH = pad * 2 + mediaH + captionH;
  const cardX = 0;
  const cardY = 0;
  const cx = cardW / 2;

  const out = document.createElement('canvas');
  out.width = cardW;
  out.height = cardH;
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Cream paper: the page is transparent outside the print.
  ctx.fillStyle = '#fff8e9';
  roundRectPath(ctx, cardX, cardY, cardW, cardH, 6);
  ctx.fill();

  // A whisper of warm light from the tree, like the on-screen print.
  const spill = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  spill.addColorStop(0, 'rgba(255, 220, 154, 0.05)');
  spill.addColorStop(0.5, 'rgba(255, 219, 151, 0)');
  spill.addColorStop(1, 'rgba(106, 255, 183, 0.025)');
  ctx.fillStyle = spill;
  roundRectPath(ctx, cardX, cardY, cardW, cardH, 6);
  ctx.fill();

  // The print windows on top of the paper.
  const mediaX = cardX + pad;
  const mediaY = cardY + pad;
  ctx.save();
  roundRectPath(ctx, mediaX, mediaY, mediaW, mediaH, 2);
  ctx.clip();
  ctx.drawImage(printCanvas, 0, 0, printCanvas.width, printCanvas.height, mediaX, mediaY, mediaW, mediaH);
  ctx.restore();
  ctx.strokeStyle = 'rgba(191, 157, 96, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(mediaX + 0.5, mediaY + 0.5, mediaW - 1, mediaH - 1);

  // Caption in the deep bottom margin.
  ctx.fillStyle = '#96744e';
  const captionSize = Math.round(cardW * 0.075);
  ctx.font = `italic ${captionSize}px "Snell Roundhand", "Edwardian Script ITC", "Segoe Script", "Brush Script MT", "Lucida Handwriting", cursive`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Merry Christmas', cx, mediaY + mediaH + captionH * 0.5);

  ctx.strokeStyle = 'rgba(191, 157, 96, 0.26)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, cardX + 0.5, cardY + 0.5, cardW - 1, cardH - 1, 6);
  ctx.stroke();

  return out;
}

buildEmojiTray();
setBoothFilter('none');

cameraExpand?.addEventListener('click', openBooth);
$('#callout-booth').addEventListener('click', openBooth);
boothAutoHat.addEventListener('click', () => setFaceMode('hat'));

emojiSize.addEventListener('input', () => {
  const size = Number(emojiSize.value) || 12;
  emojiSizeValue.textContent = `${size}%`;
  if (boothState.selected) applyStickerSize(boothState.selected, size);
});

function stepEmojiSize(delta) {
  const next = clamp(Number(emojiSize.value) + delta, 6, 30);
  emojiSize.value = String(next);
  emojiSize.dispatchEvent(new Event('input'));
}

emojiSmaller.addEventListener('click', () => stepEmojiSize(-1));
emojiBigger.addEventListener('click', () => stepEmojiSize(1));

boothFilters.addEventListener('click', (event) => {
  const button = event.target.closest('.filter-chip');
  if (!button) return;
  if (button.dataset.ratio) {
    setBoothRatio(button.dataset.ratio);
    return;
  }
  if (button.dataset.filter) setBoothFilter(button.dataset.filter);
});

let cameraRestarting = false;

function setBoothRatio(ratio) {
  boothState.ratio = ratio === 'portrait' ? 'portrait' : 'landscape';
  boothMedia.dataset.ratio = boothState.ratio;
  for (const chip of boothFilters.querySelectorAll('.filter-chip[data-ratio]')) {
    chip.classList.toggle('is-active', chip.dataset.ratio === boothState.ratio);
  }
  // Re-fit the stickers/font sizes, because the card width changed.
  resizeBoothStickers();
  if (boothState.faceMode) syncFaceStickers();

}

window.addEventListener('resize', () => {
  if (boothState.open) resizeBoothStickers();
});
function syncCameraAspect() {
  const vw = boothVideo.videoWidth;
  const vh = boothVideo.videoHeight;
  if (!vw || !vh) return;
  boothMedia.style.setProperty('--cam-aspect', String(vw / vh));
  // Never override the user's 横版 / 竖版 choice: the ratio buttons always win.
}

boothVideo.addEventListener('loadedmetadata', () => {
  syncCameraAspect();
  if (boothState.open) resizeBoothStickers();
});
boothVideo.addEventListener('resize', () => {
  syncCameraAspect();
  if (boothState.open) resizeBoothStickers();
});
$('#booth-close-top').addEventListener('click', () => closeBooth());
$('#booth-done').addEventListener('click', () => closeBooth());
$('#booth-result-close').addEventListener('click', () => closeBooth());
$('#booth-clear').addEventListener('click', clearStickers);
$('#booth-shutter').addEventListener('click', () => startCountdown({ source: 'tap' }));
$('#booth-retake').addEventListener('click', () => {
  boothResult.hidden = true;
  cancelCountdown();
  boothState.openSince = 0;
  boothState.palmCooldownUntil = performance.now() + 600;
  boothLimitNote.hidden = true;
  boothManage.hidden = true;
  boothResult.hidden = true;
  boothState.blob = null;
  boothState.shareFile = null;
});

boothAddTree.addEventListener('click', async () => {
  if (!boothState.treeBlob) {
    showToast('照片还在准备，稍等一下再挂', 1800);
    return;
  }
  if (photos.count >= 24) {
    boothLimitNote.hidden = false;
    boothManage.hidden = false;
    return;
  }
  boothAddTree.disabled = true;
  try {
    const file = new File([boothState.treeBlob], 'christmas-selfie.png', { type: 'image/png' });
    const added = await photos.addFiles([file]);
    if (!added) {
      showToast('照片挂上去失败，请重试', 2200);
      return;
    }
    updatePhotoUI();
    if (story.stage === 'finale') photos.start(0.1);
    if (story.stage === 'gallery' || story.stage === 'browse') {
      photos.setGalleryAssembled(true);
    }
    // Give the browser a frame between the upload and the re-layout; on a
    // phone the scene rebuild can otherwise block long enough to look frozen.
    await nextFrame();
    closeBooth({ silent: true });
    await nextFrame();
    showToast('已把这张照片挂到圣诞树上', 2400);
  } finally {
    boothAddTree.disabled = false;
  }
});
boothManage.addEventListener('click', () => {
  closeBooth({ silent: true });
  if (photos.count) {
    beginBrowse();
    focusPhotoWithFX(0);
    showToast('先点垃圾桶删除，或用「清空」全部删除', 3200);
  }
});

boothShare.addEventListener('click', async () => {
  if (!boothState.shareFile || !navigator.share) return;
  try {
    await navigator.share({
      files: [boothState.shareFile],
      title: 'Christmas in Pine',
      text: '我的圣诞树合照',
    });
  } catch (error) {
    if (error?.name !== 'AbortError') showToast('分享失败，可长按图片保存', 2600);
  }
});

if (params.has('debug') || window.__PORTRAIT_PAGE) {
  window.__story = {
    ...(window.__story || {}),
    lightFill: () => story.lightFill,
    boothOpen: openBooth,
    boothClose: closeBooth,
    boothCapture: captureBooth,
    boothState: () => ({
      open: boothState.open,
      stickers: boothState.stickers.length,
      result: !boothResult.hidden,
      hasBlob: Boolean(boothState.blob),
      counting: boothState.counting,
      selectedSize: boothState.selected ? Number(boothState.selected.dataset.size) : null,
      treeBlob: Boolean(boothState.treeBlob),
    }),
  };
}
