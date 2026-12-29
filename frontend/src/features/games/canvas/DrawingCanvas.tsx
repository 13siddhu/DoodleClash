import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef, type PointerEvent } from 'react';
import { Eraser, Trash2 } from 'lucide-react';
import { BRUSH_COLORS, BRUSH_SIZES, type DrawActionType, type DrawStrokePayload, type NormalizedPoint } from '../types';

export interface DrawingCanvasHandle {
  applyRemoteStroke: (stroke: DrawStrokePayload) => void;
  clearCanvas: () => void;
  replayStrokes: (strokes: DrawStrokePayload[]) => void;
}

interface DrawingCanvasProps {
  roomId: string;
  roundId: string | null;
  canDraw: boolean;
  onEmitStroke: (stroke: DrawStrokePayload) => void;
  onClearCanvas: () => void;
}

function drawSegment(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  stroke: Pick<DrawStrokePayload, 'start' | 'end' | 'color' | 'width' | 'action'>,
) {
  ctx.save();
  ctx.beginPath();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.action === 'eraser' ? '#FFFFFF' : stroke.color;
  // Scale brush width proportionally to canvas width so drawings look consistent across devices
  ctx.lineWidth = Math.max(1, (stroke.width / 800) * width);
  ctx.moveTo(stroke.start.x * width, stroke.start.y * height);
  ctx.lineTo(stroke.end.x * width, stroke.end.y * height);
  ctx.stroke();
  ctx.restore();
}

