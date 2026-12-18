'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import Image from 'next/image';
import { Dialog } from '@base-ui/react/dialog';
import { ChevronLeftIcon, ChevronRightIcon, XIcon, ZoomInIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ZoomPhoto {
  src: string;
  alt: string;
}

interface Gallery {
  photos: ZoomPhoto[];
  index: number;
  caption?: string;
}

const OpenGalleryContext = createContext<((gallery: Gallery) => void) | null>(null);

/** Root layout wraps the site in this, so every ZoomButton opens the same full-screen viewer. */
export function PhotoZoomProvider({ children }: { children: ReactNode }) {
  const [gallery, setGallery] = useState<Gallery | null>(null);
  const [open, setOpen] = useState(false);
  /**
   * True while the history entry the open viewer added is the current one. Opening adds
   * an entry, so the phone's Back button closes the photo instead of leaving the page.
   */
  const ownsHistoryEntry = useRef(false);

  const openGallery = useCallback((next: Gallery) => {
    setGallery(next);
    setOpen(true);
    if (!ownsHistoryEntry.current) {
      window.history.pushState({ photoZoom: true }, '');
      ownsHistoryEntry.current = true;
    }
  }, []);

  const changeOpen = useCallback((nextOpen: boolean) => {
    setOpen(nextOpen);
    // Closed with X, a tap or Esc: remove the viewer's entry, so Back works as before.
    if (!nextOpen && ownsHistoryEntry.current) {
      ownsHistoryEntry.current = false;
      window.history.back();
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      // Back pressed while a photo is open: just close it.
      if (ownsHistoryEntry.current) {
        ownsHistoryEntry.current = false;
        setOpen(false);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const showIndex = useCallback((index: number) => {
    setGallery((current) => (current ? { ...current, index } : current));
  }, []);

  return (
    <OpenGalleryContext.Provider value={openGallery}>
      {children}
      <PhotoViewer gallery={gallery} open={open} onOpenChange={changeOpen} onShowIndex={showIndex} />
    </OpenGalleryContext.Provider>
  );
}

interface ZoomButtonProps {
  /** Every photo of the card, so the viewer can step between them. */
  photos: ZoomPhoto[];
  /** The photo this button shows. */
  index?: number;
  /** Shown under the enlarged photo. */
  caption?: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/** Wraps a work photo so a click (or Enter) opens it enlarged. */
export function ZoomButton({ photos, index = 0, caption, className, style, children }: ZoomButtonProps) {
  const openGallery = useContext(OpenGalleryContext);
  return (
    <button
      type="button"
      aria-label={`${photos[index].alt} 사진 크게 보기`}
      className={cn('block cursor-zoom-in', className)}
      style={style}
      onClick={() => openGallery?.({ photos, index, caption })}
    >
      {children}
    </button>
  );
}

/** Small magnifier mark in a photo's corner, so phone visitors know the photo opens larger. */
export function ZoomHint() {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute right-2.5 bottom-2.5 flex size-8 items-center justify-center rounded-full bg-white/85 text-neutral-800 shadow-sm"
    >
      <ZoomInIcon className="size-4" strokeWidth={2.4} />
    </span>
  );
}

const SWIPE_DISTANCE = 50;
const MAX_SCALE = 5;
/** A finger or mouse that moves less than this between press and release counts as a tap. */
const TAP_SLOP = 6;

interface View {
  scale: number;
  x: number;
  y: number;
}

const UNZOOMED: View = { scale: 1, x: 0, y: 0 };

/** Keeps the zoom between 1× and MAX_SCALE and stops the photo being dragged off screen. */
function fitView(view: View, box: DOMRect): View {
  const scale = Math.min(MAX_SCALE, view.scale);
  if (scale <= 1) return UNZOOMED;
  const maxX = ((scale - 1) * box.width) / 2;
  const maxY = ((scale - 1) * box.height) / 2;
  return {
    scale,
    x: Math.min(maxX, Math.max(-maxX, view.x)),
    y: Math.min(maxY, Math.max(-maxY, view.y)),
  };
}

/** Changes the zoom while the screen point (px, py) stays under the cursor or fingers. */
function zoomAround(view: View, scale: number, px: number, py: number, box: DOMRect): View {
  const fromCenterX = px - (box.left + box.width / 2);
  const fromCenterY = py - (box.top + box.height / 2);
  const ratio = scale / view.scale;
  return {
    scale,
    x: fromCenterX - ratio * (fromCenterX - view.x),
    y: fromCenterY - ratio * (fromCenterY - view.y),
  };
}

interface Gesture {
  view: View;
  /** Midpoint of the fingers (or the one pointer) when this gesture part began. */
  x: number;
  y: number;
  /** Distance between two fingers, 0 for one pointer. */
  distance: number;
}

/**
 * The enlarged photo. Mouse wheel or two fingers zoom in up to MAX_SCALE, dragging moves a
 * zoomed photo. Unzoomed, a tap closes the viewer and a sideways swipe changes photo.
 */
function ZoomStage({
  photo,
  onTap,
  onSwipe,
}: {
  photo: ZoomPhoto;
  onTap: () => void;
  onSwipe: (direction: 1 | -1) => void;
}) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(UNZOOMED);
  const [dragging, setDragging] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture | null>(null);
  const firstPress = useRef({ x: 0, y: 0, pinched: false, moved: false, startScale: 1 });

  // Wheel zoom needs a non-passive listener so the browser does not zoom the whole page.
  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = area.getBoundingClientRect();
      // ctrlKey is set for trackpad pinches, which send much smaller steps than a wheel
      const speed = event.ctrlKey ? 0.01 : 0.002;
      setView((current) =>
        fitView(
          zoomAround(current, current.scale * Math.exp(-event.deltaY * speed), event.clientX, event.clientY, box),
          box,
        ),
      );
    };
    area.addEventListener('wheel', onWheel, { passive: false });
    return () => area.removeEventListener('wheel', onWheel);
  }, []);

  const beginGesturePart = (current: View) => {
    const [a, b] = [...pointers.current.values()];
    gesture.current = {
      view: current,
      x: b ? (a.x + b.x) / 2 : a.x,
      y: b ? (a.y + b.y) / 2 : a.y,
      distance: b ? Math.hypot(a.x - b.x, a.y - b.y) : 0,
    };
  };

  return (
    <div
      ref={areaRef}
      className={cn(
        'absolute inset-0 touch-none select-none',
        view.scale > 1 && (dragging ? 'cursor-grabbing' : 'cursor-grab'),
      )}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        try {
          // keep receiving the moves when a finger or the mouse leaves the photo
          areaRef.current?.setPointerCapture(event.pointerId);
        } catch {
          // the pointer is already gone; the gesture still works without capture
        }
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (pointers.current.size === 1) {
          firstPress.current = {
            x: event.clientX,
            y: event.clientY,
            pinched: false,
            moved: false,
            startScale: view.scale,
          };
        } else {
          firstPress.current.pinched = true;
          firstPress.current.moved = true;
        }
        setDragging(true);
        beginGesturePart(view);
      }}
      onPointerMove={(event) => {
        if (!pointers.current.has(event.pointerId) || !gesture.current || !areaRef.current) return;
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const box = areaRef.current.getBoundingClientRect();
        const start = gesture.current;
        const [a, b] = [...pointers.current.values()];

        if (b && start.distance > 0) {
          const midX = (a.x + b.x) / 2;
          const midY = (a.y + b.y) / 2;
          const scale = (start.view.scale * Math.hypot(a.x - b.x, a.y - b.y)) / start.distance;
          const zoomed = zoomAround(start.view, scale, start.x, start.y, box);
          setView(fitView({ scale, x: zoomed.x + midX - start.x, y: zoomed.y + midY - start.y }, box));
          return;
        }

        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (Math.hypot(event.clientX - firstPress.current.x, event.clientY - firstPress.current.y) > TAP_SLOP) {
          firstPress.current.moved = true;
        }
        if (start.view.scale > 1) {
          setView(fitView({ ...start.view, x: start.view.x + dx, y: start.view.y + dy }, box));
        }
      }}
      onPointerUp={(event) => {
        if (!pointers.current.delete(event.pointerId)) return;
        if (pointers.current.size > 0) {
          // One finger of a pinch lifted: carry on moving with the other one.
          beginGesturePart(view);
          return;
        }
        gesture.current = null;
        setDragging(false);
        if (view.scale < 1.05) setView(UNZOOMED);

        const press = firstPress.current;
        const distance = event.clientX - press.x;
        if (
          event.pointerType === 'touch' &&
          !press.pinched &&
          press.startScale === 1 &&
          Math.abs(distance) >= SWIPE_DISTANCE
        ) {
          onSwipe(distance < 0 ? 1 : -1);
        }
      }}
      onPointerCancel={(event) => {
        pointers.current.delete(event.pointerId);
        if (pointers.current.size === 0) {
          gesture.current = null;
          setDragging(false);
        }
      }}
      onClick={() => {
        // Only a plain tap on an unzoomed photo closes; drags, pinches and zoomed taps do not.
        if (!firstPress.current.moved && firstPress.current.startScale === 1 && view.scale === 1) onTap();
      }}
    >
      <div
        className="absolute inset-0 flex items-center justify-center px-3 py-16 sm:px-20"
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
      >
        <div className="relative h-full max-h-[1000px] w-full max-w-6xl">
          <Image
            src={photo.src}
            alt={photo.alt}
            fill
            quality={90}
            // the photo can be zoomed in, so fetch it at its full size
            sizes="1600px"
            draggable={false}
            className="object-contain"
          />
        </div>
      </div>
      {view.scale === 1 && (
        <p className="pointer-events-none absolute inset-x-0 bottom-5 text-center text-sm text-white/60">
          <span className="pointer-coarse:hidden">마우스 휠로 확대할 수 있어요</span>
          <span className="hidden pointer-coarse:inline">두 손가락으로 벌리면 확대돼요</span>
        </p>
      )}
    </div>
  );
}

