import * as THREE from 'three';

function mulberry32(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a sleek pale cool-grey / off-white architectural terrazzo & micro-cement floor (#E5E4E0)
 * with subtle troweled clouding and fine dark-grey, crisp white, and tiny Prussian-blue speckles,
 * paired with a satin roughness (~0.45) map and micro-aggregate bump map.
 */
export function createTerrazzoFloorTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const rand = mulberry32(8412);

  // Base pale cool-grey/off-white micro-cement (#E5E4E0)
  cCtx.fillStyle = '#E5E4E0';
  cCtx.fillRect(0, 0, size, size);

  // Base satin roughness (~0.45 -> ~115/255)
  rCtx.fillStyle = 'rgb(115,115,115)';
  rCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, size, size);

  // Subtle architectural troweled clouding
  for (let i = 0; i < 60; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rad = 48 + rand() * 140;
    const shade = rand() > 0.5 ? 'rgba(214,213,208,0.16)' : 'rgba(242,241,237,0.18)';
    const g = cCtx.createRadialGradient(cx, cy, 4, cx, cy, rad);
    g.addColorStop(0, shade);
    g.addColorStop(1, 'rgba(229,228,224,0)');
    cCtx.fillStyle = g;
    cCtx.beginPath();
    cCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    cCtx.fill();

    const rVal = Math.round(108 + rand() * 20);
    rCtx.fillStyle = `rgba(${rVal},${rVal},${rVal},0.22)`;
    rCtx.beginPath();
    rCtx.arc(cx, cy, rad * 0.85, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Fine mineral terrazzo aggregate chips (dark-grey, crisp white, cool stone, tiny Prussian-blue accents)
  const drawChip = (
    x: number,
    y: number,
    rad: number,
    color: string,
    roughVal: number,
    bumpVal: number,
  ) => {
    const sides = 4 + Math.floor(rand() * 3);
    cCtx.save();
    cCtx.translate(x, y);
    cCtx.rotate(rand() * Math.PI * 2);
    cCtx.fillStyle = color;
    cCtx.beginPath();
    for (let s = 0; s < sides; s++) {
      const ang = (s / sides) * Math.PI * 2;
      const dist = rad * (0.58 + rand() * 0.55);
      const px = Math.cos(ang) * dist;
      const py = Math.sin(ang) * dist;
      if (s === 0) cCtx.moveTo(px, py);
      else cCtx.lineTo(px, py);
    }
    cCtx.closePath();
    cCtx.fill();
    cCtx.restore();

    rCtx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
    rCtx.fillRect(x - rad * 0.6, y - rad * 0.6, rad * 1.2, rad * 1.2);

    bCtx.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
    bCtx.fillRect(x - rad * 0.5, y - rad * 0.5, rad * 1.0, rad * 1.0);
  };

  // Fine dark-grey mineral flecks
  for (let i = 0; i < 1650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 2.2;
    const c = rand() > 0.45 ? 'rgba(68, 70, 74, 0.55)' : 'rgba(112, 114, 118, 0.45)';
    drawChip(x, y, r, c, 94, 140);
  }

  // Crisp archival white mineral flecks
  for (let i = 0; i < 1500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.9 + rand() * 2.4;
    drawChip(x, y, r, 'rgba(250, 249, 246, 0.78)', 96, 136);
  }

  // Tiny Prussian-blue & slate-cyan terrazzo accent chips (#122640 / #2B5B84)
  for (let i = 0; i < 480; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 2.1;
    const c = rand() > 0.35 ? 'rgba(18, 38, 64, 0.68)' : 'rgba(43, 91, 132, 0.58)';
    drawChip(x, y, r, c, 86, 144);
  }

  // Subtle architectural expansion joint lines (large 2.8m slab grid)
  cCtx.strokeStyle = 'rgba(150, 149, 144, 0.32)';
  cCtx.lineWidth = 1.4;
  for (const offset of [0, size / 2]) {
    cCtx.beginPath();
    cCtx.moveTo(offset, 0);
    cCtx.lineTo(offset, size);
    cCtx.stroke();
    cCtx.beginPath();
    cCtx.moveTo(0, offset);
    cCtx.lineTo(size, offset);
    cCtx.stroke();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3.5, 7);
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3.5, 7);
  roughnessMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3.5, 7);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, roughnessMap, bumpMap };
}

/**
 * Clean matte gallery white plaster texture (#F5F4F0).
 */
export function createGalleryWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(881);

  ctx.fillStyle = '#F5F4F0';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * 1.4;
    const dark = rand() > 0.5;
    ctx.fillStyle = dark ? 'rgba(215, 212, 204, 0.16)' : 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(x, y, r, r);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 3);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Soft warm-white radial light pool decal for floor glow under LED strips.
 */
