const COLORS = ['#ff6b4a', '#ffd9a0', '#fff4d9', '#7fc7a0'];

/** Short particle pop. Runs on its own canvas and never holds up the next rep. */
export function burst(canvas: HTMLCanvasElement, x: number, y: number, size: number): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const scale = Math.min(devicePixelRatio || 1, 2);
  const { width, height } = canvas.getBoundingClientRect();
  canvas.width = width * scale;
  canvas.height = height * scale;
  const bits = Array.from({ length: Math.round(16 + 22 * size) }, (_, i) => {
    const angle = Math.random() * Math.PI * 2;
    const speed = (0.25 + Math.random() * 0.75) * width * (0.9 + size * 0.7);
    return {
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - width * 0.35,
      r: (0.008 + Math.random() * 0.014) * width,
      spin: Math.random() * 6,
      color: COLORS[i % COLORS.length],
    };
  });
  const began = performance.now();
  const life = 520;
  const id = String(began);
  canvas.dataset.run = id;
  const frame = (now: number) => {
    // A newer burst owns the canvas now.
    if (canvas.dataset.run !== id) return;
    const t = Math.max(now - began, 0) / 1000;
    const left = 1 - (t * 1000) / life;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, width, height);
    if (left <= 0) return;
    g.globalAlpha = Math.min(left * 2, 1);
    for (const b of bits) {
      const drag = (1 - Math.exp(-5 * t)) / 5;
      g.save();
      g.translate(x + b.vx * drag, y + b.vy * drag + width * 1.1 * t * t);
      g.rotate(b.spin + t * 8);
      g.fillStyle = b.color;
      g.fillRect(-b.r, -b.r, b.r * 2, b.r * 2);
      g.restore();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
