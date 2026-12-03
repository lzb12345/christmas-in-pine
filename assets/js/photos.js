import * as THREE from 'three';
import { glowTexture } from './textures.js';
import { placeHang } from './tree.js';

const MAX_PHOTOS = 24;

function easeOutCubic(x) {
  return 1 - Math.pow(1 - x, 3);
}

function easeOutBack(x) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

const captionCache = new Map();
const CAPTION_WIDTH = 1024;
const CAPTION_HEIGHT = 200;

function captionTexture(index, customText = null) {
  const captions = [
    'Merry Christmas',
    'With Love',
    'Winter Magic',
    'Forever Us',
    'Sweet Memories',
    'Happy Holidays',
  ];
  const text = customText || captions[index % captions.length];
  if (captionCache.has(text)) return captionCache.get(text);

  const canvas = document.createElement('canvas');
  canvas.width = CAPTION_WIDTH;
  canvas.height = CAPTION_HEIGHT;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(126, 94, 57, 0.9)';
  ctx.font = 'italic 120px "Snell Roundhand", "Edwardian Script ITC", "Segoe Script", "Brush Script MT", "Lucida Handwriting", cursive';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 4);
  ctx.fillStyle = 'rgba(177, 139, 86, 0.55)';
  ctx.beginPath();
  ctx.arc(canvas.width / 2 - ctx.measureText(text).width / 2 - 22, canvas.height / 2 + 6, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(canvas.width / 2 + ctx.measureText(text).width / 2 + 22, canvas.height / 2 + 6, 4, 0, Math.PI * 2);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  captionCache.set(text, texture);
  return texture;
}

async function makeTexture(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      // Safari can refuse certain blobs; the <img> path is slower but reliable.
      bitmap = await loadImageElement(file);
    }
  }

  // ImageBitmap and <img> expose size under different names.
  const sourceWidth = bitmap.width || bitmap.naturalWidth || 1;
  const sourceHeight = bitmap.height || bitmap.naturalHeight || 1;
  const maxSide = 900;
  const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Fallback decode path for browsers that reject createImageBitmap(blob). */
function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = typeof file === 'string' ? file : URL.createObjectURL(file);
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      if (typeof file !== 'string') URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      if (typeof file !== 'string') URL.revokeObjectURL(url);
      reject(new Error('image decode failed'));
    };
    image.src = url;
  });
}

async function makeTextureFromUrl(url) {
  const image = await loadImageElement(url);
  const sourceWidth = image.naturalWidth || image.width || 1;
  const sourceHeight = image.naturalHeight || image.height || 1;
  const maxSide = 960;
  const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0, width, height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeVideoTexture(url, objectUrl = null) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.src = url;
    video.crossOrigin = 'anonymous';
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.preload = 'auto';

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      const vw = video.videoWidth || 540;
      const vh = video.videoHeight || 960;
      const texture = new THREE.VideoTexture(video);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      video.play().catch(() => {});
      resolve({ texture, video, width: vw, height: vh, objectUrl });
    };

    const fail = () => {
      if (settled) return;
      settled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      reject(new Error('video load failed'));
    };

    video.addEventListener('loadeddata', finish, { once: true });
    video.addEventListener('loadedmetadata', () => {
      setTimeout(finish, 300);
    }, { once: true });
    video.addEventListener('error', fail, { once: true });
    video.load();
  });
}

let cachedLiveBadge = null;
function liveBadgeTexture() {
  if (cachedLiveBadge) return cachedLiveBadge;
  const canvas = document.createElement('canvas');
  canvas.width = 220;
  canvas.height = 76;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(18, 12, 24, 0.78)';
  ctx.beginPath();
  ctx.roundRect(6, 6, 208, 64, 32);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 224, 150, 0.55)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#ff5777';
  ctx.beginPath();
  ctx.arc(44, 38, 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fff9ee';
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('LIVE', 72, 40);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  cachedLiveBadge = texture;
  return texture;
}

/**
 * Tiny framed photos, hung on the front branches like little gifts. A close-up
 * viewer lifts them out of the tree without ever leaving the starlit scene.
 */