export const DrawingCanvas = forwardRef<DrawingCanvasHandle, DrawingCanvasProps>(
  function DrawingCanvas({ roomId, roundId, canDraw, onEmitStroke, onClearCanvas }, ref) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const strokesHistoryRef = useRef<DrawStrokePayload[]>([]);
    const isDrawingRef = useRef(false);
    const lastPointRef = useRef<NormalizedPoint | null>(null);
    const lastEmittedPointRef = useRef<NormalizedPoint | null>(null);
    const lastEmitTimeRef = useRef(0);
    const pendingPointRef = useRef<NormalizedPoint | null>(null);
    const currentStrokeIdRef = useRef<string>('');

    const [color, setColor] = useState<string>(BRUSH_COLORS[0]);
    const [brushSize, setBrushSize] = useState<number>(BRUSH_SIZES[1]);
    const [tool, setTool] = useState<DrawActionType>('stroke');

    const paintAll = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      for (const stroke of strokesHistoryRef.current) {
        drawSegment(ctx, canvas.width, canvas.height, stroke);
      }
    }, []);

    const syncCanvasSize = useCallback(() => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      paintAll();
    }, [paintAll]);

    useEffect(() => {
      syncCanvasSize();
      const observer = new ResizeObserver(() => {
        syncCanvasSize();
      });
      if (containerRef.current) observer.observe(containerRef.current);
      return () => observer.disconnect();
    }, [syncCanvasSize]);

    useImperativeHandle(
      ref,
      () => ({
        applyRemoteStroke(stroke: DrawStrokePayload) {
          strokesHistoryRef.current.push(stroke);
          const canvas = canvasRef.current;
          const ctx = canvas?.getContext('2d');
          if (canvas && ctx) {
            drawSegment(ctx, canvas.width, canvas.height, stroke);
          }
        },
        clearCanvas() {
          strokesHistoryRef.current = [];
          paintAll();
        },
        replayStrokes(strokes: DrawStrokePayload[]) {
          strokesHistoryRef.current = [...strokes];
          paintAll();
        },
      }),
      [paintAll],
    );

    const getNormalizedPoint = (e: PointerEvent<HTMLCanvasElement>): NormalizedPoint => {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
      return { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) };
    };

    const commitSegment = (start: NormalizedPoint, end: NormalizedPoint, force = false) => {
      if (!roundId || !canDraw) return;

      const now = performance.now();
      const effectiveColor = tool === 'eraser' ? '#FFFFFF' : color;
      const effectiveWidth = tool === 'eraser' ? Math.max(brushSize * 2, 16) : brushSize;

      // Always render locally for zero-lag drawing feel
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const segment: DrawStrokePayload = {
        roomId,
        roundId,
        strokeId: currentStrokeIdRef.current || `s_${Date.now()}`,
        start,
        end,
        color: effectiveColor,
        width: effectiveWidth,
        action: tool,
      };
      if (canvas && ctx) {
        drawSegment(ctx, canvas.width, canvas.height, segment);
      }
      strokesHistoryRef.current.push(segment);

      // Throttle outbound Socket.IO emission (~28-35 msg/sec max, well under 60/sec server cap)
      // Bridge from lastEmittedPointRef so fast strokes never leave gaps on guesser canvases.
      if (force || now - lastEmitTimeRef.current >= 28) {
        const emitStart = lastEmittedPointRef.current ?? start;
        lastEmitTimeRef.current = now;
        lastEmittedPointRef.current = end;
        pendingPointRef.current = null;
        onEmitStroke({
          ...segment,
          start: emitStart,
          end,
        });
      } else {
        pendingPointRef.current = end;
      }
    };

    const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
      if (!canDraw || !roundId) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      isDrawingRef.current = true;
      currentStrokeIdRef.current = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const pt = getNormalizedPoint(e);
      lastPointRef.current = pt;
      lastEmittedPointRef.current = pt;
      commitSegment(pt, { x: Math.min(1, pt.x + 0.0005), y: pt.y }, true);
    };

    const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
      if (!isDrawingRef.current || !lastPointRef.current || !canDraw) return;
      e.preventDefault();
      const next = getNormalizedPoint(e);
      commitSegment(lastPointRef.current, next, false);
      lastPointRef.current = next;
    };

    const handlePointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
      if (!isDrawingRef.current) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (pendingPointRef.current && lastEmittedPointRef.current) {
        commitSegment(lastEmittedPointRef.current, pendingPointRef.current, true);
      }
      isDrawingRef.current = false;
      lastPointRef.current = null;
      lastEmittedPointRef.current = null;
    };

    const handleClear = () => {
      if (!canDraw || !roundId) return;
      strokesHistoryRef.current = [];
      paintAll();
      onClearCanvas();
    };

    return (
      <div className="flex flex-col gap-3">
        <div
          ref={containerRef}
          className={`relative aspect-[4/3] w-full overflow-hidden rounded-2xl border-2 bg-white shadow-sm sm:aspect-[16/10] ${
            canDraw ? 'border-brand-400 cursor-crosshair' : 'border-slate-200 cursor-default'
          }`}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ touchAction: 'none' }}
            className="block h-full w-full select-none"
          />
          {!canDraw && (
            <div className="pointer-events-none absolute right-3 top-3 rounded-full bg-slate-900/75 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur">
              Live Canvas
            </div>
          )}
        </div>

        {canDraw && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {BRUSH_COLORS.map((swatch) => {
                const selected = tool === 'stroke' && color === swatch;
                return (
                  <button
                    key={swatch}
                    type="button"
                    aria-label={`Color ${swatch}`}
                    onClick={() => {
                      setTool('stroke');
                      setColor(swatch);
                    }}
                    className={`h-7 w-7 cursor-pointer rounded-full border transition ${
                      selected
                        ? 'scale-110 border-slate-900 ring-2 ring-brand-300'
                        : 'border-slate-200 hover:scale-105'
                    }`}
                    style={{ backgroundColor: swatch }}
                  />
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                {BRUSH_SIZES.map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => setBrushSize(size)}
                    aria-label={`Brush size ${size}`}
                    className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition ${
                      brushSize === size ? 'bg-white shadow-xs' : 'hover:bg-white/60'
                    }`}
                  >
                    <span
                      className="rounded-full bg-slate-800"
                      style={{
                        width: Math.min(18, Math.max(4, size)),
                        height: Math.min(18, Math.max(4, size)),
                      }}
                    />
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setTool((t) => (t === 'eraser' ? 'stroke' : 'eraser'))}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  tool === 'eraser'
                    ? 'border-brand-600 bg-brand-50 text-brand-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Eraser className="h-3.5 w-3.5" />
                Eraser
              </button>

              <button
                type="button"
                onClick={handleClear}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>
          </div>
        )}
      </div>
    );
  },
);

