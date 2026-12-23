import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Archive, ArchiveRestore, Trash2 } from 'lucide-react';

interface SwipeableRowProps {
  children: ReactNode;
  disabled?: boolean;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  swipeLeftLabel?: string;
  swipeLeftIcon?: 'archive' | 'restore';
  swipeRightLabel?: string;
  className?: string;
}

const THRESHOLD = 72;
const MAX_OFFSET = 112;

export function SwipeableRow({
  children,
  disabled = false,
  onSwipeLeft,
  onSwipeRight,
  swipeLeftLabel = 'Archive',
  swipeLeftIcon = 'archive',
  swipeRightLabel = 'Delete',
  className = '',
}: SwipeableRowProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [dragging, setDragging] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const lockedAxisRef = useRef<'none' | 'x' | 'y'>('none');
  const activePointerRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);

  const shouldIgnoreTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('button, a, input, textarea, select, [data-no-swipe]'));
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || (!onSwipeLeft && !onSwipeRight)) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (shouldIgnoreTarget(e.target)) return;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    lockedAxisRef.current = 'none';
    activePointerRef.current = e.pointerId;
    suppressClickRef.current = false;
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;

    if (lockedAxisRef.current === 'none') {
      if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) {
        lockedAxisRef.current = 'y';
        activePointerRef.current = null;
        return;
      }
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        lockedAxisRef.current = 'x';
        setDragging(true);
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } else {
        return;
      }
    }

    if (lockedAxisRef.current !== 'x') return;

    let clamped = dx;
    if (clamped < 0 && !onSwipeLeft) clamped = 0;
    if (clamped > 0 && !onSwipeRight) clamped = 0;
    clamped = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, clamped));
    if (Math.abs(clamped) > 12) suppressClickRef.current = true;
    setOffsetX(clamped);
  };

  const finishSwipe = () => {
    const finalOffset = offsetX;
    const axis = lockedAxisRef.current;
    activePointerRef.current = null;
    lockedAxisRef.current = 'none';
    setDragging(false);
    setOffsetX(0);

    if (axis !== 'x') return;

    if (finalOffset <= -THRESHOLD && onSwipeLeft) {
      onSwipeLeft();
    } else if (finalOffset >= THRESHOLD && onSwipeRight) {
      onSwipeRight();
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    finishSwipe();
  };

  const handlePointerCancel = (e: PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    activePointerRef.current = null;
    lockedAxisRef.current = 'none';
    setDragging(false);
    setOffsetX(0);
  };

  const rightArmed = offsetX >= THRESHOLD;
  const leftArmed = offsetX <= -THRESHOLD;

  return (
    <div className={`relative overflow-hidden ${className}`}>
      {/* Revealed background panels */}
      {offsetX > 0 && onSwipeRight && (
        <div
          aria-hidden="true"
          className={`absolute inset-y-0 left-0 right-0 flex items-center justify-start pl-5 transition-colors ${
            rightArmed ? 'bg-red-700 text-white' : 'bg-red-600 text-white'
          }`}
        >
          <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide uppercase">
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>{swipeRightLabel}</span>
          </div>
        </div>
      )}

      {offsetX < 0 && onSwipeLeft && (
        <div
          aria-hidden="true"
          className={`absolute inset-y-0 left-0 right-0 flex items-center justify-end pr-5 transition-colors ${
            swipeLeftIcon === 'restore'
              ? leftArmed
                ? 'bg-teal-800 text-white'
                : 'bg-teal-700 text-white'
              : leftArmed
              ? 'bg-amber-700 text-white'
              : 'bg-amber-600 text-white'
          }`}
        >
          <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide uppercase">
            <span>{swipeLeftLabel}</span>
            {swipeLeftIcon === 'restore' ? (
              <ArchiveRestore className="w-4 h-4 shrink-0" />
            ) : (
              <Archive className="w-4 h-4 shrink-0" />
            )}
          </div>
        </div>
      )}

      {/* Draggable foreground content */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onClickCapture={(e) => {
          if (suppressClickRef.current) {
            e.preventDefault();
            e.stopPropagation();
            suppressClickRef.current = false;
          }
        }}
        style={{
          transform: offsetX !== 0 ? `translate3d(${offsetX}px, 0, 0)` : undefined,
        }}
        className={`relative bg-white touch-pan-y select-none sm:select-auto ${
          dragging ? '' : 'transition-transform duration-200 ease-out'
        }`}
      >
        {children}
      </div>
    </div>
  );
}
