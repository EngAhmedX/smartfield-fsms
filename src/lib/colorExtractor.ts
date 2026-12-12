/**
 * Extracts dominant non-neutral brand colors (Primary, Secondary, Accent)
 * from an uploaded company logo image using an offscreen canvas.
 */
export async function extractPaletteFromImage(file: File): Promise<{
  primary: string;
  secondary: string;
  accent: string;
} | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const size = 64;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          return resolve(null);
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        const buckets = new Map<string, { r: number; g: number; b: number; count: number; sat: number }>();

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 128) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (max + min) / 2;
          const sat = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255) || 1);

          // Skip near-pure white/black backgrounds
          if (lum > 242 || lum < 12) continue;

          // Quantize into 24-step buckets
          const qr = Math.round(r / 24) * 24;
          const qg = Math.round(g / 24) * 24;
          const qb = Math.round(b / 24) * 24;
          const key = `${qr},${qg},${qb}`;
          const prev = buckets.get(key);
          if (prev) {
            prev.count += 1;
            prev.r += r;
            prev.g += g;
            prev.b += b;
          } else {
            buckets.set(key, { r, g, b, count: 1, sat });
          }
        }

        const sorted = [...buckets.values()]
          .map((item) => {
            const avgR = Math.round(item.r / item.count);
            const avgG = Math.round(item.g / item.count);
            const avgB = Math.round(item.b / item.count);
            return {
              r: avgR,
              g: avgG,
              b: avgB,
              score: item.count * (0.6 + item.sat * 1.4),
            };
          })
          .sort((a, b) => b.score - a.score);

        const toHex = (r: number, g: number, b: number) =>
          `#${[r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;

        const dist = (c1: any, c2: any) =>
          Math.hypot(c1.r - c2.r, c1.g - c2.g, c1.b - c2.b);

        if (sorted.length === 0) {
          URL.revokeObjectURL(url);
          return resolve(null);
        }

        const primary = sorted[0];
        const accent = sorted.find((c) => dist(c, primary) > 65) || sorted[1] || primary;
        const darkCandidate = sorted.find((c) => (c.r + c.g + c.b) / 3 < 110 && dist(c, primary) > 35);
        const secondary = darkCandidate || {
          r: Math.max(12, Math.round(primary.r * 0.25)),
          g: Math.max(18, Math.round(primary.g * 0.25)),
          b: Math.max(34, Math.round(primary.b * 0.35)),
        };

        URL.revokeObjectURL(url);
        resolve({
          primary: toHex(primary.r, primary.g, primary.b),
          secondary: toHex(secondary.r, secondary.g, secondary.b),
          accent: toHex(accent.r, accent.g, accent.b),
        });
      } catch {
        URL.revokeObjectURL(url);
        resolve(null);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}
