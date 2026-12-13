(function () {
  "use strict";

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const hex = (rgb) => "#" + rgb.slice(0, 3).map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0")).join("").toUpperCase();
  const luminance = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const saturation = (r, g, b) => {
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    return hi === 0 ? 0 : (hi - lo) / hi;
  };
  const rgbToLab = (r, g, b) => {
    const linear = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const R = linear(r), G = linear(g), B = linear(b);
    const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
    const y = (R * 0.2126 + G * 0.7152 + B * 0.0722);
    const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
    const f = (v) => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
  };
  const formatColor = (rgb, format) => {
    const [r, g, b] = rgb.map((v) => Math.round(clamp(v, 0, 255)));
    if (format === "RGB") return `rgb(${r}, ${g}, ${b})`;
    if (format === "HSL") {
      const rr = r / 255, gg = g / 255, bb = b / 255;
      const max = Math.max(rr, gg, bb), min = Math.min(rr, gg, bb), d = max - min;
      let h = 0, s = 0; const l = (max + min) / 2;
      if (d) {
        s = d / (1 - Math.abs(2 * l - 1));
        if (max === rr) h = ((gg - bb) / d) % 6;
        else if (max === gg) h = (bb - rr) / d + 2;
        else h = (rr - gg) / d + 4;
        h = (h * 60 + 360) % 360;
      }
      return `hsl(${Math.round(h)}° ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
    }
    if (format === "LAB") {
      const [L, a, bb] = rgbToLab(r, g, b);
      return `L ${L.toFixed(0)} · a ${a.toFixed(0)} · b ${bb.toFixed(0)}`;
    }
    return hex([r, g, b]);
  };

  function sampleColor(imageData, x, y, size) {
    const { width, height, data } = imageData;
    const radius = Math.floor(size / 2);
    let r = 0, g = 0, b = 0, n = 0;
    for (let yy = Math.max(0, y - radius); yy <= Math.min(height - 1, y + radius); yy++) {
      for (let xx = Math.max(0, x - radius); xx <= Math.min(width - 1, x + radius); xx++) {
        const i = (yy * width + xx) * 4;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
      }
    }
    return [r / n, g / n, b / n];
  }

  function extractedColors(imageData, count, kind) {
    const { width, height, data } = imageData;
    const bins = new Map();
    const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 45000)));
    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        const i = (y * width + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
        let bin = bins.get(key);
        if (!bin) { bin = { r: 0, g: 0, b: 0, n: 0, x: 0, y: 0 }; bins.set(key, bin); }
        bin.r += r; bin.g += g; bin.b += b; bin.n++; bin.x += x; bin.y += y;
      }
    }
    let colors = Array.from(bins.values(), (v) => {
      const rgb = [v.r / v.n, v.g / v.n, v.b / v.n];
      return { rgb, hex: hex(rgb), count: v.n, x: v.x / v.n, y: v.y / v.n, l: luminance(...rgb), s: saturation(...rgb), pct: 0 };
    });
    const total = colors.reduce((sum, c) => sum + c.count, 0) || 1;
    colors.forEach((c) => { c.pct = c.count / total * 100; });
    if (kind === "range") {
      colors.sort((a, b) => a.l - b.l);
      const picked = [];
      for (let i = 0; i < Math.min(count, colors.length); i++) {
        const index = Math.round(i * (colors.length - 1) / Math.max(1, Math.min(count, colors.length) - 1));
        const candidate = colors[index];
        if (!picked.some((p) => Math.abs(p.l - candidate.l) < 0.04)) picked.push(candidate);
      }
      colors = picked;
    } else if (kind === "accents") {
      colors.sort((a, b) => (b.s * Math.sqrt(b.count)) - (a.s * Math.sqrt(a.count)));
      const picked = [];
      for (const candidate of colors) {
        if (!picked.some((p) => Math.hypot(p.rgb[0] - candidate.rgb[0], p.rgb[1] - candidate.rgb[1], p.rgb[2] - candidate.rgb[2]) < 52)) picked.push(candidate);
        if (picked.length >= count) break;
      }
      colors = picked;
    } else {
      colors.sort((a, b) => b.count - a.count);
      const picked = [];
      for (const candidate of colors) {
        if (!picked.some((p) => Math.hypot(p.rgb[0] - candidate.rgb[0], p.rgb[1] - candidate.rgb[1], p.rgb[2] - candidate.rgb[2]) < 38)) picked.push(candidate);
        if (picked.length >= count) break;
      }
      colors = picked;
    }
    return colors.slice(0, count);
  }

  function buildClusters(imageData, requested) {
    const { width, height, data } = imageData;
    const target = clamp(Math.round(requested), 3, 18);
    const step = Math.max(3, Math.floor(Math.sqrt((width * height) / 18000)));
    const samples = [];
    for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      samples.push([data[i], data[i + 1], data[i + 2]]);
    }
    if (!samples.length) return [];
    const sorted = samples.slice().sort((a, b) => luminance(...a) - luminance(...b));
    const centers = [];
    for (let i = 0; i < target; i++) centers.push(sorted[Math.floor((i + 0.5) * sorted.length / target)].slice());
    for (let iteration = 0; iteration < 6; iteration++) {
      const sums = centers.map(() => [0, 0, 0, 0]);
      for (const color of samples) {
        let best = 0, bestDistance = Infinity;
        for (let k = 0; k < centers.length; k++) {
          const dx = color[0] - centers[k][0], dy = color[1] - centers[k][1], dz = color[2] - centers[k][2];
          const distance = dx * dx * 0.9 + dy * dy * 1.05 + dz * dz;
          if (distance < bestDistance) { bestDistance = distance; best = k; }
        }
        sums[best][0] += color[0]; sums[best][1] += color[1]; sums[best][2] += color[2]; sums[best][3]++;
      }
      for (let k = 0; k < centers.length; k++) if (sums[k][3]) centers[k] = sums[k].slice(0, 3).map((v) => v / sums[k][3]);
    }
    return centers;
  }

  function smoothData(imageData, amount) {
    if (amount < 1) return imageData;
    const { data, width, height } = imageData;
    const source = new Uint8ClampedArray(data);
    const radius = amount >= 2 ? 2 : 1;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = Math.max(0, y - radius); yy <= Math.min(height - 1, y + radius); yy += radius === 2 ? 2 : 1) {
        for (let xx = Math.max(0, x - radius); xx <= Math.min(width - 1, x + radius); xx += radius === 2 ? 2 : 1) {
          const j = (yy * width + xx) * 4; r += source[j]; g += source[j + 1]; b += source[j + 2]; n++;
        }
      }
      data[i] = r / n; data[i + 1] = g / n; data[i + 2] = b / n;
    }
    return imageData;
  }

  function processImage(source, mode, controls) {
    const imageData = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height);
    const data = imageData.data;
    if (mode === "normal") return imageData;
    if (controls.smoothing && controls.smoothing !== "none") smoothData(imageData, controls.smoothing === "strong" ? 2 : 1);
    if (mode === "values") {
      const levels = clamp(Math.round(Number(controls.levels) || 5), 2, 12);
      const bright = Number(controls.brightness) || 0;
      for (let i = 0; i < data.length; i += 4) {
        let v = clamp(luminance(data[i], data[i + 1], data[i + 2]) * 255 + bright, 0, 255);
        v = Math.round(v / 255 * (levels - 1)) / (levels - 1) * 255;
        if (controls.colorize === "false") {
          const band = Math.round(v / 255 * (levels - 1));
          const palette = [[29, 41, 61], [49, 82, 116], [73, 133, 151], [121, 169, 143], [205, 185, 113], [240, 222, 157]];
          [data[i], data[i + 1], data[i + 2]] = palette[Math.min(palette.length - 1, Math.round(band * (palette.length - 1) / (levels - 1)))];
        } else if (controls.colorize === "hue") {
          const original = [data[i], data[i + 1], data[i + 2]];
          const gray = original.reduce((a, b) => a + b, 0) / 3;
          const scale = gray ? v / gray : 1;
          data[i] = clamp(original[0] * scale, 0, 255); data[i + 1] = clamp(original[1] * scale, 0, 255); data[i + 2] = clamp(original[2] * scale, 0, 255);
        } else data[i] = data[i + 1] = data[i + 2] = v;
      }
      return imageData;
    }
    if (mode === "notan") {
      const threshold = Number(controls.threshold) || 128;
      const invert = !!controls.invert;
      for (let i = 0; i < data.length; i += 4) {
        let v = luminance(data[i], data[i + 1], data[i + 2]) * 255 >= threshold ? 255 : 20;
        if (invert) v = 275 - v;
        data[i] = data[i + 1] = data[i + 2] = v;
      }
      return imageData;
    }
    if (mode === "temperature") {
      const balance = Number(controls.balance) || 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const warmth = clamp(0.5 + (r - b) / 320 + (g - b) / 760 + balance / 180, 0, 1);
        const cool = [55, 112, 173], warm = [222, 131, 72];
        const blend = warmth;
        const opacity = 0.42 + Math.abs(warmth - 0.5) * 0.28;
        data[i] = r * (1 - opacity) + (cool[0] * (1 - blend) + warm[0] * blend) * opacity;
        data[i + 1] = g * (1 - opacity) + (cool[1] * (1 - blend) + warm[1] * blend) * opacity;
        data[i + 2] = b * (1 - opacity) + (cool[2] * (1 - blend) + warm[2] * blend) * opacity;
      }
      return imageData;
    }
    if (mode === "simplify") {
      const detail = clamp(Math.round(Number(controls.detail) || 7), 3, 18);
      if (controls.method === "poster") {
        const steps = Math.max(3, Math.round(detail * 0.72));
        for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] / 255 * (steps - 1)) / (steps - 1) * 255;
      } else {
        const palette = buildClusters(imageData, detail);
        for (let i = 0; i < data.length; i += 4) {
          let best = palette[0] || [0, 0, 0], bestD = Infinity;
          for (const color of palette) {
            const dr = data[i] - color[0], dg = data[i + 1] - color[1], db = data[i + 2] - color[2];
            const d = dr * dr * .9 + dg * dg * 1.05 + db * db;
            if (d < bestD) { bestD = d; best = color; }
          }
          data[i] = best[0]; data[i + 1] = best[1]; data[i + 2] = best[2];
        }
      }
      if (controls.edges) {
        const original = source.data, w = source.width, h = source.height;
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
          const i = (y * w + x) * 4;
          const here = luminance(original[i], original[i + 1], original[i + 2]);
          const right = luminance(original[i + 4], original[i + 5], original[i + 6]);
          const down = luminance(original[i + w * 4], original[i + w * 4 + 1], original[i + w * 4 + 2]);
          if (Math.abs(here - right) + Math.abs(here - down) > 0.16) { data[i] *= .62; data[i + 1] *= .62; data[i + 2] *= .62; }
        }
      }
      return imageData;
    }
    return imageData;
  }

  window.ColorAnalysis = { clamp, hex, luminance, saturation, rgbToLab, formatColor, sampleColor, extractedColors, processImage, buildClusters };
})();
