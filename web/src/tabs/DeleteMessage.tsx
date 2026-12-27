import { useState } from 'react';

interface Props {
  /** Who wrote the message. */
  name: string;
  isAsking: boolean;
  onAsk(): void;
  onKeep(): void;
  onDelete(): Promise<void>;
}

/** Under each message, for the admin only. It asks first, because a deleted message is gone for good. */
export function DeleteMessage({ name, isAsking, onAsk, onKeep, onDelete }: Props) {
  const [isDeleting, setIsDeleting] = useState(false);

  async function confirm() {
    setIsDeleting(true);
    await onDelete();
    setIsDeleting(false); // Only seen if it failed. Otherwise the message has gone.
  }

  if (!isAsking) {
    return (
      <button type="button" className="delete" aria-label={`Delete message from ${name}`} onClick={onAsk}>
        Delete
      </button>
    );
  }
  return (
    <div className="delete-ask" role="group" aria-label="Delete this message for everyone?">
      <p>Delete for everyone?</p>
      <button type="button" disabled={isDeleting} onClick={confirm}>Delete</button>
      <button type="button" autoFocus onClick={onKeep}>Keep</button>
    </div>
  );
}
