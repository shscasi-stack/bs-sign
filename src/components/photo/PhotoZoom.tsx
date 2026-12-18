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
  const touchStartX = useRef<number | null>(null);
  const swiped = useRef(false);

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
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center px-3 py-16 outline-none transition duration-200 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 sm:px-20"
          // Tapping anywhere except the buttons closes the viewer.
          onClick={() => {
            if (swiped.current) {
              swiped.current = false;
              return;
            }
            onOpenChange(false);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight') step(1);
            if (event.key === 'ArrowLeft') step(-1);
          }}
          onTouchStart={(event) => {
            touchStartX.current = event.touches.length === 1 ? event.touches[0].clientX : null;
          }}
          onTouchEnd={(event) => {
            const startX = touchStartX.current;
            touchStartX.current = null;
            if (startX === null || count < 2) return;
            const distance = event.changedTouches[0].clientX - startX;
            if (Math.abs(distance) < SWIPE_DISTANCE) return;
            swiped.current = true;
            step(distance < 0 ? 1 : -1);
          }}
        >
          {gallery && photo && (
            <>
              <Dialog.Title className="sr-only">{gallery.caption ?? photo.alt}</Dialog.Title>
              <div className="relative h-full max-h-[1000px] w-full max-w-6xl">
                <Image
                  key={photo.src}
                  src={photo.src}
                  alt={photo.alt}
                  fill
                  quality={90}
                  sizes="(min-width: 1200px) 1152px, 100vw"
                  className="object-contain"
                />
              </div>
              {(gallery.caption || count > 1) && (
                // Top left, beside the close button, so it stays put whatever the photo's shape.
                <p className="absolute top-3 right-20 left-4 flex h-12 items-center gap-2 text-base font-bold text-white">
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
                onClick={(event) => {
                  event.stopPropagation();
                  step(-1);
                }}
              >
                <ChevronLeftIcon className="size-6" />
              </button>
              <button
                type="button"
                aria-label="다음 사진"
                className="absolute top-1/2 right-2 flex size-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-neutral-900 shadow-lg sm:right-5"
                onClick={(event) => {
                  event.stopPropagation();
                  step(1);
                }}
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
