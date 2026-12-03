import { FilesetResolver, HandLandmarker } from '../../vendor/mediapipe/vision_bundle.js';

const WASM_PATH = new URL('../../vendor/mediapipe/wasm', import.meta.url).href;
const MODEL_PATH = new URL('../../vendor/models/hand_landmarker.task', import.meta.url).href;

const CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const TIPS = new Set([4, 8, 12, 16, 20]);

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function palmCenter(landmarks) {
  const ids = [0, 5, 9, 13, 17];
  let x = 0;
  let y = 0;
  for (const id of ids) {
    x += landmarks[id].x;
    y += landmarks[id].y;
  }
  return { x: x / ids.length, y: y / ids.length };
}

/**
 * Everything the story needs to know about a single hand.
 */
export function analyzeHand(landmarks) {
  const palm = distance(landmarks[0], landmarks[9]) || 0.001;
  const center = palmCenter(landmarks);

  const up = [
    distance(landmarks[8], landmarks[0]) > distance(landmarks[6], landmarks[0]) * 1.1,
    distance(landmarks[12], landmarks[0]) > distance(landmarks[10], landmarks[0]) * 1.1,
    distance(landmarks[16], landmarks[0]) > distance(landmarks[14], landmarks[0]) * 1.1,
    distance(landmarks[20], landmarks[0]) > distance(landmarks[18], landmarks[0]) * 1.1,
  ];

  const count = up.filter(Boolean).length;
  const pinch = distance(landmarks[4], landmarks[8]) / palm;
  const openness = (
    distance(landmarks[8], center) +
    distance(landmarks[12], center) +
    distance(landmarks[16], center) +
    distance(landmarks[20], center)
  ) / (4 * palm);

  let gesture = 'idle';
  if (count === 0) gesture = 'fist';
  else if (pinch < 0.34) gesture = 'pinch';
  else if (up[0] && up[1] && !up[3] && distance(landmarks[12], landmarks[8]) / palm > 0.42) gesture = 'peace';
  else if (up[0] && !up[1] && !up[2] && !up[3]) gesture = 'point';
  else if (count >= 3) gesture = 'open';

  // How far the index tip reaches from the palm centre, normalised by hand
  // size: rises sharply when the finger pushes toward the lens.
  const indexReach = distance(landmarks[8], center) / palm;
  // Hand size on screen (wrist → middle knuckle), used to detect the hand
  // moving toward / away from the camera.
  const palmSpan = distance(landmarks[0], landmarks[9]) + distance(landmarks[5], landmarks[17]);

  return {
    gesture,
    count,
    pinch,
    openness,
    up,
    indexReach,
    palmSpan,
    x: 1 - center.x,
    y: center.y,
    center,
    tips: {
      thumb: landmarks[4],
      index: landmarks[8],
      middle: landmarks[12],
      ring: landmarks[16],
      pinky: landmarks[20],
    },
    landmarks,
    screen: {
      x: 1 - landmarks[9].x,
      y: landmarks[9].y,
    },
  };
}

/**
 * A forgiving two-hand-heart detector: palms close together and either the
 * thumb tips or the index fingertips nearly touching.
 */
export function analyzeHeart(hands) {
  if (hands.length < 2) return { active: false, score: 0 };

  const a = hands[0];
  const b = hands[1];
  const centerDistance = Math.hypot(a.center.x - b.center.x, a.center.y - b.center.y);
  const thumbDistance = distance(a.tips.thumb, b.tips.thumb);
  const indexDistance = distance(a.tips.index, b.tips.index);
  const tipDistance = Math.min(thumbDistance, indexDistance);

  const close = centerDistance < 0.46;
  const touching = tipDistance < 0.2;
  const pinchingTogether = centerDistance < 0.32 && a.pinch < 0.62 && b.pinch < 0.62;
  const active = close && (touching || pinchingTogether);

  let score = 0;
  if (close) score += 1;
  if (touching) score += 1;
  if (thumbDistance < 0.2) score += 1;
  if (indexDistance < 0.2) score += 1;

  return { active, score, centerDistance, thumbDistance, indexDistance };
}

export class HandTracker {
  constructor({ video, overlay, onGesture, onUpdate, onStage }) {
    this.video = video;
    this.overlay = overlay;
    this.onGesture = onGesture || (() => {});
    this.onUpdate = onUpdate || (() => {});
    this.onStage = onStage || (() => {});

    this.running = false;
    this.latest = null;
    this.gesture = 'none';
    this.lastGesture = 'none';
    this.smooth = { x: 0.5, y: 0.5 };
    this.lastDetect = 0;
    this.raf = 0;
    this.stream = null;
    this.landmarker = null;
    this.delegate = 'GPU';
    this.switching = false;
    this.readyAt = 0;
    this.noHandSince = 0;

    this.overlayContext = overlay.getContext('2d');
    this.ctx = this.overlayContext;
  }