export function createLightPoolTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    4,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0, 'rgba(255, 240, 210, 0.52)');
  grad.addColorStop(0.35, 'rgba(255, 232, 192, 0.22)');
  grad.addColorStop(0.7, 'rgba(255, 224, 175, 0.06)');
  grad.addColorStop(1, 'rgba(255, 224, 175, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const thumbnailCache = new Map<string, string>();

/**
 * Renders procedural Prussian Blue (#0F294A, #1D3557) and warm cotton-paper (#F4F1EA)
 * botanical & abstract cyanotype photograms onto an HTML5 Canvas.
 */
export function renderProceduralCyanotypeCanvas(
  motif: string,
  seed: number,
  aspect = 0.75,
  baseSize = 768,
): HTMLCanvasElement {
  const w = aspect >= 1 ? baseSize : Math.round(baseSize * aspect);
  const h = aspect >= 1 ? Math.round(baseSize / aspect) : baseSize;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed);

  // 1. Warm cotton-paper base (#F4F1EA)
  ctx.fillStyle = '#F4F1EA';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 3400; i++) {
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(218, 212, 200, 0.3)' : 'rgba(255, 255, 255, 0.38)';
    ctx.fillRect(rand() * w, rand() * h, 1.3, 1.3);
  }

  const marginX = w * 0.075;
  const marginY = h * 0.075;
  const innerW = w - marginX * 2;
  const innerH = h - marginY * 2;

  // 2. Prussian Blue emulsion field (#0F294A -> #1D3557)
  const blueGrad = ctx.createRadialGradient(
    w * (0.46 + rand() * 0.08),
    h * (0.45 + rand() * 0.1),
    innerW * 0.08,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.72,
  );
  blueGrad.addColorStop(0, '#1D3557');
  blueGrad.addColorStop(0.58, '#142F52');
  blueGrad.addColorStop(1, '#0F294A');

  ctx.fillStyle = blueGrad;
  ctx.fillRect(marginX, marginY, innerW, innerH);

  // Hand-brushed emulsion edges
  for (let i = 0; i < 42; i++) {
    ctx.fillStyle =
      rand() > 0.35 ? 'rgba(15, 41, 74, 0.78)' : 'rgba(29, 53, 87, 0.58)';
    const bw = 14 + rand() * 38;
    const bh = 4 + rand() * 13;
    if (i % 4 === 0) {
      ctx.fillRect(marginX - rand() * 14, marginY + rand() * innerH, bw, bh);
    } else if (i % 4 === 1) {
      ctx.fillRect(w - marginX - bw + rand() * 14, marginY + rand() * innerH, bw, bh);
    } else if (i % 4 === 2) {
      ctx.fillRect(marginX + rand() * innerW, marginY - rand() * 12, bh, bw);
    } else {
      ctx.fillRect(marginX + rand() * innerW, h - marginY - bw + rand() * 12, bh, bw);
    }
  }

  // Organic ferric wash mottling
  for (let i = 0; i < 24; i++) {
    const cx = marginX + rand() * innerW;
    const cy = marginY + rand() * innerH;
    const r = 32 + rand() * 95;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    g.addColorStop(0, rand() > 0.5 ? 'rgba(42, 82, 128, 0.18)' : 'rgba(8, 22, 44, 0.22)');
    g.addColorStop(1, 'rgba(15, 41, 74, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(marginX + 6, marginY + 6, innerW - 12, innerH - 12);
  ctx.clip();

  const paperColor = (alpha = 0.9) => `rgba(244, 241, 234, ${alpha})`;

  const drawBotanicalLeaf = (
    x: number,
    y: number,
    len: number,
    wid: number,
    angle: number,
    alpha = 0.9,
  ) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = paperColor(alpha);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(wid, -len * 0.45, 0, -len);
    ctx.quadraticCurveTo(-wid, -len * 0.45, 0, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(29, 53, 87, 0.35)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.lineTo(0, -len * 0.85);
    ctx.stroke();
    ctx.restore();
  };

  if (motif === 'fern_umbel') {
    // Tall arching fern fronds + delicate wild umbel starbursts
    for (let f = 0; f < 3; f++) {
      const fx = w * (0.28 + f * 0.22);
      const tilt = (f - 1) * 0.22;
      const frondH = innerH * (0.68 + (f === 1 ? 0.16 : 0));
      ctx.strokeStyle = paperColor(0.92);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(fx, h - marginY);
      const topX = fx + Math.sin(tilt) * frondH * 0.45;
      const topY = h - marginY - frondH;
      ctx.quadraticCurveTo(fx, h - marginY - frondH * 0.55, topX, topY);
      ctx.stroke();

      for (let p = 2; p < 19; p++) {
        const pt = p / 20;
        const px = THREE.MathUtils.lerp(fx, topX, pt);
        const py = THREE.MathUtils.lerp(h - marginY, topY, pt);
        const pinnaLen = (1 - pt * 0.72) * 58;
        drawBotanicalLeaf(px, py, pinnaLen, 8.5 * (1 - pt * 0.5), -1.12 + tilt, 0.9);
        drawBotanicalLeaf(px, py, pinnaLen, 8.5 * (1 - pt * 0.5), 1.12 + tilt, 0.9);
      }
    }
    // Delicate Queen Anne's lace umbels
    for (let u = 0; u < 3; u++) {
      const ux = marginX + innerW * (0.2 + u * 0.3);
      const uy = marginY + innerH * (0.22 + (u % 2) * 0.14);
      ctx.strokeStyle = paperColor(0.75);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ux + (rand() - 0.5) * 40, h - marginY);
      ctx.lineTo(ux, uy);
      ctx.stroke();
      for (let ray = 0; ray < 18; ray++) {
        const ang = (ray / 18) * Math.PI * 2;
        const rLen = 28 + rand() * 18;
        const rx = ux + Math.cos(ang) * rLen;
        const ry = uy + Math.sin(ang) * rLen;
        ctx.beginPath();
        ctx.moveTo(ux, uy);
        ctx.lineTo(rx, ry);
        ctx.stroke();
        ctx.fillStyle = paperColor(0.95);
        ctx.beginPath();
        ctx.arc(rx, ry, 2.5 + rand() * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (motif === 'prism_refraction') {
    const cx = w * 0.5;
    const cy = h * 0.48;
    // Translucent caustic light beams
    for (let i = 0; i < 14; i++) {
      const a = rand() * Math.PI * 2;
      const g = ctx.createLinearGradient(
        cx,
        cy,
        cx + Math.cos(a) * w * 0.6,
        cy + Math.sin(a) * h * 0.6,
      );
      g.addColorStop(0, paperColor(0.62));
      g.addColorStop(1, 'rgba(244, 241, 234, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a - 0.08) * w * 0.65, cy + Math.sin(a - 0.08) * h * 0.65);
      ctx.lineTo(cx + Math.cos(a + 0.08) * w * 0.65, cy + Math.sin(a + 0.08) * h * 0.65);
      ctx.closePath();
      ctx.fill();
    }
    // Crisp triangular glass prism silhouettes
    for (let t = 0; t < 4; t++) {
      const tx = cx + (rand() - 0.5) * innerW * 0.45;
      const ty = cy + (rand() - 0.5) * innerH * 0.45;
      const rad = 54 + rand() * 52;
      const rot = rand() * Math.PI;
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(rot);
      ctx.fillStyle = paperColor(0.28);
      ctx.strokeStyle = paperColor(0.95);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let v = 0; v < 3; v++) {
        const va = (v / 3) * Math.PI * 2;
        if (v === 0) ctx.moveTo(Math.cos(va) * rad, Math.sin(va) * rad);
        else ctx.lineTo(Math.cos(va) * rad, Math.sin(va) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else if (motif === 'coastal_tide') {
    const horizonY = marginY + innerH * 0.38;
    const skyGrad = ctx.createLinearGradient(0, marginY, 0, horizonY);
    skyGrad.addColorStop(0, 'rgba(244, 241, 234, 0.72)');
    skyGrad.addColorStop(1, 'rgba(244, 241, 234, 0.94)');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(marginX, marginY, innerW, horizonY - marginY);

    for (let s = 0; s < 34; s++) {
      const y = horizonY + 8 + (s / 34) * (innerH * 0.58);
      ctx.strokeStyle = paperColor(0.18 + (s / 34) * 0.65);
      ctx.lineWidth = 1.4 + rand() * 3.8;
      ctx.beginPath();
      ctx.moveTo(marginX, y);
      ctx.bezierCurveTo(
        marginX + innerW * 0.3,
        y + (rand() - 0.5) * 18,
        marginX + innerW * 0.7,
        y + (rand() - 0.5) * 18,
        w - marginX,
        y,
      );
      ctx.stroke();
    }
  } else if (motif === 'winter_canopy') {
    // Rich white sky background inside emulsion frame with branching dark Prussian oak boughs
    ctx.fillStyle = paperColor(0.94);
    ctx.fillRect(marginX + 10, marginY + 10, innerW - 20, innerH - 20);

    const drawBranch = (x: number, y: number, len: number, ang: number, depth: number) => {
      if (depth <= 0 || len < 5) return;
      const nx = x + Math.sin(ang) * len;
      const ny = y - Math.cos(ang) * len;
      ctx.strokeStyle = depth > 3 ? '#0F294A' : '#1D3557';
      ctx.lineWidth = Math.max(0.9, depth * 1.45);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      drawBranch(nx, ny, len * 0.74, ang - 0.32 - rand() * 0.25, depth - 1);
      drawBranch(nx, ny, len * 0.72, ang + 0.32 + rand() * 0.25, depth - 1);
      if (rand() > 0.55) {
        drawBranch(nx, ny, len * 0.6, ang + (rand() - 0.5) * 0.4, depth - 2);
      }
    };
    drawBranch(w * 0.52, h - marginY, innerH * 0.24, -0.05, 8);
    drawBranch(marginX, h * 0.42, innerH * 0.16, 1.15, 6);
    drawBranch(w - marginX, h * 0.35, innerH * 0.16, -1.15, 6);
  } else if (motif === 'kelp') {
    for (let s = 0; s < 5; s++) {
      let sx = marginX + innerW * (0.18 + s * 0.16 + (rand() - 0.5) * 0.06);
      let sy = h - marginY;
      ctx.strokeStyle = paperColor(0.88);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      const steps = 14;
      for (let k = 1; k <= steps; k++) {
        const ny = sy - (innerH * 0.88) / steps;
        const nx = sx + Math.sin(k * 0.7 + s) * 24 + (rand() - 0.5) * 14;
        ctx.lineTo(nx, ny);
        if (k > 1 && k < steps) {
          drawBotanicalLeaf(
            nx,
            ny,
            42 + rand() * 46,
            10 + rand() * 8,
            (k % 2 === 0 ? 1 : -1) * (0.45 + rand() * 0.4),
            0.84,
          );
          ctx.fillStyle = paperColor(0.95);
          ctx.beginPath();
          ctx.ellipse(nx + (k % 2 === 0 ? 6 : -6), ny, 4.5, 6.5, 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
        sx = nx;
        sy = ny;
      }
      ctx.stroke();
    }
  } else if (motif === 'eucalyptus') {
    for (let b = 0; b < 3; b++) {
      let bx = w * (0.28 + b * 0.22);
      let by = h - marginY;
      ctx.strokeStyle = paperColor(0.92);
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      for (let step = 1; step <= 11; step++) {
        const ny = by - (innerH * 0.82) / 11;
        const nx = bx + (rand() - 0.5) * 28;
        ctx.lineTo(nx, ny);
        const side = step % 2 === 0 ? 1 : -1;
        ctx.save();
        ctx.translate(nx, ny);
        ctx.rotate(side * (0.65 + rand() * 0.3));
        ctx.fillStyle = paperColor(0.78 + rand() * 0.18);
        ctx.beginPath();
        ctx.ellipse(0, -18, 18 + rand() * 7, 22 + rand() * 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        bx = nx;
        by = ny;
      }
      ctx.stroke();
    }
  } else if (motif === 'umbel') {
    for (let i = 0; i < 6; i++) {
      const ux = marginX + innerW * (0.18 + rand() * 0.64);
      const uy = marginY + innerH * (0.18 + rand() * 0.48);
      ctx.strokeStyle = paperColor(0.8);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + (rand() - 0.5) * 120, h - marginY);
      ctx.quadraticCurveTo(ux, h * 0.65, ux, uy);
      ctx.stroke();
      for (let r = 0; r < 24; r++) {
        const a = (r / 24) * Math.PI * 2;
        const rad = 32 + rand() * 26;
        const rx = ux + Math.cos(a) * rad;
        const ry = uy + Math.sin(a) * rad;
        ctx.beginPath();
        ctx.moveTo(ux, uy);
        ctx.lineTo(rx, ry);
        ctx.stroke();
        ctx.fillStyle = paperColor(0.95);
        ctx.beginPath();
        ctx.arc(rx, ry, 2.2 + rand() * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (motif === 'solar_eclipse') {
    const cx = w * 0.5;
    const cy = h * 0.48;
    for (let r = 6; r >= 1; r--) {
      const rad = (Math.min(innerW, innerH) * 0.38 * r) / 6;
      const g = ctx.createRadialGradient(cx, cy, rad * 0.5, cx, cy, rad);
      g.addColorStop(0, 'rgba(244, 241, 234, 0.05)');
      g.addColorStop(0.82, 'rgba(244, 241, 234, 0.36)');
      g.addColorStop(1, 'rgba(244, 241, 234, 0.88)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#0F294A';
    ctx.beginPath();
    ctx.arc(cx + 8, cy - 6, Math.min(innerW, innerH) * 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === 'poppy') {
    for (let i = 0; i < 6; i++) {
      const sx = marginX + innerW * (0.18 + i * 0.13);
      const topY = marginY + innerH * (0.16 + rand() * 0.32);
      const topX = sx + (rand() - 0.5) * 44;
      ctx.strokeStyle = paperColor(0.9);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx, h - marginY);
      ctx.quadraticCurveTo(sx + (rand() - 0.5) * 40, h * 0.55, topX, topY);
      ctx.stroke();

      ctx.fillStyle = paperColor(0.95);
      ctx.beginPath();
      ctx.ellipse(topX, topY - 12, 16 + rand() * 8, 22 + rand() * 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = paperColor(0.88);
      ctx.beginPath();
      ctx.ellipse(topX, topY - 34, 18 + rand() * 6, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (motif === 'coral') {
    const branch = (x: number, y: number, len: number, angle: number, depth: number) => {
      if (depth <= 0 || len < 6) return;
      const nx = x + Math.sin(angle) * len;
      const ny = y - Math.cos(angle) * len;
      ctx.strokeStyle = paperColor(0.58 + depth * 0.07);
      ctx.lineWidth = Math.max(1, depth * 0.9);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      branch(nx, ny, len * 0.76, angle - 0.34 + (rand() - 0.5) * 0.18, depth - 1);
      branch(nx, ny, len * 0.74, angle + 0.34 + (rand() - 0.5) * 0.18, depth - 1);
    };
    branch(w * 0.5, h - marginY - 10, innerH * 0.22, 0, 7);
  } else if (motif === 'reed') {
    for (let i = 0; i < 14; i++) {
      const sx = marginX + innerW * (0.12 + rand() * 0.76);
      const ex = sx + 35 + rand() * 75;
      const ey = marginY + innerH * (0.12 + rand() * 0.35);
      ctx.strokeStyle = paperColor(0.7 + rand() * 0.25);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(sx, h - marginY);
      ctx.quadraticCurveTo(sx + 10, h * 0.55, ex, ey);
      ctx.stroke();
      for (let p = 0; p < 18; p++) {
        const pt = p / 18;
        const px = THREE.MathUtils.lerp(sx + (ex - sx) * 0.65, ex, pt);
        const py = THREE.MathUtils.lerp(h * 0.45, ey, pt);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + 12 + rand() * 14, py - 10 - rand() * 12);
        ctx.stroke();
      }
    }
  } else if (motif === 'ginkgo') {
    for (let i = 0; i < 18; i++) {
      const lx = marginX + innerW * (0.14 + rand() * 0.72);
      const ly = marginY + innerH * (0.14 + rand() * 0.72);
      const rad = 28 + rand() * 26;
      const rot = (rand() - 0.5) * Math.PI * 1.4;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.fillStyle = paperColor(0.58 + rand() * 0.35);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rad, -Math.PI * 0.78, -Math.PI * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = paperColor(0.88);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, rad * 0.55);
      ctx.stroke();
      ctx.restore();
    }
  } else if (motif === 'lunar_phases') {
    const cx = w * 0.5;
    for (let i = 0; i < 7; i++) {
      const cy = marginY + innerH * (0.12 + (i / 6) * 0.76);
      const r = 28;
      ctx.fillStyle = paperColor(0.92);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      const shadowOffset = (i - 3) * 14;
      if (Math.abs(shadowOffset) > 2) {
        ctx.fillStyle = '#0F294A';
        ctx.beginPath();
        ctx.arc(cx + shadowOffset, cy, r * 0.94, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (motif === 'nautilus') {
    const cx = w * 0.52;
    const cy = h * 0.52;
    ctx.strokeStyle = paperColor(0.92);
    for (let k = 0; k < 44; k++) {
      const theta = k * 0.28;
      const r = 6 * Math.exp(0.115 * theta);
      const x = cx + Math.cos(theta) * r;
      const y = cy + Math.sin(theta) * r;
      const nextTheta = (k + 1) * 0.28;
      const nextR = 6 * Math.exp(0.115 * nextTheta);
      const nx = cx + Math.cos(nextTheta) * nextR;
      const ny = cy + Math.sin(nextTheta) * nextR;

      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.stroke();

      if (k % 2 === 0) {
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(theta) * r * 0.55, cy + Math.sin(theta) * r * 0.55);
        ctx.quadraticCurveTo(
          cx + Math.cos(theta + 0.2) * r * 0.8,
          cy + Math.sin(theta + 0.2) * r * 0.8,
          x,
          y,
        );
        ctx.stroke();
      }
    }
  } else if (motif === 'horizon') {
    const horizonY = marginY + innerH * 0.44;
    const skyGrad = ctx.createLinearGradient(0, marginY, 0, horizonY);
    skyGrad.addColorStop(0, 'rgba(244, 241, 234, 0.78)');
    skyGrad.addColorStop(1, 'rgba(244, 241, 234, 0.95)');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(marginX, marginY, innerW, horizonY - marginY);

    for (let wv = 0; wv < 28; wv++) {
      const y = horizonY + 8 + wv * ((innerH * 0.53) / 28);
      ctx.strokeStyle = paperColor(0.2 + (wv / 28) * 0.58);
      ctx.lineWidth = 1.5 + rand() * 3.5;
      ctx.beginPath();
      ctx.moveTo(marginX, y);
      ctx.bezierCurveTo(
        marginX + innerW * 0.33,
        y + (rand() - 0.5) * 14,
        marginX + innerW * 0.66,
        y + (rand() - 0.5) * 14,
        w - marginX,
        y,
      );
      ctx.stroke();
    }
  } else {
    // constellation / default
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.strokeStyle = paperColor(0.42);
    ctx.lineWidth = 1.2;
    for (let r = 1; r <= 4; r++) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * Math.min(innerW, innerH) * 0.11, 0, Math.PI * 2);
      ctx.stroke();
    }
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 38; i++) {
      const sx = marginX + 20 + rand() * (innerW - 40);
      const sy = marginY + 20 + rand() * (innerH - 40);
      pts.push([sx, sy]);
      const rad = 1.5 + rand() * 4.5;
      const sg = ctx.createRadialGradient(sx, sy, 0.5, sx, sy, rad * 3);
      sg.addColorStop(0, paperColor(0.98));
      sg.addColorStop(1, 'rgba(244, 241, 234, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sx, sy, rad * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = paperColor(0.32);
    ctx.lineWidth = 1;
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      ctx.moveTo(pts[i][0], pts[i][1]);
      ctx.lineTo(pts[(i + 5) % pts.length][0], pts[(i + 5) % pts.length][1]);
      ctx.stroke();
    }
  }

  ctx.restore();
  return canvas;
}

export function createProceduralCyanotypeTexture(
  motif: string,
  seed: number,
  maxAnisotropy: number,
  aspect = 0.75,
): THREE.CanvasTexture {
  const canvas = renderProceduralCyanotypeCanvas(motif, seed, aspect, 768);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function getProceduralThumbnailDataUrl(
  motif: string,
  seed: number,
  aspect = 0.75,
): string {
  const key = `${motif}:${seed}:${aspect.toFixed(2)}`;
  const cached = thumbnailCache.get(key);
  if (cached) return cached;
  const canvas = renderProceduralCyanotypeCanvas(motif, seed, aspect, 280);
  const url = canvas.toDataURL('image/jpeg', 0.82);
  thumbnailCache.set(key, url);
  return url;
}

export interface PlaqueInfo {
  title: string;
  subtitle: string;
  artist: string;
  curatorName?: string;
  mirrorQuote?: string;
  dedicationLetter: string;
  institution: string;
  dates: string;
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines?: number,
): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = '';

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      lines.push(line);
      line = words[i];
      if (maxLines && lines.length >= maxLines) {
        return lines;
      }
    } else {
      line = testLine;
    }
  }
  if (line && (!maxLines || lines.length < maxLines)) {
    lines.push(line);
  }
  return lines;
}

/**
 * High-resolution editorial hero typography wall rendered onto CanvasTexture
 * for the entrance freestanding partition wall (two-column statement + crimson seal).
 */
export function createEntrancePlaqueTexture(
  info: PlaqueInfo,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 2048;
  const h = 1200;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Subtle architectural gallery-white surface with gentle metallic light gradient
  const bgGrad = ctx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, '#F7F6F2');
  bgGrad.addColorStop(0.55, '#F5F4F0');
  bgGrad.addColorStop(1, '#ECEAE4');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle top Prussian Blue architectural bar & fine hairline perimeter
  ctx.fillStyle = '#122640';
  ctx.fillRect(0, 0, w, 10);

  ctx.strokeStyle = 'rgba(18, 38, 64, 0.16)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(54, 54, w - 108, h - 108);

  const padX = 118;
  const innerW = w - padX * 2;

  // Institutional kicker
  ctx.fillStyle = '#57534E';
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${(info.institution || 'Galerie Meridian').toUpperCase()}   ·   ${(info.dates || '').toUpperCase()}`,
    padX,
    136,
  );

  // Small Crimson Red (#C82333) circular curator seal in top-right header
  const sealX = w - padX - 46;
  const sealY = 148;
  const sealR = 42;
  ctx.save();
  ctx.fillStyle = '#C82333';
  ctx.beginPath();
  ctx.arc(sealX, sealY, sealR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(245, 244, 240, 0.72)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(sealX, sealY, sealR - 7, 0, Math.PI * 2);
  ctx.stroke();

  const sealText = (info.title || 'PL')
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() || '')
    .join('') || 'PL';
  ctx.fillStyle = '#F5F4F0';
  ctx.font = '600 24px "Cormorant Garamond", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(sealText, sealX, sealY + 1);
  ctx.restore();

  // Large Prussian Blue / metallic-contrast Display Serif Title
  const titleText = info.title || 'Prussian Light';
  let titleSize = 134;
  ctx.font = `600 ${titleSize}px "Cormorant Garamond", Georgia, serif`;
  while (ctx.measureText(titleText).width > innerW - 140 && titleSize > 72) {
    titleSize -= 4;
    ctx.font = `600 ${titleSize}px "Cormorant Garamond", Georgia, serif`;
  }
  const titleGrad = ctx.createLinearGradient(padX, 190, padX + 900, 310);
  titleGrad.addColorStop(0, '#122640');
  titleGrad.addColorStop(0.55, '#1D3E66');
  titleGrad.addColorStop(1, '#122640');
  ctx.fillStyle = titleGrad;
  ctx.fillText(titleText, padX, 274);

  // Clean italic subtitle + crimson accent dash
  ctx.fillStyle = '#C82333';
  ctx.fillRect(padX, 326, 48, 3);

  ctx.fillStyle = '#2B5B84';
  ctx.font = 'italic 400 48px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(info.subtitle || 'Studies in Iron & Sun', padX + 68, 339);

  // Hairline architectural divider
  ctx.fillStyle = 'rgba(18, 38, 64, 0.24)';
  ctx.fillRect(padX, 396, innerW, 2);

  // Curatorial Statement section kicker
  ctx.fillStyle = '#122640';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('CURATORIAL STATEMENT  &  DEDICATION', padX, 464);

  // Two-column balanced Curatorial Statement
  const colGap = 96;
  const colW = (innerW - colGap) / 2;
  ctx.fillStyle = '#1E242B';
  ctx.font = '400 34px "Cormorant Garamond", Georgia, serif';
  const allLines = wrapCanvasLines(ctx, info.dedicationLetter || '', colW);
  const splitIdx = Math.ceil(allLines.length / 2);
  const leftLines = allLines.slice(0, splitIdx);
  const rightLines = allLines.slice(splitIdx);

  const startY = 532;
  const lineH = 50;
  const maxY = 980;

  leftLines.forEach((ln, idx) => {
    const ly = startY + idx * lineH;
    if (ly <= maxY) ctx.fillText(ln, padX, ly);
  });

  rightLines.forEach((ln, idx) => {
    const ly = startY + idx * lineH;
    if (ly <= maxY) ctx.fillText(ln, padX + colW + colGap, ly);
  });

  // Subtle vertical hairline between columns
  ctx.fillStyle = 'rgba(18, 38, 64, 0.12)';
  ctx.fillRect(padX + colW + colGap / 2, startY - 24, 1.5, 420);

  // Bottom attribution footer
  ctx.fillStyle = 'rgba(18, 38, 64, 0.2)';
  ctx.fillRect(padX, 1044, innerW, 2);

  ctx.fillStyle = '#141414';
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`PHOTOGRAPHY — ${info.artist || 'Clara Vance'}`, padX, 1102);

  ctx.save();
  ctx.fillStyle = '#57534E';
  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(
    `CURATED BY ${(info.curatorName || 'Galerie Meridian Curatorial Studio').toUpperCase()}`,
    w - padX,
    1102,
  );
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Architectural wall zone header printed flush on gallery plaster ("01 / TRACES OF SUNLIGHT", etc.).
 */
export function createZoneHeaderTexture(
  title: string,
  subtitle: string,
  maxAnisotropy: number,
  align: 'left' | 'center' = 'left',
): THREE.CanvasTexture {
  const w = 1400;
  const h = 280;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.save();
  if (align === 'center') {
    ctx.textAlign = 'center';
    // Crimson index bar centered above
    ctx.fillStyle = '#C82333';
    ctx.fillRect(w / 2 - 28, 36, 56, 4);

    ctx.fillStyle = '#122640';
    ctx.font = '600 66px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(title, w / 2, 128);

    ctx.fillStyle = 'rgba(18, 38, 64, 0.28)';
    ctx.fillRect(w * 0.16, 162, w * 0.68, 2);

    ctx.fillStyle = '#57534E';
    ctx.font = '500 23px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(subtitle.toUpperCase(), w / 2, 212);
  } else {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#C82333';
    ctx.fillRect(28, 52, 8, 92);

    ctx.fillStyle = '#122640';
    ctx.font = '600 66px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(title, 62, 114);

    ctx.fillStyle = '#57534E';
    ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(subtitle.toUpperCase(), 62, 162);

    ctx.fillStyle = 'rgba(18, 38, 64, 0.25)';
    ctx.fillRect(28, 200, w - 56, 2);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Flush architectural floor stencil ("03 — SUSPENDED MEMORIES") with a thin directional line
 * leading toward the ceiling-suspended floating cluster.
 */
export function createFloorStencilTexture(
  label: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 1280;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Thin directional line & chevron pointing upward (-Z toward floating cluster)
  ctx.strokeStyle = 'rgba(18, 38, 64, 0.56)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(140, 96);
  ctx.lineTo(w - 140, 96);
  ctx.stroke();

  // Upward directional guide stem + minimalist arrow
  ctx.beginPath();
  ctx.moveTo(w / 2, 96);
  ctx.lineTo(w / 2, 24);
  ctx.moveTo(w / 2 - 14, 38);
  ctx.lineTo(w / 2, 24);
  ctx.lineTo(w / 2 + 14, 38);
  ctx.stroke();

  // Subtle Crimson Red registration square at start of stencil line
  ctx.fillStyle = 'rgba(200, 35, 51, 0.88)';
  ctx.fillRect(140, 90, 12, 12);

  // Stencil typography
  ctx.fillStyle = 'rgba(18, 38, 64, 0.78)';
  ctx.font = '600 42px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, w / 2, 174);

  ctx.fillStyle = 'rgba(20, 20, 20, 0.52)';
  ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('CEILING INSTALLATION ZONE  ·  360° WALK-AROUND', w / 2, 224);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Miniature 3D museum tombstone plaque (0.22m × 0.14m) beside wall-mounted artworks,
 * showing Piece Number, Title, and Medium.
 */
export function createArtworkTombstoneTexture(
  pieceNumber: string,
  title: string,
  medium: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 512;
  const h = 326;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#F5F4F0';
  ctx.fillRect(0, 0, w, h);

  // Top Prussian Blue architectural hairline & tiny crimson registration accent
  ctx.fillStyle = '#122640';
  ctx.fillRect(28, 28, w - 56, 3);
  ctx.fillStyle = '#C82333';
  ctx.fillRect(28, 28, 34, 3);

  // Piece number
  ctx.fillStyle = '#122640';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(pieceNumber || '01 / 27', 28, 68);

  // Title (up to 3 lines)
  ctx.fillStyle = '#141414';
  ctx.font = '600 32px "Cormorant Garamond", Georgia, serif';
  const titleLines = wrapCanvasLines(ctx, title || 'Untitled Study', w - 56, 3);
  let y = 114;
  for (const ln of titleLines) {
    ctx.fillText(ln, 28, y);
    y += 38;
  }

  // Medium (up to 3 lines at lower block)
  ctx.fillStyle = '#57534E';
  ctx.font = '400 18px "Plus Jakarta Sans", sans-serif';
  const medLines = wrapCanvasLines(ctx, medium || '', w - 56, 3);
  let my = Math.max(y + 12, 224);
  for (const ln of medLines) {
    if (my > h - 22) break;
    ctx.fillText(ln, 28, my);
    my += 24;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Semi-translucent etched serif quote texture for the 2.3m organic wavy chrome mirror.
 */
export function createMirrorQuoteTexture(
  quote: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 1024;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const cleanQuote = (quote || 'Every blue shadow holds a memory of the sun.').trim();
  const displayQuote = cleanQuote.startsWith('“') ? cleanQuote : `“${cleanQuote}”`;

  // Soft etched frosted-glass sheen band behind lettering for clean readability over chrome
  const bandGrad = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, w * 0.48);
  bandGrad.addColorStop(0, 'rgba(18, 38, 64, 0.24)');
  bandGrad.addColorStop(0.7, 'rgba(18, 38, 64, 0.12)');
  bandGrad.addColorStop(1, 'rgba(18, 38, 64, 0)');
  ctx.fillStyle = bandGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = 'italic 500 44px "Cormorant Garamond", Georgia, serif';
  const lines = wrapCanvasLines(ctx, displayQuote, w - 120, 3);
  const lineH = 54;
  const startY = h / 2 - ((lines.length - 1) * lineH) / 2 + 6;

  // Delicate etched shadow + translucent frost white
  lines.forEach((ln, idx) => {
    const ly = startY + idx * lineH;
    ctx.fillStyle = 'rgba(18, 38, 64, 0.42)';
    ctx.fillText(ln, w / 2 + 1.5, ly + 2);
    ctx.fillStyle = 'rgba(248, 250, 255, 0.88)';
    ctx.fillText(ln, w / 2, ly);
  });

  // Subtle crimson + white etched rule beneath quote
  const ruleY = startY + lines.length * lineH - 18;
  ctx.fillStyle = 'rgba(248, 250, 255, 0.55)';
  ctx.fillRect(w / 2 - 70, ruleY, 140, 2);
  ctx.fillStyle = 'rgba(200, 35, 51, 0.85)';
  ctx.fillRect(w / 2 - 14, ruleY, 28, 2);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Exhibition Credits / Colophon wall installation for the North Back Alcove side wall.
 */
export function createColophonTexture(
  info: PlaqueInfo,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 1600;
  const h = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#F5F4F0';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(18, 38, 64, 0.16)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(48, 48, w - 96, h - 96);

  const padX = 112;
  const innerW = w - padX * 2;

  // Header + Crimson index bar
  ctx.fillStyle = '#C82333';
  ctx.fillRect(padX, 118, 44, 4);

  ctx.fillStyle = '#122640';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('EXHIBITION COLOPHON  &  CREDITS', padX + 64, 128);

  // Exhibition heading
  ctx.fillStyle = '#122640';
  ctx.font = '600 66px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(info.title || 'Prussian Light', padX, 224);

  ctx.fillStyle = '#2B5B84';
  ctx.font = 'italic 400 34px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(info.subtitle || 'Studies in Iron & Sun', padX, 274);

  ctx.fillStyle = 'rgba(18, 38, 64, 0.22)';
  ctx.fillRect(padX, 326, innerW, 2);

  const rows = [
    {
      label: 'PHOTOGRAPHY & HANDMADE CYANOTYPES BY',
      value: info.artist || 'Clara Vance',
    },
    {
      label: 'VIRTUAL SPACE CURATED & BUILT BY',
      value: info.curatorName || 'Galerie Meridian Curatorial Studio',
    },
    {
      label: 'EXHIBITION DATE',
      value: info.dates || 'November 2026 – March 2027',
    },
    {
      label: 'GALLERY PAVILION',
      value: info.institution || 'Galerie Meridian · Pavilion II',
    },
  ];

  let ry = 404;
  rows.forEach((row) => {
    ctx.fillStyle = '#57534E';
    ctx.font = '600 19px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(row.label, padX, ry);

    ctx.fillStyle = '#141414';
    ctx.font = '500 40px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(row.value, padX, ry + 48);

    ctx.fillStyle = 'rgba(18, 38, 64, 0.1)';
    ctx.fillRect(padX, ry + 78, innerW, 1.5);
    ry += 124;
  });

  // Bottom archival note
  ctx.fillStyle = '#57534E';
  ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    'TWENTY-SEVEN ARCHIVAL CYANOTYPE WORKS  ·  FUTURISTIC MINIMALISM PAVILION',
    padX,
    906,
  );

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Renders an uploaded user photo into a Three.js CanvasTexture, optionally applying
 * an authentic Prussian Blue (#0F294A / #1D3557 -> #F4F1EA) cyanotype duotone filter
 * with subtle cotton-paper grain and hand-coated border.
 */
export function buildUploadedPhotoTexture(
  img: HTMLImageElement,
  applyCyanotypeFilter: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const maxDim = 1280;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(64, Math.round((img.naturalWidth || 512) * scale));
  const h = Math.max(64, Math.round((img.naturalHeight || 512) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.drawImage(img, 0, 0, w, h);

  if (applyCyanotypeFilter) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // Deep Prussian shadows (#0F294A) -> Midtone (#1D3557) -> Warm Cotton Paper highlights (#F4F1EA)
    for (let i = 0; i < data.length; i += 4) {
      const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
      // Gentle S-curve contrast typical of ferric-salt cyanotype
      const t = Math.min(1, Math.max(0, (lum - 0.06) / 0.88));
      const curved = t * t * (3 - 2 * t);

      let r: number;
      let g: number;
      let b: number;
      if (curved < 0.5) {
        const k = curved * 2;
        r = 15 + (29 - 15) * k;
        g = 41 + (53 - 41) * k;
        b = 74 + (87 - 74) * k;
      } else {
        const k = (curved - 0.5) * 2;
        r = 29 + (244 - 29) * k;
        g = 53 + (241 - 53) * k;
        b = 87 + (234 - 87) * k;
      }

      data[i] = Math.round(r);
      data[i + 1] = Math.round(g);
      data[i + 2] = Math.round(b);
    }

    ctx.putImageData(imgData, 0, 0);

    // Subtle cotton-paper vignette framing
    const border = Math.round(Math.min(w, h) * 0.024);
    ctx.strokeStyle = 'rgba(244, 241, 234, 0.85)';
    ctx.lineWidth = border;
    ctx.strokeRect(border / 2, border / 2, w - border, h - border);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates seamless periodic 1024x1024 liquid-metal / rippled stainless-steel
 * tangent-space normal map and linear brushed-steel roughness map.
 * Both are data textures and stay in linear color space (NoColorSpace).
 */
export function createRippledChromeTextures(maxAnisotropy: number): {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const normalData = new Uint8Array(size * size * 4);
  const tau = Math.PI * 2;

  // Periodic multi-directional liquid-wave heightfield derivatives for seamless tiling
  const strength = 0.042;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      // Overlapping smooth liquid ripples (horizontal swells + subtle cross-wavelets)
      const p1 = tau * (2 * u + 5 * v);
      const p2 = tau * (-3 * u + 4 * v);
      const p3 = tau * (5 * u + 9 * v);
      const p4 = tau * (1 * u + 14 * v);
      const p5 = tau * (-7 * u + 2 * v);

      const dhdu =
        strength *
        (2 * 0.42 * Math.cos(p1) -
          3 * 0.34 * Math.cos(p2) +
          5 * 0.16 * Math.cos(p3) +
          1 * 0.14 * Math.cos(p4) -
          7 * 0.08 * Math.cos(p5)) *
        tau;

      const dhdv =
        strength *
        (5 * 0.42 * Math.cos(p1) +
          4 * 0.34 * Math.cos(p2) +
          9 * 0.16 * Math.cos(p3) +
          14 * 0.14 * Math.cos(p4) +
          2 * 0.08 * Math.cos(p5)) *
        tau;

      let nx = -dhdu;
      let ny = -dhdv;
      let nz = 1.0;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * size + x) * 4;
      normalData[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = maxAnisotropy;
  normalMap.generateMipmaps = true;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.needsUpdate = true;

  // Fine vertical brushed-metal linear roughness map (values ~0.18..0.28)
  const rSize = 512;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = rSize;
  roughCanvas.height = rSize;
  const rCtx = roughCanvas.getContext('2d')!;
  const rand = mulberry32(4409);

  rCtx.fillStyle = 'rgb(56, 56, 56)';
  rCtx.fillRect(0, 0, rSize, rSize);

  for (let i = 0; i < 2400; i++) {
    const sx = rand() * rSize;
    const sy = rand() * rSize;
    const len = 32 + rand() * 140;
    const val = Math.round(44 + rand() * 34);
    rCtx.fillStyle = `rgba(${val}, ${val}, ${val}, 0.25)`;
    rCtx.fillRect(sx, sy, 1.2, len);
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

/**
 * Generates fine woven cobalt-velvet micro-nap bump and roughness maps (linear data textures)
 * for sculptural museum lounge seating.
 */
export function createVelvetTexture(maxAnisotropy: number): {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const rand = mulberry32(7215);

  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = 'rgb(214, 214, 214)';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 9500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const bVal = Math.round(108 + rand() * 44);
    bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
    bCtx.fillRect(x, y, 1.4, 1.4);

    const rVal = Math.round(198 + rand() * 36);
    rCtx.fillStyle = `rgb(${rVal}, ${rVal}, ${rVal})`;
    rCtx.fillRect(x, y, 2, 2);
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 4);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(4, 4);
  roughnessMap.anisotropy = maxAnisotropy;

  return { bumpMap, roughnessMap };
}

/**
 * Generates a 1024x1024 semi-transparent ink-wash Cyanotype glass veil texture
 * (#0B1E38 -> #2B5B84 -> frosted translucent clear glass) for the monumental spiral sculpture.
 */
export function createCyanotypeVeilTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const rand = mulberry32(9081);

  // Base vertical + lateral ink-wash gradient transitioning from deep cyanotype indigo to frosted glass
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0.0, 'rgba(11, 30, 56, 0.88)');
  grad.addColorStop(0.24, 'rgba(18, 38, 64, 0.78)');
  grad.addColorStop(0.52, 'rgba(43, 91, 132, 0.56)');
  grad.addColorStop(0.78, 'rgba(128, 174, 208, 0.30)');
  grad.addColorStop(1.0, 'rgba(232, 240, 248, 0.16)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Soft lateral fade so outer spiral edge dissolves cleanly into frosted glass
  const edgeFade = ctx.createLinearGradient(0, 0, size, 0);
  edgeFade.addColorStop(0.0, 'rgba(11, 30, 56, 0.52)');
  edgeFade.addColorStop(0.35, 'rgba(43, 91, 132, 0.25)');
  edgeFade.addColorStop(0.72, 'rgba(220, 234, 246, 0.08)');
  edgeFade.addColorStop(1.0, 'rgba(240, 246, 252, 0.22)');
  ctx.fillStyle = edgeFade;
  ctx.fillRect(0, 0, size, size);

  // Organic layered Prussian-blue & cerulean watercolor blooms along the veil
  for (let i = 0; i < 42; i++) {
    const cx = rand() * size * 0.85;
    const cy = rand() * size;
    const r = 70 + rand() * 190;
    const g = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
    const tonePick = rand();
    if (tonePick < 0.38) {
      g.addColorStop(0, 'rgba(11, 30, 56, 0.28)');
      g.addColorStop(0.6, 'rgba(18, 38, 64, 0.12)');
      g.addColorStop(1, 'rgba(18, 38, 64, 0)');
    } else if (tonePick < 0.76) {
      g.addColorStop(0, 'rgba(43, 91, 132, 0.24)');
      g.addColorStop(0.6, 'rgba(58, 124, 165, 0.10)');
      g.addColorStop(1, 'rgba(58, 124, 165, 0)');
    } else {
      g.addColorStop(0, 'rgba(236, 244, 252, 0.22)');
      g.addColorStop(0.7, 'rgba(236, 244, 252, 0.08)');
      g.addColorStop(1, 'rgba(236, 244, 252, 0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  // Subtle horizontal silk/etched glass striation lines
  for (let i = 0; i < 180; i++) {
    const y = rand() * size;
    const alpha = 0.025 + rand() * 0.04;
    ctx.fillStyle = rand() > 0.45 ? `rgba(245, 249, 255, ${alpha})` : `rgba(11, 30, 56, ${alpha})`;
    ctx.fillRect(0, y, size, 1 + rand() * 2);
  }

  // Crisp frosted silver-white edge bevel highlights along u=0 and u=1
  const leftEdge = ctx.createLinearGradient(0, 0, 26, 0);
  leftEdge.addColorStop(0, 'rgba(240, 246, 252, 0.52)');
  leftEdge.addColorStop(1, 'rgba(240, 246, 252, 0)');
  ctx.fillStyle = leftEdge;
  ctx.fillRect(0, 0, 26, size);

  const rightEdge = ctx.createLinearGradient(size - 28, 0, size, 0);
  rightEdge.addColorStop(0, 'rgba(240, 246, 252, 0)');
  rightEdge.addColorStop(1, 'rgba(248, 251, 255, 0.65)');
  ctx.fillStyle = rightEdge;
  ctx.fillRect(size - 28, 0, 28, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an oversized architectural Pantone Color & Exposure swatch card texture
 * with authentic Cyanotype tonal chips and crisp technical exposure typography.
 */
export function createPantoneSwatchTexture(
  code: string,
  subtitle: string,
  hex: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 384;
  const h = 480;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Matte cotton museum card stock (#F5F4F0)
  ctx.fillStyle = '#F5F4F0';
  ctx.fillRect(0, 0, w, h);

  // Subtle card perimeter hairline
  ctx.strokeStyle = 'rgba(20, 20, 20, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);

  // Upper color specimen chip
  const pad = 18;
  const chipW = w - pad * 2;
  const chipH = 312;
  ctx.fillStyle = hex;
  ctx.fillRect(pad, pad, chipW, chipH);

  // Subtle brushed-emulsion tonal sheen inside chip
  const sheen = ctx.createLinearGradient(pad, pad, pad + chipW, pad + chipH);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0.0)');
  sheen.addColorStop(1, 'rgba(0, 0, 0, 0.08)');
  ctx.fillStyle = sheen;
  ctx.fillRect(pad, pad, chipW, chipH);

  // Crisp index corner dot on Crimson calibration cards or Prussian highlight rule
  const isCrimson = hex.toUpperCase() === '#C82333';
  ctx.fillStyle = isCrimson ? '#C82333' : '#122640';
  ctx.fillRect(pad, pad + chipH + 14, isCrimson ? 46 : 26, 3);

  // Pantone technical header
  ctx.fillStyle = '#141414';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(code.toUpperCase(), pad, pad + chipH + 48);

  // Exposure / spectral formula subtitle
  ctx.fillStyle = isCrimson ? '#C82333' : '#4A5568';
  ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtitle.toUpperCase(), pad, pad + chipH + 76);

  // Hex & archival calibration line
  ctx.fillStyle = '#78716C';
  ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${hex.toUpperCase()}  ·  FERRIC SPECIMEN`, pad, pad + chipH + 104);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an organic weathered driftwood bark CanvasTexture for the hanging branch installation.
 */
export function createNaturalWoodBarkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(3317);

  ctx.fillStyle = '#7C6552';
  ctx.fillRect(0, 0, w, h);

  // Longitudinal wood grain & weathered bark striations
  for (let i = 0; i < 420; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 35 + rand() * 140;
    const thick = 1 + rand() * 3.5;
    const dark = rand() > 0.42;
    ctx.fillStyle = dark
      ? `rgba(66, 51, 39, ${0.12 + rand() * 0.28})`
      : `rgba(176, 152, 130, ${0.08 + rand() * 0.18})`;
    ctx.fillRect(x, y, len, thick);
  }

  // Subtle knots & lichen flecks
  for (let k = 0; k < 18; k++) {
    const kx = rand() * w;
    const ky = rand() * h;
    const kr = 4 + rand() * 10;
    ctx.fillStyle = 'rgba(54, 41, 31, 0.32)';
    ctx.beginPath();
    ctx.ellipse(kx, ky, kr * 2.1, kr * 0.85, (rand() - 0.5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an alpha-cutout hanging dried botanical sprig texture
 * (eucalyptus leaves, dried coastal blossom, or cascading olive-leaf vine)
 * inspired by organic wall hangings.
 */
export function createBotanicalSprigTexture(
  variant: 'eucalyptus' | 'dried-flower' | 'cascading-vine',
  seed: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  const rand = mulberry32(seed);

  // Main hanging dried stem
  ctx.strokeStyle = '#5A4A3A';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.5, 10);
  const midX = w * 0.5 + (rand() - 0.5) * 26;
  ctx.quadraticCurveTo(midX, h * 0.45, w * 0.5 + (rand() - 0.5) * 18, h - 42);
  ctx.stroke();

  if (variant === 'eucalyptus') {
    // Long lance-shaped sage-olive hanging eucalyptus leaves
    const leafCount = 7;
    for (let i = 0; i < leafCount; i++) {
      const t = 0.22 + (i / leafCount) * 0.68;
      const sy = 16 + t * (h - 70);
      const sx = w * 0.5 + (rand() - 0.5) * 10;
      const side = i % 2 === 0 ? -1 : 1;
      const ang = side * (0.28 + rand() * 0.35);
      const leafLen = 68 + rand() * 44;
      const leafW = 14 + rand() * 8;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(ang);
      ctx.fillStyle = rand() > 0.35 ? '#5D6E58' : '#73826B';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(side * leafW, leafLen * 0.42, 0, leafLen);
      ctx.quadraticCurveTo(-side * leafW * 0.65, leafLen * 0.42, 0, 0);
      ctx.fill();

      ctx.strokeStyle = 'rgba(218, 224, 206, 0.28)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.lineTo(0, leafLen * 0.88);
      ctx.stroke();
      ctx.restore();
    }
  } else if (variant === 'dried-flower') {
    // Dried amber/crimson protea/strawflower cluster hanging head-down
    const clusterY = h * 0.66;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 1.4 - Math.PI * 0.7;
      const len = 48 + rand() * 46;
      ctx.save();
      ctx.translate(w * 0.5, clusterY - 40);
      ctx.rotate(a * 0.48);
      ctx.fillStyle = i % 3 === 0 ? '#A85A3A' : i % 2 === 0 ? '#C48A47' : '#7E3D2E';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(9, len * 0.55, 0, len);
      ctx.quadraticCurveTo(-9, len * 0.55, 0, 0);
      ctx.fill();
      ctx.restore();
    }
  } else {
    // Cascading small-coin silver-dollar eucalyptus vine
    const pairs = 15;
    for (let i = 0; i < pairs; i++) {
      const y = 34 + (i / pairs) * (h - 68);
      const size = 11 + Math.sin((i / pairs) * Math.PI) * 9;
      [-1, 1].forEach((side) => {
        ctx.save();
        ctx.translate(w * 0.5 + side * (size * 0.72), y + (side > 0 ? 4 : -4));
        ctx.rotate(side * 0.35);
        ctx.fillStyle = rand() > 0.4 ? '#566454' : '#6D7A68';
        ctx.beginPath();
        ctx.ellipse(0, 0, size, size * 0.78, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates raw sensitized archival paper or dark bark-linen backing sheet textures
 * for multi-layered tension-wire gallery hangings.
 */
export function createRawSensitizedSheetTexture(
  kind: 'sensitized-cream' | 'linen-bark',
  seed: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 384;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed);

  ctx.fillStyle = kind === 'sensitized-cream' ? '#E4DFC6' : '#4E4435';
  ctx.fillRect(0, 0, w, h);

  // Subtle wash / emulsion pooling & organic fiber speckles
  for (let i = 0; i < 28; i++) {
    const cx = rand() * w;
    const cy = rand() * h;
    const r = 40 + rand() * 110;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    if (kind === 'sensitized-cream') {
      g.addColorStop(0, 'rgba(182, 196, 174, 0.18)');
      g.addColorStop(1, 'rgba(182, 196, 174, 0)');
    } else {
      g.addColorStop(0, 'rgba(38, 31, 22, 0.25)');
      g.addColorStop(1, 'rgba(38, 31, 22, 0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  for (let i = 0; i < 600; i++) {
    const x = rand() * w;
    const y = rand() * h;
    ctx.fillStyle =
      kind === 'sensitized-cream'
        ? `rgba(120, 125, 108, ${0.04 + rand() * 0.06})`
        : `rgba(210, 196, 170, ${0.04 + rand() * 0.08})`;
    ctx.fillRect(x, y, 2 + rand() * 6, 1 + rand() * 3);
  }

  // Slight deckle stain frame
  ctx.strokeStyle =
    kind === 'sensitized-cream' ? 'rgba(155, 148, 122, 0.45)' : 'rgba(28, 22, 16, 0.55)';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, w - 6, h - 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Renders one frame of the built-in generative "Prussian Light" Cyanotype motion video
 * onto an offscreen canvas for the gallery LED Video Wall when no custom MP4/WebM is active.
 */
export function drawLiveCyanotypeLedFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  title: string,
  subtitle: string,
): void {
  // Deep Prussian obsidian base gradient
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#071120');
  bg.addColorStop(0.5, '#0F2747');
  bg.addColorStop(1, '#09172B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Animated drifting cerulean & indigo cyanotype ink blooms
  const bloomSize = Math.max(w, h) * 0.36;
  for (let i = 0; i < 5; i++) {
    const phase = i * 1.37;
    const cx = w * (0.18 + 0.64 * (0.5 + 0.5 * Math.sin(t * 0.24 + phase)));
    const cy = h * (0.18 + 0.62 * (0.5 + 0.5 * Math.cos(t * 0.18 + phase * 1.4)));
    const r = bloomSize * (0.78 + 0.24 * Math.sin(t * 0.3 + phase));
    const g = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
    if (i % 2 === 0) {
      g.addColorStop(0, 'rgba(68, 138, 192, 0.44)');
      g.addColorStop(0.55, 'rgba(29, 68, 114, 0.22)');
      g.addColorStop(1, 'rgba(11, 28, 52, 0)');
    } else {
      g.addColorStop(0, 'rgba(220, 236, 250, 0.24)');
      g.addColorStop(0.45, 'rgba(58, 124, 165, 0.14)');
      g.addColorStop(1, 'rgba(11, 28, 52, 0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  // Sweeping solar exposure waves across the vertical Reel frame
  ctx.save();
  ctx.strokeStyle = 'rgba(228, 240, 252, 0.34)';
  ctx.lineWidth = 2;
  for (let k = 0; k < 5; k++) {
    ctx.beginPath();
    const yBase = h * (0.34 + k * 0.085);
    for (let x = 0; x <= w; x += 16) {
      const y =
        yBase +
        Math.sin(x * 0.013 + t * (0.68 + k * 0.12) + k) * (20 + k * 5) +
        Math.cos(x * 0.024 - t * 0.42) * 8;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Concentric solar eclipse aperture rings centered in upper-middle third
  const ringCx = w * 0.5;
  const ringCy = h * 0.39;
  ctx.save();
  for (let rIdx = 0; rIdx < 3; rIdx++) {
    const rad = 58 + rIdx * 34 + Math.sin(t * 0.8 + rIdx) * 7;
    ctx.strokeStyle =
      rIdx === 1 ? 'rgba(200, 35, 51, 0.58)' : 'rgba(235, 244, 252, 0.3)';
    ctx.lineWidth = rIdx === 1 ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(ringCx, ringCy, rad, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Architectural Museum Reel Overlay Typography (540x960 portrait safe zone)
  const padX = 36;
  const maxTextW = w - padX * 2;
  ctx.save();
  ctx.fillStyle = '#C82333';
  ctx.fillRect(padX, 46, 36, 4);

  ctx.fillStyle = 'rgba(235, 244, 255, 0.8)';
  ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('05 / 9:16 REEL LED  ·  LIVE FERRIC LOOP', padX + 48, 52, maxTextW - 48);

  ctx.fillStyle = '#F5F4F0';
  ctx.font = '600 42px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(title || 'Traces of Sun & Tide', padX, h - 98, maxTextW);

  ctx.fillStyle = 'rgba(204, 224, 245, 0.84)';
  ctx.font = '400 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    subtitle || '9:16 Reel Loop  ·  Upload MP4 / WebM in Manager',
    padX,
    h - 58,
    maxTextW,
  );
  ctx.restore();
}




