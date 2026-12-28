import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { useAppearance } from '../context/AppearanceContext';
import { BufferPlusLogo } from './BufferPlusLogo';

interface WelcomeAnimationProps {
  displayName: string;
  isNewUser: boolean;
  onComplete: () => void;
}

interface GlassBubbleParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseRadius: number;
  radius: number;
  alpha: number;
  maxAlpha: number;
  age: number;
  lifetime: number;
  pulseFreq: number;
  pulsePhase: number;
  driftFreq: number;
  driftAmp: number;
  angle: number;
  tint: 'clear' | 'sky' | 'frost';
}

export const WelcomeAnimation: React.FC<WelcomeAnimationProps> = ({
  displayName,
  isNewUser,
  onComplete,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const { appearance, isLight } = useAppearance();
  const reduceMotion = prefersReducedMotion || appearance.reduceMotion;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textRef = useRef<HTMLHeadingElement | null>(null);
  const completedRef = useRef(false);

  const [textVisible, setTextVisible] = useState(true);
  const [overlayOpacity, setOverlayOpacity] = useState(1);

  const message = isNewUser
    ? `Welcome to BufferPlus, ${displayName || 'Creator'}!`
    : `Welcome back, ${displayName || 'Creator'}!`;

  useEffect(() => {
    const finishOnce = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      onComplete();
    };

    if (reduceMotion) {
      const textTimer = window.setTimeout(() => {
        setTextVisible(false);
        setOverlayOpacity(0);
      }, 480);
      const doneTimer = window.setTimeout(finishOnce, 760);
      return () => {
        window.clearTimeout(textTimer);
        window.clearTimeout(doneTimer);
      };
    }

    const canvas = canvasRef.current;
    const textEl = textRef.current;
    if (!canvas || !textEl) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resizeCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    const particles: GlassBubbleParticle[] = [];
    let burstTriggered = false;
    let rafId = 0;
    const mountTime = performance.now();

    const spawnGlassBubbles = () => {
      const rect = textEl.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const spanX = Math.max(rect.width * 0.48, 80);
      const spanY = Math.max(rect.height * 0.34, 16);

      const isSmallScreen = window.innerWidth < 768;
      const count = isSmallScreen ? 44 : 74; // strictly <= 48 mobile / <= 80 desktop

      for (let i = 0; i < count; i++) {
        const baseAngle = (i / count) * Math.PI * 2;
        const angle = baseAngle + (Math.random() - 0.5) * ((Math.PI * 2) / count) * 0.85;
        const offsetAlongAngle = Math.random();
        const startX =
          centerX +
          Math.cos(angle) * spanX * offsetAlongAngle * (0.35 + Math.random() * 0.65) +
          (Math.random() - 0.5) * (spanX * 0.35);
        const startY =
          centerY +
          Math.sin(angle) * spanY * offsetAlongAngle * (0.4 + Math.random() * 0.6) +
          (Math.random() - 0.5) * (spanY * 0.32);

        const speed = 2.6 + Math.random() * 6.8;
        const roll = Math.random();
        const baseRadius =
          roll < 0.4
            ? 5 + Math.random() * 7
            : roll < 0.8
            ? 12 + Math.random() * 14
            : 26 + Math.random() * 16;

        particles.push({
          x: startX,
          y: startY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          baseRadius,
          radius: baseRadius * 0.45,
          alpha: 0,
          maxAlpha: 0.72 + Math.random() * 0.25,
          age: 0,
          lifetime: 1050 + Math.random() * 550,
          pulseFreq: 0.006 + Math.random() * 0.008,
          pulsePhase: Math.random() * Math.PI * 2,
          driftFreq: 0.003 + Math.random() * 0.004,
          driftAmp: 0.25 + Math.random() * 0.65,
          angle,
          tint: roll < 0.2 ? 'sky' : roll < 0.6 ? 'frost' : 'clear',
        });
      }
    };

    const HOLD_MS = 680;
    const REVEAL_START_MS = 1150;
    const TOTAL_MS = 2180;
    let lastFrame = mountTime;

    const tick = (now: number) => {
      const elapsed = now - mountTime;
      const dtMs = Math.min(now - lastFrame, 40);
      lastFrame = now;
      const dtFactor = dtMs / 16.667;

      if (!burstTriggered && elapsed >= HOLD_MS) {
        burstTriggered = true;
        setTextVisible(false);
        spawnGlassBubbles();
      }

      if (elapsed >= REVEAL_START_MS) {
        const revealProgress = Math.min(
          1,
          (elapsed - REVEAL_START_MS) / (TOTAL_MS - REVEAL_START_MS)
        );
        const eased = 1 - Math.pow(1 - revealProgress, 2.2);
        setOverlayOpacity(Math.max(0, 1 - eased));
      }

      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      if (burstTriggered) {
        for (const p of particles) {
          p.age += dtMs;
          const progress = Math.min(1, p.age / p.lifetime);
          if (progress >= 1) continue;

          const drag = Math.pow(0.974, dtFactor);
          p.vx *= drag;
          p.vy *= drag;

          const perpAngle = p.angle + Math.PI / 2;
          const drift = Math.sin(p.age * p.driftFreq + p.pulsePhase) * p.driftAmp;

          p.x += p.vx * dtFactor + Math.cos(perpAngle) * drift * dtFactor;
          p.y += p.vy * dtFactor + Math.sin(perpAngle) * drift * dtFactor;

          const growIn = Math.min(1, p.age / 130);
          const breathe = 1 + 0.12 * Math.sin(p.age * p.pulseFreq + p.pulsePhase);
          p.radius = Math.max(1, p.baseRadius * (0.45 + 0.65 * growIn) * breathe);

          const fadeIn = Math.min(1, p.age / 90);
          const fadeOut = progress > 0.45 ? 1 - Math.pow((progress - 0.45) / 0.55, 1.5) : 1;
          p.alpha = Math.max(0, p.maxAlpha * fadeIn * fadeOut);
          if (p.alpha <= 0.015) continue;

          // Render translucent optical Liquid Glass bubble orb (no heavy shadowBlur filters!)
          ctx.save();
          ctx.globalAlpha = p.alpha;

          const grad = ctx.createRadialGradient(
            p.x - p.radius * 0.3,
            p.y - p.radius * 0.3,
            p.radius * 0.08,
            p.x,
            p.y,
            p.radius
          );
          if (p.tint === 'sky') {
            grad.addColorStop(0, 'rgba(224, 242, 254, 0.55)');
            grad.addColorStop(0.55, 'rgba(125, 211, 252, 0.16)');
            grad.addColorStop(1, 'rgba(255, 255, 255, 0.38)');
          } else if (p.tint === 'frost') {
            grad.addColorStop(0, 'rgba(255, 255, 255, 0.48)');
            grad.addColorStop(0.65, 'rgba(255, 255, 255, 0.10)');
            grad.addColorStop(1, 'rgba(255, 255, 255, 0.32)');
          } else {
            grad.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
            grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.05)');
            grad.addColorStop(1, 'rgba(255, 255, 255, 0.28)');
          }

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();

          // Thin luminous glass rim
          ctx.lineWidth = Math.max(0.8, p.radius * 0.06);
          ctx.strokeStyle = isLight
            ? 'rgba(255, 255, 255, 0.72)'
            : 'rgba(255, 255, 255, 0.42)';
          ctx.stroke();

          // Specular crescent reflection dot near top-left
          if (p.radius >= 6) {
            ctx.beginPath();
            ctx.arc(
              p.x - p.radius * 0.34,
              p.y - p.radius * 0.34,
              p.radius * 0.18,
              0,
              Math.PI * 2
            );
            ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
            ctx.fill();
          }

          ctx.restore();
        }
      }

      if (elapsed >= TOTAL_MS) {
        finishOnce();
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, [reduceMotion, isLight, onComplete]);

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="welcome-animation-overlay"
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden pointer-events-auto select-none backdrop-blur-xl"
      style={{
        opacity: overlayOpacity,
        background: isLight
          ? 'rgba(238, 242, 247, 0.56)'
          : 'rgba(10, 14, 22, 0.62)',
        transition: reduceMotion ? 'opacity 240ms ease-out' : undefined,
      }}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none"
      />

      <div
        className="relative z-10 px-6 max-w-3xl text-center flex flex-col items-center gap-4"
        style={{
          opacity: textVisible ? 1 : 0,
          transform: textVisible ? 'scale(1)' : 'scale(1.03)',
          filter: textVisible ? 'blur(0px)' : 'blur(6px)',
          transition: reduceMotion
            ? 'opacity 220ms ease-out'
            : 'opacity 260ms cubic-bezier(0.22, 1, 0.36, 1), transform 280ms cubic-bezier(0.22, 1, 0.36, 1), filter 260ms ease-out',
        }}
      >
        <div className="w-14 h-14 rounded-[18px] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center shadow-sm">
          <BufferPlusLogo size={32} />
        </div>
        <h1
          ref={textRef}
          data-testid="welcome-animation-text"
          className={`font-semibold tracking-[-0.03em] ${
            isLight ? 'text-[#1d1d1f]' : 'text-white/95'
          }`}
          style={{
            fontSize: 'clamp(1.75rem, 4vw, 3.1rem)',
            lineHeight: 1.12,
            textWrap: 'balance',
            textShadow: isLight
              ? '0 4px 20px rgba(255, 255, 255, 0.65)'
              : '0 8px 30px rgba(0, 0, 0, 0.35)',
          }}
        >
          {message}
        </h1>
      </div>
    </div>
  );
};
