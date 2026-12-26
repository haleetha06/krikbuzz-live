import type { Delivery } from '../../../shared/messages.ts';
import { markerFor } from './scorecard.ts';

/** A ball as a scorer writes it: a dot, the runs, W for a wicket, wd for a wide. */
export function BallMarker({ ball }: { ball: Delivery }) {
  const { text, tone, label } = markerFor(ball);
  return (
    <span className={`marker ${tone}`}>
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
