import * as THREE from 'three';

const cache = new Map();

function canvasTexture(size, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  paint(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

/** Soft round particle, used for most points. */
export function dotTexture() {
  if (!cache.has('dot')) {
    cache.set('dot', canvasTexture(64, (ctx, s) => {
      const half = s / 2;
      const g = ctx.createRadialGradient(half, half, 0, half, half, half);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.34, 'rgba(255,255,255,0.98)');
      g.addColorStop(0.48, 'rgba(255,255,255,0.7)');
      g.addColorStop(0.62, 'rgba(255,255,255,0.18)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }));
  }
  return cache.get('dot');
}

/** Big diffuse glow sprite. */
export function glowTexture() {
  if (!cache.has('glow')) {
    cache.set('glow', canvasTexture(256, (ctx, s) => {
      const half = s / 2;
      const g = ctx.createRadialGradient(half, half, 0, half, half, half);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.12, 'rgba(255,255,255,0.55)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.16)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }));
  }
  return cache.get('glow');
}

/** Four-point sparkle used for the tree topper and flashes. */
export function starTexture() {
  if (!cache.has('star')) {
    cache.set('star', canvasTexture(256, (ctx, s) => {
      const c = s / 2;
      ctx.translate(c, c);

      // core glow
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, c * 0.5);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.25, 'rgba(255,255,255,0.65)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, c * 0.5, 0, Math.PI * 2);
      ctx.fill();

      // four long spikes
      for (let i = 0; i < 4; i += 1) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 2);
        const spike = ctx.createLinearGradient(0, 0, 0, -c);
        spike.addColorStop(0, 'rgba(255,255,255,1)');
        spike.addColorStop(0.4, 'rgba(255,255,255,0.6)');
        spike.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = spike;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-c * 0.035, -c);
        ctx.lineTo(0, -c * 0.86);
        ctx.lineTo(c * 0.035, -c);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // four short diagonal spikes
      for (let i = 0; i < 4; i += 1) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 2 + Math.PI / 4);
        const spike = ctx.createLinearGradient(0, 0, 0, -c * 0.52);
        spike.addColorStop(0, 'rgba(255,255,255,0.9)');
        spike.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = spike;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-c * 0.028, -c * 0.52);
        ctx.lineTo(0, -c * 0.44);
        ctx.lineTo(c * 0.028, -c * 0.52);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }));
  }
  return cache.get('star');
}
