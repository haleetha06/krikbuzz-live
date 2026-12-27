import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { toast } from 'sonner';
import { isIPhone } from '../isIPhone.ts';
import { CARD_HEIGHT, CARD_WIDTH, describeCard, fileName, shareText, type WinCard } from './winCard.ts';

/** Lets the winning ball and its confetti play first, because drawing keeps the phone busy. */
const WAIT_MS = 1_000;

/** The picture of the win, and the buttons that share and save it. `card` stays the same. */
export function WinShare({ card }: { card: WinCard }) {
  const place = useRef<HTMLDivElement>(null);
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [isBig, setIsBig] = useState(false);

  // Drawn before the fan asks, because a phone opens its share menu only right after a tap.
  useEffect(() => {
    let stopped = false;
    let url = '';
    async function draw() {
      const { drawWinPicture } = await import('./winPicture.ts');
      // The team's colour comes from the style sheet, like everywhere else.
      const colour = getComputedStyle(place.current!).getPropertyValue('--team').trim();
      const blob = await drawWinPicture(card, colour, location.host);
      if (stopped) return;
      url = URL.createObjectURL(blob);
      setPicture({ file: new File([blob], fileName(card), { type: blob.type }), url });
    }
    const timer = setTimeout(() => {
      draw().catch((error: unknown) => {
        console.warn(error);
        if (!stopped) setFailed(true); // The result is still there in words.
      });
    }, WAIT_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
      URL.revokeObjectURL(url);
    };
  }, [card]);

  /** An iPhone keeps downloads away from the photos, so the first tap shows the better way. */
  function handleSave(event: MouseEvent) {
    if (isBig || !isIPhone()) return;
    event.preventDefault();
    setIsBig(true);
  }

  if (failed) return null;
  const canShare = picture && navigator.canShare?.({ files: [picture.file] });
  return (
    <div ref={place} className="win-share" data-big={isBig || undefined}>
      <button
        type="button"
        className="win-picture"
        disabled={!picture}
        aria-expanded={isBig}
        aria-label={isBig ? 'Make the win card smaller' : 'Make the win card bigger'}
        onClick={() => setIsBig(!isBig)}
      >
        {picture && <img src={picture.url} width={CARD_WIDTH} height={CARD_HEIGHT} alt="" />}
      </button>
      {picture ? (
        <div className="win-actions">
          {isBig && <p className="sr-only">{describeCard(card)}</p>}
          {canShare && (
            <button type="button" onClick={() => share(picture.file, card)}>Share</button>
          )}
          <a href={picture.url} download={picture.file.name} onClick={handleSave}>Save</a>
          {isBig && isIPhone() && <p role="status" className="save-hint">Press and hold the picture to save it to your photos.</p>}
        </div>
      ) : (
        <p className="win-actions">Making your win card…</p>
      )}
    </div>
  );
}

async function share(file: File, card: WinCard) {
  try {
    // The link goes in the text, because some apps drop the picture when they also get a link.
    await navigator.share({ files: [file], text: shareText(card, location.origin) });
  } catch (error) {
    // The fan closed the menu. That is not a problem.
    if (error instanceof DOMException && error.name === 'AbortError') return;
    toast.error('The share menu did not open. Save the card, then share it from your photos.');
  }
}
