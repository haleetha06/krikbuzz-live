import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AuthResponse } from '../../../shared/api.ts';
import { ApiError, callApi, errorText } from '../api.ts';
import { TeamButtons } from '../team/TeamPicker.tsx';

interface Props {
  onDone(auth: AuthResponse): void;
  onClose(): void;
}

/** Sign up and log in. The server checks every field, and its messages appear beside them. */
export function AuthDialog({ onDone, onClose }: Props) {
  const [isSigningUp, setIsSigningUp] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  // The browser's own dialog keeps the keyboard inside it and closes on Escape.
  useEffect(() => dialog.current?.showModal(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setIsSending(true);
    setError(null);
    try {
      const path = isSigningUp ? '/api/auth/signup' : '/api/auth/login';
      onDone(await callApi<AuthResponse>(path, { body: values }));
      dialog.current?.close();
    } catch (problem) {
      setError(problem);
      setIsSending(false);
    }
  }

  const fields = error instanceof ApiError ? error.fields : {};
  const hasFieldErrors = Object.keys(fields).length > 0;
  const title = isSigningUp ? 'Sign up' : 'Log in';

  return (
    <dialog ref={dialog} className="auth" aria-labelledby="auth-title" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <h2 id="auth-title">{title}</h2>
        <p>Predict overs, join the chat and ask about the match.</p>

        {isSigningUp && (
          <Field name="name" label="Your name" autoComplete="nickname" error={fields.name} />
        )}
        <Field name="email" label="Email" type="email" autoComplete="email" error={fields.email} />
        <Field
          name="password"
          label="Password"
          type="password"
          autoComplete={isSigningUp ? 'new-password' : 'current-password'}
          error={fields.password}
        />

        {isSigningUp && (
          <div className="field">
            <p>Your team (optional)</p>
            <TeamButtons />
          </div>
        )}

        {error !== null && !hasFieldErrors && (
          <p className="problem" role="alert">{errorText(error)}</p>
        )}

        <button type="submit" className="main-button" disabled={isSending}>
          {isSending ? 'One moment…' : title}
        </button>
        <div className="choices">
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setIsSigningUp(!isSigningUp);
              setError(null);
            }}
          >
            {isSigningUp ? 'I have an account' : 'Create an account'}
          </button>
          <button type="button" className="text-button" onClick={() => dialog.current?.close()}>
            Not now
          </button>
        </div>
      </form>
    </dialog>
  );
}

interface FieldProps {
  name: string;
  label: string;
  type?: string;
  autoComplete: string;
  error?: string;
}

function Field({ name, label, type = 'text', autoComplete, error }: FieldProps) {
  const errorId = `${name}-error`;
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
      />
      {error && <p id={errorId} className="problem" role="alert">{error}</p>}
    </div>
  );
}
