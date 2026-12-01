import { MutableRefObject, PointerEvent as ReactPointerEvent, useEffect, useRef } from 'react';

export interface JoystickVector {
  x: number; // -1 (left) to +1 (right)
  y: number; // -1 (backward) to +1 (forward)
}

interface MobileJoystickProps {
  joystickRef: MutableRefObject<JoystickVector>;
  className?: string;
}

const MAX_RADIUS_PX = 36;

export function MobileJoystick({ joystickRef, className = '' }: MobileJoystickProps) {
  const padRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const centerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const resetStick = () => {
    activePointerIdRef.current = null;
    joystickRef.current.x = 0;
    joystickRef.current.y = 0;
    if (thumbRef.current) {
      thumbRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
  };

  useEffect(() => {
    return () => {
      joystickRef.current.x = 0;
      joystickRef.current.y = 0;
    };
  }, [joystickRef]);

  const updateStick = (clientX: number, clientY: number) => {
    const dx = clientX - centerRef.current.x;
    const dy = clientY - centerRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, MAX_RADIUS_PX);
    const scale = dist > 0.0001 ? clampedDist / dist : 0;
    const clampedX = dx * scale;
    const clampedY = dy * scale;

    joystickRef.current.x = clampedX / MAX_RADIUS_PX;
    joystickRef.current.y = -clampedY / MAX_RADIUS_PX;

    if (thumbRef.current) {
      thumbRef.current.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0)`;
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (activePointerIdRef.current !== null) return;
    const pad = padRef.current;
    if (!pad) return;

    const rect = pad.getBoundingClientRect();
    centerRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    activePointerIdRef.current = e.pointerId;
    try {
      pad.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    updateStick(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateStick(e.clientX, e.clientY);
  };

  const handlePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    try {
      padRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    resetStick();
  };

  return (
    <div
      ref={padRef}
      role="application"
      aria-label="Virtual Walk Joystick"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={resetStick}
      style={{ touchAction: 'none' }}
      className={`pointer-events-auto relative flex h-28 w-28 select-none items-center justify-center rounded-full border border-[#122640]/25 bg-[#F8F7F4]/80 shadow-[0_10px_30px_rgba(12,24,42,0.18)] ${className}`}
    >
      {/* Architectural crosshair guides */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 h-px bg-[#122640]/15"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-4 w-px bg-[#122640]/15"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1.5 text-[8px] font-semibold tracking-widest text-[#122640]/55"
      >
        FWD
      </span>

      {/* Movable thumb puck */}
      <div
        ref={thumbRef}
        className="pointer-events-none flex h-11 w-11 items-center justify-center rounded-full border border-white/70 bg-[#122640] shadow-[0_6px_16px_rgba(18,38,64,0.35)] will-change-transform"
      >
        <span className="h-2 w-2 rounded-full bg-[#C82333]" />
      </div>
    </div>
  );
}
