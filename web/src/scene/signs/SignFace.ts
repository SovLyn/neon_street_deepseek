import * as THREE from 'three';
import type { SignPlan } from '../../types';

const LATIN = '"Space Grotesk Variable", "Space Grotesk", "Microsoft YaHei", "PingFang SC", sans-serif';
const CHINESE = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", sans-serif';
const MONO = '"JetBrains Mono Variable", "JetBrains Mono", monospace';
const PIXELS_PER_METRE = 240;

export interface SignFace {
  texture: THREE.CanvasTexture;
  canvas: HTMLCanvasElement;
}

/** Layout in metre-proportional logical pixels, independent of texture oversampling. */
export function createSignFace(sign: SignPlan): SignFace {
  const width = sign.width * PIXELS_PER_METRE;
  const height = sign.height * PIXELS_PER_METRE;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(THREE.MathUtils.clamp(width, 512, 1600));
  canvas.height = Math.round(THREE.MathUtils.clamp(height, 256, 1600));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Neon signage requires a Canvas 2D context.');
  ctx.scale(canvas.width / width, canvas.height / height);

  const neon = sign.style === 0;
  const edge = Math.min(width, height);
  if (!neon) {
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, '#f2f2f2');
    gradient.addColorStop(0.48, '#dedede');
    gradient.addColorStop(1, '#eeeeee');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#252525';
    ctx.lineWidth = Math.max(1.5, edge * 0.009);
    const inset = edge * 0.043;
    ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  }

  // Small registration ticks give the panels a fabricated, rather than sticker-like, finish.
  ctx.strokeStyle = neon ? 'rgba(225,225,225,0.34)' : '#353535';
  ctx.lineWidth = Math.max(1.2, edge * 0.005);
  ctx.beginPath();
  const tick = edge * 0.055;
  const inset = edge * 0.075;
  for (const x of [inset, width - inset]) {
    for (const y of [inset, height - inset]) {
      const dx = x < width / 2 ? tick : -tick;
      const dy = y < height / 2 ? tick : -tick;
      ctx.moveTo(x + dx, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + dy);
    }
  }
  ctx.stroke();

  if (sign.kind === 'vertical') {
    const characters = Array.from(sign.text).filter((character) => character.trim().length > 0);
    const padding = width * 0.13;
    const hasSubtext = sign.subtext.length > 0 && height > width * 1.8;
    const footer = hasSubtext ? width * 0.38 : 0;
    const row = (height - padding * 2 - footer) / Math.max(1, characters.length);
    for (let i = 0; i < characters.length; i += 1) {
      drawLine(ctx, characters[i], width / 2, padding + row * (i + 0.5),
        width * 0.74, Math.min(row * 0.79, width * 0.86), CHINESE, 800, 0, neon);
    }
    if (hasSubtext) {
      drawLine(ctx, sign.subtext.toUpperCase(), width / 2, height - padding - footer * 0.36,
        width * 0.76, width * 0.105, MONO, 600, 0.1, neon, 10);
    }
  } else {
    const rooftop = sign.kind === 'rooftop';
    const hasSubtext = sign.subtext.length > 0;
    const family = /[\u3400-\u9fff]/u.test(sign.text) ? CHINESE : LATIN;
    drawLine(ctx, sign.text, width / 2, height * (hasSubtext ? 0.41 : 0.5),
      width * (rooftop ? 0.84 : 0.86), height * (rooftop ? 0.44 : 0.5),
      family, 800, 0, neon);
    if (hasSubtext) {
      drawLine(ctx, sign.subtext.toUpperCase(), width / 2, height * 0.79,
        width * 0.78, height * (rooftop ? 0.115 : 0.1), MONO, 600, 0.17, neon, 10);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.name = `sign-face-${sign.id}`;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  return { texture, canvas };
}

/** Fit actual ink bounds as well as advances, so CJK fallback fonts cannot clip. */
function drawLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  maxHeight: number,
  family: string,
  weight: number,
  trackingRatio: number,
  neon: boolean,
  minimumSize = 1,
): void {
  if (!text) return;
  const characters = Array.from(text);
  let size = maxHeight;
  let measuredWidth = 0;
  let ascent = 0;
  let descent = 0;
  let leftOverhang = 0;
  let rightOverhang = 0;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (trackingRatio === 0) {
      const metrics = ctx.measureText(text);
      leftOverhang = Math.max(0, metrics.actualBoundingBoxLeft);
      rightOverhang = Math.max(0, metrics.actualBoundingBoxRight - metrics.width);
      measuredWidth = metrics.width + leftOverhang + rightOverhang;
      ascent = metrics.actualBoundingBoxAscent;
      descent = metrics.actualBoundingBoxDescent;
    } else {
      measuredWidth = 0;
      ascent = 0;
      descent = 0;
      leftOverhang = 0;
      rightOverhang = 0;
      for (let i = 0; i < characters.length; i += 1) {
        const metrics = ctx.measureText(characters[i]);
        measuredWidth += metrics.width;
        ascent = Math.max(ascent, metrics.actualBoundingBoxAscent);
        descent = Math.max(descent, metrics.actualBoundingBoxDescent);
        if (i === 0) leftOverhang = Math.max(0, metrics.actualBoundingBoxLeft);
        if (i === characters.length - 1) {
          rightOverhang = Math.max(0, metrics.actualBoundingBoxRight - metrics.width);
        }
      }
      measuredWidth += size * trackingRatio * (characters.length - 1) + leftOverhang + rightOverhang;
    }
    const fit = Math.min(1, maxWidth / Math.max(1, measuredWidth), maxHeight / Math.max(1, ascent + descent));
    if (fit >= 0.999) break;
    size *= fit * 0.985;
  }
  if (size < minimumSize) return;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = neon ? '#f5f5f5' : '#111111';
  const baseline = y + (ascent - descent) / 2;
  const startX = x - measuredWidth / 2 + leftOverhang;
  const render = (): void => {
    if (trackingRatio === 0) {
      ctx.fillText(text, startX, baseline);
    } else {
      let cursor = startX;
      for (const character of characters) {
        ctx.fillText(character, cursor, baseline);
        cursor += ctx.measureText(character).width + size * trackingRatio;
      }
    }
  };
  if (neon) {
    ctx.shadowColor = 'rgba(230,230,230,0.66)';
    ctx.shadowBlur = Math.min(4, size * 0.028);
    render();
    ctx.shadowBlur = 0;
  }
  render();
}