  async start({ portrait = false } = {}) {
    if (this.running) return;

    this.onStage('camera');
    // iPhone Safari returns a landscape 16:9 frame by default, which the booth
    // has to crop hard. Asking for a tall frame when the card is 3:4 keeps the
    // whole sensor usable; the exact size is ignored on hardware that refuses.
    const [width, height] = portrait ? [720, 960] : [960, 720];
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: width },
        height: { ideal: height },
        aspectRatio: { ideal: width / height },
        frameRate: { ideal: 30 },
      },
    });

    this.video.srcObject = this.stream;
    await this.video.play();

    this.onStage('model');
    const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
    const forceCpu = new URLSearchParams(window.location.search).has('cpu');

    const options = {
      baseOptions: {
        modelAssetPath: MODEL_PATH,
        delegate: forceCpu ? 'CPU' : 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    };

    try {
      this.landmarker = await HandLandmarker.createFromOptions(fileset, options);
    } catch (error) {
      console.warn('GPU delegate unavailable, falling back to CPU.', error);
      options.baseOptions.delegate = 'CPU';
      this.landmarker = await HandLandmarker.createFromOptions(fileset, options);
    }

    this.delegate = options.baseOptions.delegate;
    this.readyAt = performance.now();
    this.running = true;
    this.onStage('ready');
    this.resizeOverlay();
    this.loop();
  }

  resizeOverlay() {
    const rect = this.overlay.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (this.overlay.width !== width || this.overlay.height !== height) {
      this.overlay.width = width;
      this.overlay.height = height;
    }
    this.overlayDpr = dpr;
    this.overlaySize = { width: rect.width, height: rect.height };
  }

  loop = () => {
    if (!this.running) return;
    const now = performance.now();

    if (
      this.landmarker &&
      !this.switching &&
      document.visibilityState === 'visible' &&
      this.video.readyState >= 2 &&
      now - this.lastDetect >= 33
    ) {
      this.lastDetect = now;
      try {
        const result = this.landmarker.detectForVideo(this.video, now);
        this.process(result);


        if (!result.landmarks?.length) {
          if (!this.noHandSince) this.noHandSince = now;
          if (this.delegate === 'GPU' && now - this.noHandSince > 6000 && now - this.readyAt > 6000) {
            this.switchToCpu();
          }
        } else {
          this.noHandSince = 0;
        }
      } catch (error) {
        console.warn('hand detection failed', error);
      }
    }

    this.raf = requestAnimationFrame(this.loop);
  };

  async switchToCpu() {
    if (this.switching || this.delegate === 'CPU') return;
    this.switching = true;
    try {
      const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
      const next = await HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
      if (!this.running) {
        next.close();
        return;
      }
      const previous = this.landmarker;
      this.landmarker = next;
      this.delegate = 'CPU';
      this.noHandSince = 0;
      previous?.close();
    } catch (error) {
      console.warn('CPU fallback failed', error);
    } finally {
      this.switching = false;
    }
  }

  process(result) {
    const rawHands = result.landmarks || [];
    this.drawOverlay(rawHands);

    if (!rawHands.length) {
      this.latest = null;
      this.setGesture('none');
      this.onUpdate(null);
      return;
    }

    const hands = rawHands.map((landmarks, i) => {
      const info = analyzeHand(landmarks);
      const label = result.handednesses?.[i]?.[0]?.label || '';
      // The camera image is not mirrored, while MediaPipe's handedness assumes
      // a mirrored selfie image. Swap so "left" matches the user's left hand.
      info.side = label === 'Left' ? 'right' : label === 'Right' ? 'left' : 'unknown';
      info.rawSide = label;
      return info;
    });

    const primary = hands[0];
    this.smooth.x += (primary.x - this.smooth.x) * 0.35;
    this.smooth.y += (primary.y - this.smooth.y) * 0.35;

    const heart = analyzeHeart(hands);
    const bothOpen = hands.length >= 2 && hands.filter((hand) => hand.count >= 3).length >= 2;

    let combined = primary.gesture;
    if (heart.active) combined = 'heart';
    else if (bothOpen) combined = 'two-open';

    this.latest = {
      hands,
      primary,
      gesture: combined,
      heart,
      bothOpen,
      rawCount: hands.length,
      x: this.smooth.x,
      y: this.smooth.y,
      pinch: primary.pinch,
      pinchPoint: {
        x: 1 - (primary.tips.thumb.x + primary.tips.index.x) / 2,
        y: (primary.tips.thumb.y + primary.tips.index.y) / 2,
      },
      timestamp: performance.now(),
    };

    this.setGesture(combined);
    this.onUpdate(this.latest);
  }

  setGesture(gesture) {
    if (gesture === this.lastGesture) return;
    this.lastGesture = gesture;
    this.gesture = gesture;
    this.onGesture(gesture, this.latest);
  }

  drawOverlay(hands) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.resizeOverlay();
    const { width, height } = this.overlaySize;
    if (width < 2 || height < 2) return;

    const dpr = this.overlayDpr || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    if (!hands.length) return;

    const vw = this.video.videoWidth || 640;
    const vh = this.video.videoHeight || 480;
    const scale = Math.max(width / vw, height / vh);
    const drawWidth = vw * scale;
    const drawHeight = vh * scale;
    const offsetX = (width - drawWidth) / 2;
    const offsetY = (height - drawHeight) / 2;

    const project = (point) => ({
      x: offsetX + (1 - point.x) * drawWidth,
      y: offsetY + point.y * drawHeight,
    });

    for (const landmarks of hands) {
      const points = landmarks.map(project);

      ctx.save();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = 'rgba(255, 196, 236, 0.82)';
      ctx.shadowColor = 'rgba(255, 110, 210, 0.9)';
      ctx.shadowBlur = 7;
      ctx.beginPath();
      for (const [a, b] of CONNECTIONS) {
        ctx.moveTo(points[a].x, points[a].y);
        ctx.lineTo(points[b].x, points[b].y);
      }
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.shadowColor = 'rgba(255, 150, 225, 1)';
      ctx.shadowBlur = 6;
      for (let i = 0; i < points.length; i += 1) {
        const radius = TIPS.has(i) ? 2.1 : 1.4;
        ctx.beginPath();
        ctx.arc(points[i].x, points[i].y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  clearOverlay() {
    if (!this.ctx) return;
    const { width, height } = this.overlaySize || { width: 0, height: 0 };
    this.ctx.clearRect(0, 0, width, height);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);

    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }

    this.video.srcObject = null;

    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }

    this.latest = null;
    this.gesture = 'none';
    this.lastGesture = 'none';
    this.clearOverlay();
  }
}