export class PhotoOrnaments {
  constructor(scene, camera, theme, treeGroup, { onFocus = null } = {}) {
    this.scene = scene;
    this.camera = camera;
    this.treeGroup = treeGroup || scene;
    this.theme = theme;
    this.onFocus = onFocus || (() => {});
    this.photos = [];
    this.time = 0;
    this.started = false;
    this.focusIndex = -1;
    this.focusT = 0;
    this.galleryMode = false;
    this.galleryAssembled = false;

    this.worldPosition = new THREE.Vector3();
    this.anchorWorld = new THREE.Vector3();
    this.forward = new THREE.Vector3();
    this.focusStart = new THREE.Vector3();
    this.focusTarget = new THREE.Vector3();
    this.parentQuatInverse = new THREE.Quaternion();

    this.buildFocus();
  }

  get count() {
    return this.photos.length;
  }

  get focused() {
    return this.focusIndex >= 0 ? this.photos[this.focusIndex] : null;
  }

  buildFocus() {
    this.focusGroup = new THREE.Group();
    this.focusGroup.visible = false;
    this.focusGroup.renderOrder = 8;
    this.scene.add(this.focusGroup);

    this.focusBackdropMaterial = new THREE.MeshBasicMaterial({
      color: 0x040108,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    this.focusBackdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.focusBackdropMaterial);
    this.focusBackdrop.position.z = -0.14;
    this.focusBackdrop.renderOrder = 7;
    this.focusGroup.add(this.focusBackdrop);

    this.focusPhotoMaterial = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: true,
      toneMapped: false,
    });
    this.focusPhoto = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.focusPhotoMaterial);
    this.focusPhoto.position.z = 0.002;
    this.focusPhoto.renderOrder = 9;
    this.focusGroup.add(this.focusPhoto);

    this.focusFrameMaterial = new THREE.MeshBasicMaterial({
      color: 0xfff8e9,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: true,
      toneMapped: false,
    });
    this.focusFrame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.focusFrameMaterial);
    this.focusFrame.renderOrder = 8;
    this.focusGroup.add(this.focusFrame);

    this.focusCaptionMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: null,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    this.focusCaption = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.focusCaptionMaterial);
    this.focusCaption.position.z = 0.004;
    this.focusCaption.renderOrder = 9;
    this.focusGroup.add(this.focusCaption);

    this.focusGlowMaterial = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: this.theme.accent,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.focusGlow = new THREE.Sprite(this.focusGlowMaterial);
    this.focusGlow.position.z = -0.1;
    this.focusGroup.add(this.focusGlow);
  }

  async addFiles(files) {
    const accepted = Array.from(files).filter((file) => (
      file.type.startsWith('image/') || file.type.startsWith('video/')
    ));
    const room = MAX_PHOTOS - this.photos.length;
    const list = accepted.slice(0, room);
    let added = 0;

    for (const file of list) {
      try {
        if (file.type.startsWith('video/')) {
          const objectUrl = URL.createObjectURL(file);
          const media = await makeVideoTexture(objectUrl, objectUrl);
          this.addPhoto(media.texture, this.photos.length, {
            isVideo: true,
            video: media.video,
            objectUrl: media.objectUrl,
            sourceWidth: media.width,
            sourceHeight: media.height,
          });
          added += 1;
        } else {
          const texture = await makeTexture(file);
          this.addPhoto(texture, this.photos.length);
          added += 1;
        }
      } catch (error) {
        console.warn('Could not read memory', error);
      }
    }

    return added;
  }

  async loadManifest(manifestUrl) {
    try {
      const response = await fetch(manifestUrl);
      if (!response.ok) return 0;
      const data = await response.json();
      const items = Array.isArray(data?.memories) ? data.memories : [];
      const room = MAX_PHOTOS - this.photos.length;
      let added = 0;

      for (const item of items.slice(0, room)) {
        try {
          if (item.type === 'video') {
            const media = await makeVideoTexture(item.src);
            this.addPhoto(media.texture, this.photos.length, {
              isVideo: true,
              video: media.video,
              sourceWidth: media.width,
              sourceHeight: media.height,
            });
            added += 1;
          } else if (item.src) {
            const texture = await makeTextureFromUrl(item.src);
            this.addPhoto(texture, this.photos.length);
            added += 1;
          }
        } catch (error) {
          console.warn('Could not preload memory', item?.src, error);
        }
      }
      return added;
    } catch (error) {
      console.warn('Could not load memories manifest', error);
      return 0;
    }
  }

  addPhoto(texture, index, options = {}) {
    const { isVideo = false, video = null, objectUrl = null, sourceWidth = 0, sourceHeight = 0 } = options;
    const { position: anchor, side } = placeHang(index);
    const outward = new THREE.Vector3(anchor.x, 0, anchor.z);
    if (outward.lengthSq() < 0.01) outward.set(0, 0, 1);
    outward.normalize().multiplyScalar(0.12);
    const assembledPosition = anchor.clone().add(outward).add(new THREE.Vector3(0, 0.03, 0));
    const imageWidth = sourceWidth || texture.image?.videoWidth || texture.image?.width || 1;
    const imageHeight = sourceHeight || texture.image?.videoHeight || texture.image?.height || 1;
    const aspect = THREE.MathUtils.clamp(imageWidth / imageHeight, 0.56, 1.48);
    const height = 0.33 + Math.random() * 0.04;
    const width = height * aspect;

    // Polaroid proportions: slim top/side margins and a deep caption margin.
    const sideBorder = Math.max(0.028, width * 0.075);
    const topBorder = Math.max(0.028, width * 0.05);
    const bottomBorder = Math.max(0.065, width * 0.135);
    const cardWidth = width + sideBorder * 2;
    const cardHeight = height + topBorder + bottomBorder;
    const cardTop = -0.075;
    const cardCenterY = cardTop - cardHeight / 2;
    const imageCenterY = cardTop - topBorder - height / 2;

    // The whole ornament lives in tree space, so it turns with the branches.
    const group = new THREE.Group();
    group.position.copy(anchor);
    group.visible = false;

    const frameMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#fff8e9'),
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      depthWrite: true,
      toneMapped: false,
    });
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(cardWidth, cardHeight), frameMaterial);
    frame.position.set(0, cardCenterY, 0);
    frame.renderOrder = 4;
    group.add(frame);

    const photoMaterial = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0.98,
      side: THREE.DoubleSide,
      depthWrite: true,
      toneMapped: false,
    });
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(width, height), photoMaterial);
    photo.position.set(0, imageCenterY, 0.004);
    photo.renderOrder = 5;
    group.add(photo);

    if (isVideo) {
      const badgeW = Math.min(width * 0.38, 0.13);
      const badgeH = badgeW * (76 / 220);
      const badgeMat = new THREE.MeshBasicMaterial({
        map: liveBadgeTexture(),
        transparent: true,
        opacity: 0.94,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      const badge = new THREE.Mesh(new THREE.PlaneGeometry(badgeW, badgeH), badgeMat);
      badge.position.set(width / 2 - badgeW * 0.62, imageCenterY + height / 2 - badgeH * 0.72, 0.008);
      badge.renderOrder = 6;
      group.add(badge);
    }

    const captionMap = captionTexture(index);
    const captionMaterial = new THREE.MeshBasicMaterial({
      map: captionMap,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const captionWidth = cardWidth * 0.78;
    const caption = new THREE.Mesh(
      new THREE.PlaneGeometry(captionWidth, captionWidth / (CAPTION_WIDTH / CAPTION_HEIGHT)),
      captionMaterial,
    );
    caption.position.set(0, cardTop - cardHeight + bottomBorder * 0.48, 0.006);
    caption.renderOrder = 5;
    group.add(caption);

    // A tiny ribbon and bow turn the frame into a gift for the tree.
    const ribbonColor = new THREE.Color(this.theme.spark || this.theme.accent);
    const ribbonMaterial = new THREE.MeshBasicMaterial({
      color: ribbonColor,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });

    const hanger = new THREE.Group();
    group.add(hanger);
    const bowLeft = new THREE.Mesh(new THREE.PlaneGeometry(0.105, 0.028), ribbonMaterial);
    bowLeft.position.set(-0.047, -0.045, 0.014);
    bowLeft.rotation.z = 0.48;
    hanger.add(bowLeft);
    const bowRight = new THREE.Mesh(new THREE.PlaneGeometry(0.105, 0.028), ribbonMaterial);
    bowRight.position.set(0.047, -0.045, 0.014);
    bowRight.rotation.z = -0.48;
    hanger.add(bowRight);
    const knot = new THREE.Mesh(new THREE.CircleGeometry(0.02, 12), ribbonMaterial);
    knot.position.set(0, -0.045, 0.016);
    hanger.add(knot);

    const stringMaterial = new THREE.LineBasicMaterial({
      color: this.theme.accentSoft || this.theme.accent,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const string = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.2, 0.001),
        new THREE.Vector3(0, -0.06, 0.002),
      ]),
      stringMaterial,
    );
    hanger.add(string);

    const glowMaterial = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: this.theme.accent,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glow = new THREE.Sprite(glowMaterial);
    glow.scale.set(cardWidth * 2.2, cardWidth * 2.2, 1);
    glow.position.set(0, cardCenterY, -0.08);
    group.add(glow);

    group.scale.setScalar(0.001);
    this.treeGroup.add(group);

    const goldenAngle = index * 2.399963 + 0.7;
    const ring = index % 4;
    const cloudRadius = 2.15 + ring * 0.48;
    const cloudHeight = -1.45 + ((index * 0.618) % 1) * 4.25;
    const galleryPosition = new THREE.Vector3(
      Math.cos(goldenAngle) * cloudRadius,
      cloudHeight,
      Math.sin(goldenAngle) * cloudRadius * 0.8,
    );

    const photoEntry = {
      index,
      texture,
      isVideo,
      video,
      objectUrl,
      aspect,
      width,
      height,
      cardWidth,
      cardHeight,
      group,
      hanger,
      photo,
      glow,
      frameMaterial,
      captionMaterial,
      captionTexture: captionMap,
      photoMaterial,
      glowMaterial,
      ribbonMaterial,
      stringMaterial,
      anchor,
      galleryPosition,
      assembledPosition,
      galleryCurrent: galleryPosition.clone().add(new THREE.Vector3(0, 2.2, 0)),
      galleryPhase: Math.random() * Math.PI * 2,
      anchorWorld: new THREE.Vector3(),
      appearsAt: 0,
      dropAt: Infinity,
      drop: 0,
      dropDuration: 0.9 + (index % 5) * 0.07,
      landedAt: Infinity,
      spin: 0,
      sway: Math.random() * Math.PI * 2,
      baseTilt: side * 0.1,
      jolt: 0,
      joltAt: 0,
    };

    this.photos.push(photoEntry);
    this.focusGlowMaterial.color.set(this.theme.accent);

    // Added after the finale began? Let it drift straight into the cloud.
    if (this.galleryMode) this.queueGalleryDrop(photoEntry, 0.2);
    else if (this.started) this.queueDrop(photoEntry, 0.2);
  }

  /** The finale cloud: photos detach from branches and float in the debris. */
  enterGallery(delay = 0.18) {
    this.galleryMode = true;
    this.galleryAssembled = false;
    this.started = true;
    for (const photo of this.photos) {
      photo.hanger.visible = false;
      photo.galleryCurrent.copy(photo.galleryPosition).add(new THREE.Vector3(0, 2.5, 0));
      this.queueGalleryDrop(photo, delay + photo.index * 0.13);
    }
  }

  setGalleryAssembled(assembled) {
    this.galleryAssembled = Boolean(assembled);
  }

  queueGalleryDrop(photo, delay = 0.15) {
    photo.drop = 0;
    photo.dropAt = this.time + delay;
    photo.appearsAt = photo.dropAt;
    photo.landedAt = Infinity;
    photo.jolt = 1;
    photo.joltAt = photo.dropAt + 0.7;
    photo.hanger.visible = false;
  }

  /** Start the little gift rain. Photos added later queue their own drop. */
  start(delay = 0.25) {
    if (this.started) return;
    this.started = true;
    for (const photo of this.photos) {
      this.queueDrop(photo, delay + photo.index * 0.16);
    }
  }

  queueDrop(photo, delay = 0.15) {
    photo.drop = 0;
    photo.dropAt = this.time + delay;
    photo.appearsAt = photo.dropAt;
    photo.landedAt = Infinity;
    photo.jolt = 1;
    photo.joltAt = photo.dropAt + photo.dropDuration + 0.1;
  }

  reRain() {
    for (const photo of this.photos) {
      this.queueDrop(photo, 0.1 + photo.index * 0.16);
    }
  }

  setTheme(theme) {
    this.theme = theme;
    this.focusGlowMaterial.color.set(theme.accent);
    for (const photo of this.photos) {
      photo.glowMaterial.color.set(theme.accent);
      photo.frameMaterial.color.set(theme.spark || '#ffe3a0');
      photo.ribbonMaterial.color.set(theme.spark || theme.accent);
      photo.stringMaterial.color.set(theme.accentSoft || theme.accent);
    }
  }

  /** Cycle through photos. Each pinch is one step; the first opens a close-up. */
  focusNext(step = 1) {
    if (!this.photos.length) return null;
    const next = this.focusIndex < 0
      ? (step > 0 ? 0 : this.photos.length - 1)
      : (this.focusIndex + step + this.photos.length) % this.photos.length;
    return this.focusAt(next);
  }

  focusAt(index) {
    if (index < 0 || index >= this.photos.length) return null;

    if (this.focusIndex >= 0 && this.photos[this.focusIndex]) {
      const old = this.photos[this.focusIndex];
      old.group.visible = true;
      old.jolt = 1;
      old.joltAt = this.time + 0.35;
      if (old.video) old.video.muted = true;
    }

    this.focusIndex = index;
    const photo = this.photos[index];
    photo.group.visible = false;
    if (photo.video) {
      photo.video.play().catch(() => {});
    }

    this.treeGroup.updateMatrixWorld();
    if (this.galleryMode) {
      this.focusStart.copy(photo.group.position).applyMatrix4(this.treeGroup.matrixWorld);
    } else {
      this.focusStart.copy(photo.anchor).applyMatrix4(this.treeGroup.matrixWorld);
    }
    this.focusGroup.position.copy(this.focusStart);
    this.focusGroup.visible = true;
    this.focusGroup.scale.setScalar(0.3);

    this.focusPhotoMaterial.map = photo.texture;
    this.focusPhotoMaterial.needsUpdate = true;
    this.focusCaptionMaterial.map = photo.captionTexture;
    this.focusCaptionMaterial.needsUpdate = true;
    // Portrait prints are taller than the sky left between the camera card and
    // the photo tools, so they sit lower than centre: the card hangs over the
    // top-left corner and would clip a centred portrait.
    // Portrait prints sit low; near-square ones get a small nudge so the
    // top-left corner clears the camera card.
    this.focusLift = photo.aspect < 1 ? -0.17 : (photo.aspect < 1.12 ? -0.08 : 0);
    this.focusT = 0;
    this.onFocus(photo, index);
    return photo;
  }

  /** Give pointer users the same little gift, picked straight off the tree. */
  pick(raycaster) {
    if (!this.photos.length || this.focusIndex >= 0) return -1;
    const meshes = this.photos.map((photo) => photo.photo);
    const hits = raycaster.intersectObjects(meshes, false);
    if (!hits.length) return -1;
    return this.photos.findIndex((photo) => photo.photo === hits[0].object);
  }

  close() {
    if (this.focusIndex >= 0 && this.photos[this.focusIndex]) {
      const old = this.photos[this.focusIndex];
      old.group.visible = true;
      old.jolt = 1;
      old.joltAt = this.time + 0.2;
      if (old.video) old.video.muted = true;
    }
    this.focusIndex = -1;
    this.focusGroup.visible = false;
    this.onFocus(null, -1);
  }

  toggleFocusedMute() {
    const focused = this.focused;
    if (!focused?.video) return true;
    focused.video.muted = !focused.video.muted;
    if (!focused.video.muted) {
      focused.video.volume = 0.85;
      focused.video.play().catch(() => {});
    }
    return focused.video.muted;
  }

  /** Half the visible height of the close-up plane at its distance. */
  focusViewHeight(camera) {
    return Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 2.35;
  }

  update(dt, camera) {
    this.time += dt;
    const time = this.time;
    if (this.treeGroup) this.treeGroup.updateMatrixWorld(true);

    // Local rotation that cancels the tree's spin, so each ornament faces us.
    this.parentQuatInverse.copy(this.treeGroup.quaternion).invert();

    for (const photo of this.photos) {
      this.anchorWorld.copy(photo.anchor).applyMatrix4(this.treeGroup.matrixWorld);
      photo.anchorWorld.copy(this.anchorWorld);

      let appear = 0;
      let fallProgress = 0;
      if (this.started && time >= photo.dropAt) {
        appear = THREE.MathUtils.clamp((time - photo.dropAt) / 0.25, 0, 1);
        fallProgress = THREE.MathUtils.clamp((time - photo.dropAt) / photo.dropDuration, 0, 1);
      }
      photo.drop = fallProgress;

      if (fallProgress >= 1 && photo.landedAt === Infinity) {
        photo.landedAt = time;
        photo.jolt = 1;
      }

      const fallEase = easeOutCubic(fallProgress);
      const suspended = 1 - fallEase;

      if (this.galleryMode) {
        // Scattered: photos drift inside the particle cloud. Assembled: they
        // settle onto their original branch anchors so nothing floats around
        // the finished tree.
        if (this.galleryAssembled) {
          const target = photo.assembledPosition;
          photo.galleryCurrent.lerp(target, 1 - Math.exp(-2.6 * dt));
          photo.group.position.copy(photo.galleryCurrent);
          photo.group.position.y += suspended * 0.42
            + Math.sin(time * 0.75 + photo.galleryPhase) * 0.012;
          photo.group.quaternion.copy(this.parentQuatInverse).multiply(camera.quaternion);
          photo.group.rotateZ(photo.baseTilt * 0.55 + Math.sin(time * 0.55 + photo.galleryPhase) * 0.035);
          photo.group.rotateY(Math.sin(time * 0.42 + photo.galleryPhase) * 0.04);
        } else {
          const spread = 1.12;
          const target = new THREE.Vector3(
            photo.galleryPosition.x * spread + Math.sin(time * 0.38 + photo.galleryPhase) * 0.22,
            photo.galleryPosition.y * 1.05 + Math.sin(time * 0.62 + photo.galleryPhase) * 0.18,
            photo.galleryPosition.z * spread + Math.cos(time * 0.31 + photo.galleryPhase) * 0.22,
          );
          photo.galleryCurrent.lerp(target, 1 - Math.exp(-1.9 * dt));
          photo.group.position.copy(photo.galleryCurrent);
          photo.group.position.y += suspended * 1.9;
          photo.group.quaternion.copy(this.parentQuatInverse).multiply(camera.quaternion);
          photo.group.rotateZ(photo.baseTilt + Math.sin(time * 0.55 + photo.galleryPhase) * 0.16);
          photo.group.rotateY(Math.sin(time * 0.42 + photo.galleryPhase) * 0.18);
        }
      } else {
        const bounce = photo.landedAt === Infinity
          ? 0
          : Math.sin(Math.min(1, (time - photo.landedAt) / 0.7) * Math.PI) * 0.045 * Math.exp(-(time - photo.landedAt) * 2.4);
        photo.group.position.copy(photo.anchor);
        photo.group.position.y += suspended * 3.35 - bounce;
        photo.group.position.x += suspended * 0.32;
        photo.group.position.z += suspended * 0.2;

        // Ornament faces the camera, with just enough swing to feel hung.
        photo.group.quaternion.copy(this.parentQuatInverse).multiply(camera.quaternion);
        const swing = Math.sin(time * 1.35 + photo.sway) * (0.02 + suspended * 0.16);
        photo.group.rotateZ(photo.baseTilt + swing);
        photo.group.rotateY(Math.sin(time * 0.7 + photo.sway) * 0.025);
      }

      const pop = fallProgress >= 1
        ? 1
        : Math.max(0.001, appear * (0.8 + 0.3 * easeOutBack(fallProgress)));
      photo.group.scale.setScalar(pop * (this.galleryMode ? (this.galleryAssembled ? 0.96 : 1.2) : 1));

      if (photo.jolt > 0) {
        const target = time >= photo.joltAt ? 0 : 1;
        photo.jolt += (target - photo.jolt) * (1 - Math.exp(-3 * dt));
      }

      photo.glowMaterial.opacity = 0.06 + Math.abs(Math.sin(time * 0.9 + photo.sway)) * 0.045 + photo.jolt * 0.16;
      photo.group.visible = photo.index !== this.focusIndex && appear > 0.01;
    }

    if (this.focusIndex >= 0) this.updateFocus(dt, camera);
  }

  updateFocus(dt, camera) {
    const photo = this.photos[this.focusIndex];
    if (!photo) return;

    this.focusT = Math.min(1, this.focusT + dt * 2.4);
    const ease = easeOutCubic(this.focusT);

    const distance = 2.35;
    this.forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    this.focusTarget.copy(camera.position).addScaledVector(this.forward, distance);
    // A small upward shift in view space for tall prints (see focusAt).
    if (this.focusLift) {
      this.focusUp = this.focusUp || new THREE.Vector3();
      this.focusUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      this.focusTarget.addScaledVector(this.focusUp, this.focusLift * this.focusViewHeight(camera));
    }
    this.focusGroup.position.lerpVectors(this.focusStart, this.focusTarget, ease);
    this.focusGroup.quaternion.copy(camera.quaternion);
    this.focusGroup.scale.setScalar(0.3 + ease * 0.7);

    const viewHeight = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * distance;
    const viewWidth = viewHeight * camera.aspect;
    const portrait = camera.aspect < 0.8;
    // Big enough to read the picture, still clear of the stage hints and the
    // UI. Landscape photos can use more of the screen height.
    // The portrait page gets the tighter frame (the camera card hangs over the
    // top-left); the landscape page keeps the size that already looked right.
    const maxWidth = viewWidth * (portrait ? 0.6 : 0.6);
    const maxHeight = viewHeight * (portrait ? 0.5 : 0.62);

    let width = maxWidth;
    let height = width / photo.aspect;
    if (height > maxHeight) {
      height = maxHeight;
      width = height * photo.aspect;
    }

    const frameWidth = width * 1.11;
    const frameHeight = height + width * 0.16;
    const photoOffsetY = width * 0.04;

    this.focusPhoto.scale.set(width, height, 1);
    this.focusPhoto.position.y = photoOffsetY;
    this.focusFrame.scale.set(frameWidth, frameHeight, 1);
    const captionWidth = width * 0.8;
    this.focusCaption.scale.set(captionWidth, captionWidth / (CAPTION_WIDTH / CAPTION_HEIGHT), 1);
    this.focusCaption.position.y = -frameHeight / 2 + width * 0.07;
    this.focusGlow.scale.set(Math.max(frameWidth, frameHeight) * 1.55, Math.max(frameWidth, frameHeight) * 1.55, 1);
    this.focusBackdrop.scale.set(viewWidth * 1.35, viewHeight * 1.35, 1);
    this.focusBackdropMaterial.opacity = 0.62 * ease;

    this.focusPhotoMaterial.opacity = 0.99 * ease;
    this.focusFrameMaterial.opacity = 0.9 * ease;
    this.focusCaptionMaterial.opacity = 0.92 * ease;
    this.focusGlowMaterial.opacity = 0.14 * ease;
  }

  /** Remove one photo from the tree and release its scene objects. */
  removeAt(index) {
    if (index < 0 || index >= this.photos.length) return false;
    if (this.focusIndex >= 0) this.close();

    const entry = this.photos[index];
    this.treeGroup.remove(entry.group);
    entry.group.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
    });
    entry.frameMaterial.dispose();
    entry.photoMaterial.dispose();
    entry.glowMaterial.dispose();
    entry.ribbonMaterial.dispose();
    entry.stringMaterial.dispose();
    entry.captionMaterial.dispose();
    entry.texture.dispose();
    if (entry.video) {
      entry.video.pause();
      entry.video.removeAttribute('src');
      entry.video.load();
    }
    if (entry.objectUrl) URL.revokeObjectURL(entry.objectUrl);

    this.photos.splice(index, 1);
    this.focusIndex = -1;
    this.photos.forEach((photo, i) => { photo.index = i; });
    return true;
  }

  clearAll() {
    if (!this.photos.length) return 0;
    if (this.focusIndex >= 0) this.close();
    const count = this.photos.length;
    while (this.photos.length) {
      const entry = this.photos.pop();
      this.treeGroup.remove(entry.group);
      entry.group.traverse((object) => {
        if (object.geometry) object.geometry.dispose();
      });
      entry.frameMaterial.dispose();
      entry.photoMaterial.dispose();
      entry.glowMaterial.dispose();
      entry.ribbonMaterial.dispose();
      entry.stringMaterial.dispose();
      entry.captionMaterial.dispose();
      entry.texture.dispose();
      if (entry.video) {
        entry.video.pause();
        entry.video.removeAttribute('src');
        entry.video.load();
      }
      if (entry.objectUrl) URL.revokeObjectURL(entry.objectUrl);
    }
    this.focusIndex = -1;
    return count;
  }

  reset() {
    this.started = false;
    this.galleryMode = false;
    this.galleryAssembled = false;
    this.focusGroup.visible = false;
    this.focusIndex = -1;
    this.focusT = 0;
    for (const photo of this.photos) {
      photo.drop = 0;
      photo.dropAt = Infinity;
      photo.landedAt = Infinity;
      photo.jolt = 0;
      photo.hanger.visible = true;
      photo.group.scale.setScalar(0.001);
      photo.group.visible = false;
    }
  }
}
