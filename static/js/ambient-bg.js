(function () {
  const canvas = document.getElementById("ambient-bg");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const CELL = 34; // Ukuran grid (makin besar makin ringan & halus)
  const LEVELS = [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75];

  let width = 0;
  let height = 0;
  let cols = 0;
  let rows = 0;
  let field = [];
  let rafId = null;
  let scrollY = window.scrollY || 0;
  let targetScrollY = scrollY;
  let paused = document.hidden;
  let startTime = performance.now();

  function readStrokeStyle() {
    const styles = getComputedStyle(document.documentElement);
    const rgb = styles.getPropertyValue("--contour-rgb").trim() || "15, 23, 42";
    const alpha = parseFloat(styles.getPropertyValue("--contour-alpha")) || 0.06;
    return { rgb, alpha };
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    cols = Math.ceil(width / CELL) + 1;
    rows = Math.ceil(height / CELL) + 1;
    field = new Float32Array((cols + 1) * (rows + 1));
    draw(0);
  }

  // Medan elevasi halus dengan siklus lambat (~45-60 detik)
  function elevation(x, y, t, s) {
    const sx = x * 0.0029;
    const sy = (y + s * 0.14) * 0.0029;
    return (
      Math.sin(sx * 1.4 + t * 0.12) * Math.cos(sy * 1.2 - t * 0.09) +
      0.55 * Math.sin((sx + sy) * 1.15 - t * 0.07) +
      0.32 * Math.cos(sx * 2.1 - sy * 1.7 + t * 0.11)
    ) / 1.5;
  }

  function interp(p1, p2, v1, v2, iso) {
    const denom = v2 - v1;
    if (Math.abs(denom) < 1e-6) return (p1 + p2) * 0.5;
    return p1 + ((iso - v1) / denom) * (p2 - p1);
  }

  function draw(elapsedSec) {
    ctx.clearRect(0, 0, width, height);
    scrollY += (targetScrollY - scrollY) * 0.06;

    const stride = cols + 1;
    for (let j = 0; j <= rows; j++) {
      const y = j * CELL;
      for (let i = 0; i <= cols; i++) {
        field[j * stride + i] = elevation(i * CELL, y, elapsedSec, scrollY);
      }
    }

    const { rgb, alpha } = readStrokeStyle();
    ctx.lineCap = "round";

    LEVELS.forEach((iso, idx) => {
      // Setiap garis ke-3 sedikit lebih tegas (index contour ala peta topografi)
      const isMajor = idx % 3 === 1;
      ctx.beginPath();
      ctx.strokeStyle = `rgba(${rgb}, ${isMajor ? alpha * 1.35 : alpha * 0.85})`;
      ctx.lineWidth = isMajor ? 1.05 : 0.75;

      for (let j = 0; j < rows; j++) {
        const y0 = j * CELL;
        const y1 = y0 + CELL;
        for (let i = 0; i < cols; i++) {
          const x0 = i * CELL;
          const x1 = x0 + CELL;

          const vTL = field[j * stride + i];
          const vTR = field[j * stride + i + 1];
          const vBR = field[(j + 1) * stride + i + 1];
          const vBL = field[(j + 1) * stride + i];

          const mask =
            (vTL >= iso ? 8 : 0) |
            (vTR >= iso ? 4 : 0) |
            (vBR >= iso ? 2 : 0) |
            (vBL >= iso ? 1 : 0);

          if (mask === 0 || mask === 15) continue;

          const top = [interp(x0, x1, vTL, vTR, iso), y0];
          const right = [x1, interp(y0, y1, vTR, vBR, iso)];
          const bottom = [interp(x0, x1, vBL, vBR, iso), y1];
          const left = [x0, interp(y0, y1, vTL, vBL, iso)];

          const seg = (a, b) => {
            ctx.moveTo(a[0], a[1]);
            ctx.lineTo(b[0], b[1]);
          };

          switch (mask) {
            case 1:
            case 14: seg(left, bottom); break;
            case 2:
            case 13: seg(bottom, right); break;
            case 3:
            case 12: seg(left, right); break;
            case 4:
            case 11: seg(top, right); break;
            case 5:  seg(left, top); seg(bottom, right); break;
            case 6:
            case 9:  seg(top, bottom); break;
            case 7:
            case 8:  seg(left, top); break;
            case 10: seg(left, bottom); seg(top, right); break;
          }
        }
      }
      ctx.stroke();
    });
  }

  function loop(now) {
    if (paused || prefersReduced.matches) {
      rafId = null;
      return;
    }
    const elapsedSec = (now - startTime) / 1000;
    draw(elapsedSec);
    rafId = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (prefersReduced.matches || paused || rafId !== null) return;
    rafId = requestAnimationFrame(loop);
  }

  window.addEventListener("resize", resize);
  window.addEventListener(
    "scroll",
    () => {
      targetScrollY = window.scrollY || 0;
      if (prefersReduced.matches) draw(0);
    },
    { passive: true }
  );

  document.addEventListener("visibilitychange", () => {
    paused = document.hidden;
    if (!paused) startLoop();
  });

  // Expose redraw hook agar pergantian light/dark mode langsung terlihat
  window.refreshAmbientBg = () => draw((performance.now() - startTime) / 1000);

  resize();
  startLoop();
})();
