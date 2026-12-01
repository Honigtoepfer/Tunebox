import React, { useEffect, useRef } from 'react';

interface SparkleWaveBackgroundProps {
  getAudioEnergy?: () => number;
}

function drawMinimalDiamond(ctx: CanvasRenderingContext2D, radius: number): void {
  const inner = radius * 0.36;
  ctx.beginPath();
  ctx.moveTo(0, -radius);
  ctx.quadraticCurveTo(inner * 0.45, -inner * 0.45, radius, 0);
  ctx.quadraticCurveTo(inner * 0.45, inner * 0.45, 0, radius);
  ctx.quadraticCurveTo(-inner * 0.45, inner * 0.45, -radius, 0);
  ctx.quadraticCurveTo(-inner * 0.45, -inner * 0.45, 0, -radius);
  ctx.closePath();
  ctx.fill();
}

export const SparkleWaveBackground: React.FC<SparkleWaveBackgroundProps> = ({
  getAudioEnergy,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ x: 0.5, y: 0.5, active: false });
  const energyGetterRef = useRef(getAudioEnergy);
  energyGetterRef.current = getAudioEnergy;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;

    const handleResize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (width <= 0 || height <= 0) return;
      pointerRef.current = {
        x: e.clientX / width,
        y: e.clientY / height,
        active: true,
      };
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    // Sparser, calmer grid so workspace content stays front-and-center
    const cols = 30;
    const rows = 14;

    const renderFrame = (timeMs: number) => {
      if (!document.hidden) {
        const t = prefersReducedMotion ? 0 : timeMs * 0.00032;
        const energy = energyGetterRef.current ? energyGetterRef.current() : 0;

        ctx.clearRect(0, 0, width, height);

        const horizonY = height * 0.44;
        const fieldHeight = height * 0.62;
        const px = pointerRef.current.x;
        const py = pointerRef.current.y;

        for (let r = 0; r < rows; r++) {
          const depth = r / (rows - 1);
          const persp = Math.pow(depth, 1.45);
          const baseY = horizonY + persp * fieldHeight;
          const rowSpread = 1.05 + persp * 0.55;

          for (let c = 0; c < cols; c++) {
            const u = c / (cols - 1) - 0.5;
            const staggeredU = u + (r % 2 === 0 ? 0 : 0.5 / cols);
            const screenX = width * 0.5 + staggeredU * width * rowSpread;

            if (screenX < -24 || screenX > width + 24) continue;

            const wave =
              Math.sin(staggeredU * 4.4 + depth * 2.6 - t * 1.1) * 0.65 +
              Math.cos(staggeredU * 2.8 - depth * 3.4 + t * 0.8) * 0.35;

            let cursorBoost = 0;
            if (pointerRef.current.active) {
              const dx = screenX / Math.max(1, width) - px;
              const dy = baseY / Math.max(1, height) - py;
              const dist = Math.sqrt(dx * dx + dy * dy);
              if (dist < 0.2) {
                cursorBoost = (1 - dist / 0.2) * 0.35;
              }
            }

            const yOffset = wave * (10 + persp * 18) - energy * 6 * persp - cursorBoost * 6;
            const screenY = baseY + yOffset;

            const edgeFade = Math.max(0, 1 - Math.pow(Math.abs(staggeredU) * 1.8, 2.2));
            const depthFade = Math.pow(depth, 1.3);
            const pulse = 0.65 + 0.35 * Math.sin(c * 0.7 + r * 1.1 + t * 1.5);
            const alpha = Math.min(
              0.38,
              (0.04 + depthFade * 0.26) * edgeFade * pulse + energy * 0.1 * depthFade + cursorBoost * 0.14
            );

            if (alpha < 0.02) continue;

            const radius = (1.3 + persp * 4.6) * (0.85 + energy * 0.2 + cursorBoost * 0.2);
            const rotation = (c * 0.25 + r * 0.4 + t * 0.28) % (Math.PI * 2);

            ctx.save();
            ctx.translate(screenX, screenY);
            ctx.rotate(rotation);

            // Restrained cool slate-blue / silver-blue palette
            const hue = 216 + ((c * 5 + r * 7) % 14);
            const sat = 36 + Math.round(persp * 14);
            const light = 54 + Math.round(depthFade * 16 + energy * 10);
            ctx.fillStyle = `hsla(${hue}, ${sat}%, ${light}%, ${alpha.toFixed(3)})`;

            drawMinimalDiamond(ctx, radius);
            ctx.restore();
          }
        }
      }

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handlePointerMove);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#0a0b0e]"
    >
      {/* Subtle single deep slate-blue ambient glow */}
      <div
        className="animate-ambient-drift absolute -bottom-[28%] left-[12%] h-[68vh] w-[76vw] rounded-full opacity-35 blur-[140px]"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(37, 99, 235, 0.22), rgba(30, 41, 59, 0.14) 52%, transparent 78%)',
        }}
      />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
};
