import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, Maximize2, X, Sparkles } from 'lucide-react';

interface LaunchFilmPlayerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LaunchFilmPlayer: React.FC<LaunchFilmPlayerProps> = ({ isOpen, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const duration = 120.0; // 2 minutes
  const animRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(performance.now());
  const pausedAtRef = useRef<number>(0);

  useEffect(() => {
    if (!isOpen) {
      if (animRef.current) cancelAnimationFrame(animRef.current);
      return;
    }

    startTimeRef.current = performance.now() - pausedAtRef.current * 1000;
    setIsPlaying(true);

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 1920;
    const H = 1080;
    canvas.width = W;
    canvas.height = H;

    const render = (now: number) => {
      const elapsed = (now - startTimeRef.current) / 1000;
      const t = Math.min(duration, elapsed);
      setCurrentTime(t);

      if (t >= duration) {
        setIsPlaying(false);
        return;
      }

      // Render frame based on time t (Manus 2.0 style cinematic acts)
      drawScene(ctx, t, W, H);

      if (isPlaying) {
        animRef.current = requestAnimationFrame(render);
      }
    };

    animRef.current = requestAnimationFrame(render);

    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [isOpen, isPlaying]);

  const togglePlay = () => {
    if (isPlaying) {
      if (animRef.current) cancelAnimationFrame(animRef.current);
      pausedAtRef.current = currentTime;
      setIsPlaying(false);
    } else {
      startTimeRef.current = performance.now() - currentTime * 1000;
      setIsPlaying(true);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newT = parseFloat(e.target.value);
    setCurrentTime(newT);
    pausedAtRef.current = newT;
    startTimeRef.current = performance.now() - newT * 1000;
    if (!isPlaying && canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) drawScene(ctx, newT, 1920, 1080);
    }
  };

  const restart = () => {
    setCurrentTime(0);
    pausedAtRef.current = 0;
    startTimeRef.current = performance.now();
    setIsPlaying(true);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4 animate-fade-in">
      <div className="relative w-full max-w-6xl bg-slate-950 rounded-2xl border border-slate-800 shadow-2xl overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900/80 border-b border-slate-800">
          <div className="flex items-center space-x-3">
            <div className="h-8 w-8 rounded-lg bg-teal-500/10 flex items-center justify-center border border-teal-500/30">
              <Sparkles className="h-4 w-4 text-teal-400" />
            </div>
            <div>
              <h3 className="text-white font-semibold text-sm">Orbit 2.0 · Manus Launch Film (2m)</h3>
              <p className="text-slate-400 text-xs">Cinematic Motion Graphics & Architecture Showcase</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="h-8 w-8 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Canvas Display Viewport */}
        <div className="relative aspect-video w-full bg-black flex items-center justify-center overflow-hidden">
          <canvas
            ref={canvasRef}
            className="w-full h-full object-contain shadow-2xl"
          />
        </div>

        {/* Control Toolbar */}
        <div className="px-6 py-4 bg-slate-900 border-t border-slate-800 flex flex-col space-y-3">
          <div className="flex items-center space-x-4">
            <span className="text-xs font-mono text-slate-400 w-12 text-right">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration}
              step={0.1}
              value={currentTime}
              onChange={handleSeek}
              className="flex-1 h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-teal-400"
            />
            <span className="text-xs font-mono text-slate-500 w-12">
              {formatTime(duration)}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <button
                onClick={togglePlay}
                className="flex items-center space-x-2 px-4 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold text-xs transition-colors shadow-lg shadow-teal-500/20"
              >
                {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>
              <button
                onClick={restart}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
                title="Restart"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>

            <div className="text-xs font-medium text-slate-400">
              {currentTime < 8 ? 'Cold Open' : currentTime < 16 ? 'Architecture Cascade' : currentTime < 40 ? 'Act I: Autonomous Workspace' : currentTime < 64 ? 'Act II: Specialist Swarm' : currentTime < 86 ? 'Act III: Orbit Computer' : currentTime < 106 ? 'Act IV: Canvas & Export' : 'Act V: Finale'}
            </div>

            <button
              onClick={() => {
                const el = canvasRef.current;
                if (el && el.requestFullscreen) el.requestFullscreen();
              }}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
              title="Fullscreen"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// Helper format time
function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

// Canvas Scene Renderer (matches high fidelity video composer)
function drawScene(ctx: CanvasRenderingContext2D, t: number, W: number, H: number) {
  // Background
  const dark = t < 8.0 || (t >= 40.0 && t < 64.0) || (t >= 106.0 && t < 120.0);
  if (dark) {
    ctx.fillStyle = '#090B10';
    ctx.fillRect(0, 0, W, H);
    // Subtle grid
    ctx.strokeStyle = 'rgba(255,255,255,0.03)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 80) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 80) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  } else {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#FAF9F5');
    g.addColorStop(1, '#F1EFE9');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // HUD Bar
  ctx.save();
  ctx.globalAlpha = 0.8;
  ctx.font = '600 15px monospace';
  ctx.fillStyle = dark ? '#94A3B8' : '#64748B';
  ctx.fillText('ORBIT 2.0 · LAUNCH FILM', 56, 48);
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.floor(t / 60)}:${Math.floor(t % 60) < 10 ? '0' : ''}${Math.floor(t % 60)} / 2:00`, W - 56, 48);
  ctx.restore();

  // Act Content
  if (t < 8.0) {
    // Cold Open
    drawCenteredText(ctx, t < 3.6 ? "AI shouldn't just answer." : t < 6.1 ? "It should execute." : "ORBIT 2.0", W / 2, H / 2, dark);
  } else if (t < 16.0) {
    drawCenteredText(ctx, "Architecture Cascade: Prompt -> Swarm -> Playwright -> Export", W / 2, H / 2, dark, '#5EEAD4');
  } else if (t < 40.0) {
    drawCenteredText(ctx, "Act I: Autonomous Workspace & @Context Grounding", W / 2, H / 2, dark, '#14B8A6');
  } else if (t < 64.0) {
    drawCenteredText(ctx, "Act II: Specialist Swarm (4 Concurrent AI Agents)", W / 2, H / 2, dark, '#8B5CF6');
  } else if (t < 86.0) {
    drawCenteredText(ctx, "Act III: Orbit Computer & Headless Playwright Chromium", W / 2, H / 2, dark, '#0F9D8A');
  } else if (t < 106.0) {
    drawCenteredText(ctx, "Act IV: Artifact Canvas & Direct Export to PDF, DOCX, Notion", W / 2, H / 2, dark, '#6366F1');
  } else {
    drawCenteredText(ctx, "Your entire AI workspace. Reimagined.", W / 2, H / 2, dark, '#5EEAD4');
  }
}

function drawCenteredText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, dark: boolean, color?: string) {
  ctx.save();
  ctx.font = '800 52px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
  ctx.fillStyle = color || (dark ? '#FFFFFF' : '#0F172A');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
}
