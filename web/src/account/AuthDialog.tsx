import { useEffect, useRef, useState, type ComponentProps, type FormEvent } from 'react';
import type { AuthResponse } from '../../../shared/api.ts';
import { ApiError, callApi, errorText } from '../api.ts';
import { TeamButtons } from '../team/TeamPicker.tsx';

interface Props {
  /** The last log-in ran out, so say why the fan has to do it again. */
  hasExpired: boolean;
  onDone(auth: AuthResponse): void;
  onClose(): void;
}

/** Sign up and log in. The server checks every field, and its messages appear beside them. */
export function AuthDialog({ hasExpired, onDone, onClose }: Props) {
  const [isSigningUp, setIsSigningUp] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  /** Kept here, because the name's box goes away while the fan looks at the log-in form. */
  const [name, setName] = useState('');
  const [isPasswordShown, setIsPasswordShown] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);

  // The browser's own dialog keeps the keyboard inside it and closes on Escape.
  useEffect(() => dialog.current?.showModal(), []);

  function switchForm() {
    setIsSigningUp(!isSigningUp);
    setError(null);
  }

  // After changing form, go to the first box that still needs something. The button that was
  // pressed may be gone, and a screen reader would lose its place.
  const shownForm = useRef(isSigningUp);
  useEffect(() => {
    if (shownForm.current === isSigningUp) return;
    shownForm.current = isSigningUp;
    const boxes = [...form.current!.querySelectorAll('input')];
    (boxes.find((box) => !box.value) ?? boxes.at(-1))?.focus();
  }, [isSigningUp]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setIsSending(true);
    setIsPasswordShown(false); // So no browser saves it as ordinary text.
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
  const status = error instanceof ApiError ? error.status : null;
  const title = isSigningUp ? 'Sign up' : 'Log in';

  return (
    <dialog ref={dialog} className="auth" aria-labelledby="auth-title" onClose={onClose}>
      <form ref={form} onSubmit={submit} noValidate>
        <h2 id="auth-title">{title}</h2>
        <p>
          {hasExpired
            ? 'You were logged out because your last log-in ran out. Your points are safe.'
            : 'Predict overs, join the chat and ask about the match. Your points stay with your account.'}
        </p>

        {isSigningUp && (
          <Field
            name="name"
            label="Your name"
            autoComplete="nickname"
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={fields.name}
          />
        )}
        <Field name="email" label="Email" type="email" autoComplete="username" error={fields.email} />
        {isSigningUp && status === 409 && (
          <p>
            Is it yours?{' '}
            <button type="button" className="text-button" onClick={switchForm}>
              Log in with this email
            </button>
          </p>
        )}
        <Field
          name="password"
          label="Password"
          type={isPasswordShown ? 'text' : 'password'}
          autoComplete={isSigningUp ? 'new-password' : 'current-password'}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          error={fields.password}
        >
          <button
            type="button"
            className="text-button"
            // Keeps the cursor in the box, so a phone's keyboard stays open.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setIsPasswordShown(!isPasswordShown)}
          >
            {isPasswordShown ? 'Hide password' : 'Show password'}
          </button>
        </Field>

        {isSigningUp && (
          <div className="field">
            <p>Your team (optional)</p>
            <TeamButtons />
          </div>
        )}

        {error !== null && !hasFieldErrors && (
          <p className="problem" role="alert">{errorText(error)}</p>
        )}
        {/* The server never says whether an email has an account, so this shows either way. */}
        {!isSigningUp && status === 401 && (
          <p>
            New here?{' '}
            <button type="button" className="text-button" onClick={switchForm}>
              Sign up with this email
            </button>
          </p>
        )}

        <button type="submit" className="main-button" disabled={isSending}>
          {isSending ? 'One moment…' : title}
        </button>
        <div className="choices">
          <button type="button" className="text-button" disabled={isSending} onClick={switchForm}>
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

interface FieldProps extends ComponentProps<'input'> {
  name: string;
  label: string;
  error?: string;
}

/** `children` is a button that belongs to the box. */
function Field({ name, label, error, children, ...input }: FieldProps) {
  const errorId = `${name}-error`;
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input
        {...input}
        id={name}
        name={name}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
      />
      {children}
      {error && <p id={errorId} className="problem" role="alert">{error}</p>}
    </div>
  );
}