function PhotoViewer({
  gallery,
  open,
  onOpenChange,
  onShowIndex,
}: {
  gallery: Gallery | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onShowIndex: (index: number) => void;
}) {
  const count = gallery?.photos.length ?? 0;
  const index = gallery?.index ?? 0;
  const photo = gallery?.photos[index];

  const step = (by: number) => {
    if (count > 1) onShowIndex((index + by + count) % count);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[100] bg-[#15131f]/95 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup
          className="fixed inset-0 z-[100] outline-none transition duration-200 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0"
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight') step(1);
            if (event.key === 'ArrowLeft') step(-1);
          }}
        >
          {gallery && photo && (
            <>
              <Dialog.Title className="sr-only">{gallery.caption ?? photo.alt}</Dialog.Title>
              {/* keyed by photo, so changing photo starts unzoomed */}
              <ZoomStage
                key={photo.src}
                photo={photo}
                onTap={() => onOpenChange(false)}
                onSwipe={(direction) => step(direction)}
              />
              {(gallery.caption || count > 1) && (
                // Top left, beside the close button, so it stays put whatever the photo's shape.
                <p className="pointer-events-none absolute top-3 right-20 left-4 flex h-12 items-center gap-2 text-base font-bold text-white">
                  <span className="truncate">{gallery.caption}</span>
                  {count > 1 && <span className="shrink-0 font-medium text-white/70">{`${index + 1} / ${count}`}</span>}
                </p>
              )}
            </>
          )}

          <Dialog.Close
            aria-label="닫기"
            className="absolute top-3 right-3 flex size-12 items-center justify-center rounded-full bg-white text-neutral-900 shadow-lg"
          >
            <XIcon className="size-6" />
          </Dialog.Close>

          {count > 1 && (
            <>
              <button
                type="button"
                aria-label="이전 사진"
                className="absolute top-1/2 left-2 flex size-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-neutral-900 shadow-lg sm:left-5"
                onClick={() => step(-1)}
              >
                <ChevronLeftIcon className="size-6" />
              </button>
              <button
                type="button"
                aria-label="다음 사진"
                className="absolute top-1/2 right-2 flex size-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-neutral-900 shadow-lg sm:right-5"
                onClick={() => step(1)}
              >
                <ChevronRightIcon className="size-6" />
              </button>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
