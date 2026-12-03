import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface PanelPosition {
  x: number;
  y: number;
}

export function useMovablePanel(storageKey: string) {
  const [position, setPosition] = useState<PanelPosition | null>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as PanelPosition;
      if (
        typeof parsed?.x === 'number' &&
        typeof parsed?.y === 'number' &&
        Number.isFinite(parsed.x) &&
        Number.isFinite(parsed.y)
      ) {
        return parsed;
      }
    } catch {
      // Ignore invalid stored coordinates
    }
    return null;
  });

  const [isDragging, setIsDragging] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
    width: number;
    height: number;
    lastX: number;
    lastY: number;
  } | null>(null);

  const clampPos = useCallback(
    (x: number, y: number, width: number, height: number): PanelPosition => {
      const maxX = Math.max(8, window.innerWidth - width - 8);
      const maxY = Math.max(8, window.innerHeight - height - 8);
      return {
        x: Math.round(Math.min(maxX, Math.max(8, x))),
        y: Math.round(Math.min(maxY, Math.max(8, y))),
      };
    },
    []
  );

  // Re-clamp floating panel if viewport shrinks (e.g., tablet rotation)
  useEffect(() => {
    if (!position) return;
    const handleResize = () => {
      const rect = panelRef.current?.getBoundingClientRect();
      const w = rect?.width ?? 280;
      const h = rect?.height ?? 56;
      setPosition((prev) => (prev ? clampPos(prev.x, prev.y, w, h) : prev));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [position, clampPos]);

  useEffect(() => {
    if (!isDragging) return;

    const handleMove = (e: PointerEvent) => {
      const st = dragRef.current;
      if (!st) return;
      e.preventDefault();
      const next = clampPos(
        st.origLeft + (e.clientX - st.startX),
        st.origTop + (e.clientY - st.startY),
        st.width,
        st.height
      );
      st.lastX = next.x;
      st.lastY = next.y;
      setPosition(next);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (dragRef.current) {
        e.preventDefault();
      }
    };

    const handleUp = () => {
      const st = dragRef.current;
      dragRef.current = null;
      setIsDragging(false);
      if (st) {
        try {
          localStorage.setItem(
            storageKey,
            JSON.stringify({ x: st.lastX, y: st.lastY })
          );
        } catch {
          // Ignore quota issues
        }
      }
    };

    window.addEventListener('pointermove', handleMove, { passive: false });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);

    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [isDragging, clampPos, storageKey]);

  const handleGripPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    const clamped = clampPos(rect.left, rect.top, rect.width, rect.height);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origLeft: rect.left,
      origTop: rect.top,
      width: rect.width,
      height: rect.height,
      lastX: clamped.x,
      lastY: clamped.y,
    };
    setPosition(clamped);
    setIsDragging(true);
  };

  const resetPosition = useCallback(() => {
    setPosition(null);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }
  }, [storageKey]);

  return {
    panelRef,
    position,
    isDragging,
    handleGripPointerDown,
    resetPosition,
  };
}
