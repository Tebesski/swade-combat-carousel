const DURATION = 620;

export function ripple(button, event) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const rect = button.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  button.querySelector(".scc-ripple")?.remove();
  const canvas = document.createElement("canvas");
  canvas.className = "scc-ripple";
  canvas.width = Math.ceil(rect.width * 1.5);
  canvas.height = Math.ceil(rect.height * 1.5);
  const context = canvas.getContext("2d");
  if (!context) return;
  const {width, height} = canvas;
  const x0 = width * (event.detail ? (event.clientX - rect.left) / rect.width : .5);
  const y0 = height * (event.detail ? (event.clientY - rect.top) / rect.height : .5);
  const frame = context.createImageData(width, height);
  const reach = Math.hypot(width, height);
  const distances = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) distances[y * width + x] = Math.hypot(x - x0, y - y0);
  }
  button.append(canvas);
  const start = performance.now();
  const draw = now => {
    if (!canvas.isConnected) return;
    const elapsed = Math.max(0, (now - start) / DURATION);
    if (elapsed >= 1) {
      canvas.remove();
      return;
    }
    const front = elapsed * (reach + 38);
    const fade = (1 - elapsed) ** 1.4;
    // Refract the button's border through the traveling wave and light its slopes.
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = y * width + x;
        const radius = distances[index];
        const trail = front - radius;
        if (trail < 0 || trail > 38 || radius < 1) {
          frame.data[index * 4 + 3] = 0;
          continue;
        }
        const wave = Math.sin(trail * .53) * Math.sin(Math.PI * trail / 38) * fade;
        const distortion = 4 * wave / radius;
        const u = x + (x - x0) * distortion;
        const v = y + (y - y0) * distortion;
        const edge = Math.min(u, v, width - 1 - u, height - 1 - v);
        const ridge = Math.max(0, 1 - Math.abs(edge - 1.3)) * Math.abs(wave);
        const light = wave * ((x - x0) - (y - y0)) / (1.42 * radius);
        const offset = index * 4;
        const highlight = light > 0 || ridge > .02;
        frame.data[offset] = highlight ? 225 : 7;
        frame.data[offset + 1] = highlight ? 231 : 6;
        frame.data[offset + 2] = highlight ? 247 : 20;
        frame.data[offset + 3] = 120 * Math.abs(light) + 93 * ridge;
      }
    }
    context.putImageData(frame, 0, 0);
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}
