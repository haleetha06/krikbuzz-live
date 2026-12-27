import { useEffect, useRef, useState, type ComponentProps, type FormEvent } from 'react';
import type { AccountEmailResponse, AuthResponse } from '../../../shared/api.ts';
import { ApiError, callApi, errorText } from '../api.ts';
import { TeamButtons } from '../team/TeamPicker.tsx';

interface Props {
  /** The last log-in ran out, so say why the fan has to do it again. */
  hasExpired: boolean;
  /** From the link in a "forgot password" email. */
  resetToken: string | null;
  onDone(auth: AuthResponse): void;
  onClose(): void;
}

type View = 'log in' | 'sign up' | 'forgot' | 'reset';

const TITLES: Record<View, string> = {
  'log in': 'Log in',
  'sign up': 'Sign up',
  forgot: 'Forgot password',
  reset: 'Choose a new password',
};
const BUTTONS = { ...TITLES, forgot: 'Send me a link', reset: 'Save password' };
const PATHS: Record<View, string> = {
  'log in': '/api/auth/login',
  'sign up': '/api/auth/signup',
  forgot: '/api/auth/forgot',
  reset: '/api/auth/reset',
};
const ABOUT = 'Predict overs, join the chat and ask about the match. Your points stay with your account.';
const ABOUT_FORGOT = 'We’ll email you a link to choose a new one.';
const ABOUT_RESET = 'Every device that is logged in with the old one will be logged out.';
const RAN_OUT = 'You were logged out because your last log-in ran out. Your points are safe.';

/** Sign up, log in and choose a new password. The server checks every field, and its messages appear beside them. */
export function AuthDialog({ hasExpired, resetToken, onDone, onClose }: Props) {
  const [view, setView] = useState<View>(resetToken ? 'reset' : 'log in');
  const [text, setText] = useState(resetToken ? ABOUT_RESET : hasExpired ? RAN_OUT : ABOUT);
  /** False until the server says that it can send emails, so we never offer what won't come. */
  const [canSendEmail, setCanSendEmail] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  /** Kept here, because the name's box goes away while the fan looks at the log-in form. */
  const [name, setName] = useState('');
  const [isPasswordShown, setIsPasswordShown] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);

  // The browser's own dialog keeps the keyboard inside it and closes on Escape.
  useEffect(() => dialog.current?.showModal(), []);

  useEffect(() => {
    callApi<AccountEmailResponse>('/api/auth/email').then(
      ({ canSend }) => setCanSendEmail(canSend),
      () => undefined, // Then "Forgot password?" stays away, and the rest still works.
    );
  }, []);

  function show(next: View, says = ABOUT) {
    setView(next);
    setText(says);
    setError(null);
  }

  // After changing form, go to the first box that still needs something. The button that was
  // pressed may be gone, and a screen reader would lose its place.
  const lastView = useRef(view);
  useEffect(() => {
    if (lastView.current === view) return;
    lastView.current = view;
    const boxes = [...form.current!.querySelectorAll('input')];
    (boxes.find((box) => !box.value) ?? boxes.at(-1))?.focus();
  }, [view]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setIsSending(true);
    setIsPasswordShown(false); // So no browser saves it as ordinary text.
    setError(null);
    try {
      const answer = await callApi<unknown>(PATHS[view], {
        body: view === 'reset' ? { ...values, token: resetToken } : values,
      });
      if (view === 'forgot') {
        setText(`If ${String(values.email)} has an account, a link is on its way. It works for 30 minutes. Look in spam too.`);
      } else if (view === 'reset') {
        show('log in', 'Your new password is saved. Log in with it.');
      } else {
        onDone(answer as AuthResponse);
        return dialog.current?.close();
      }
    } catch (problem) {
      setError(problem);
    }
    setIsSending(false);
  }

  const fields = error instanceof ApiError ? error.fields : {};
  const hasFieldErrors = Object.keys(fields).length > 0;
  const status = error instanceof ApiError ? error.status : null;
  const isSigningUp = view === 'sign up';
  /** A token problem has no box to stand beside. */
  const isOldLink = view === 'reset' && status === 400 && !fields.password;

  return (
    <dialog ref={dialog} className="auth" aria-labelledby="auth-title" onClose={onClose}>
      <form ref={form} onSubmit={submit} noValidate>
        <h2 id="auth-title">{TITLES[view]}</h2>
        <p role="status">{text}</p>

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
        {view !== 'reset' && (
          <Field name="email" label="Email" type="email" autoComplete="username" error={fields.email} />
        )}
        {isSigningUp && status === 409 && (
          <p>
            Is it yours?{' '}
            <button type="button" className="text-button" onClick={() => show('log in')}>
              Log in with this email
            </button>
          </p>
        )}
        {view !== 'forgot' && (
          <Field
            name="password"
            label="Password"
            type={isPasswordShown ? 'text' : 'password'}
            autoComplete={view === 'log in' ? 'current-password' : 'new-password'}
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
        )}
        {canSendEmail && (view === 'log in' || isOldLink) && (
          <p>
            <button type="button" className="text-button" disabled={isSending} onClick={() => show('forgot', ABOUT_FORGOT)}>
              {isOldLink ? 'Send a new link' : 'Forgot password?'}
            </button>
          </p>
        )}

        {isSigningUp && (
          <div className="field">
            <p>Your team (optional)</p>
            <TeamButtons />
          </div>
        )}

        {error !== null && (!hasFieldErrors || isOldLink) && (
          <p className="problem" role="alert">{errorText(error)}</p>
        )}
        {/* The server never says whether an email has an account, so this shows either way. */}
        {view === 'log in' && status === 401 && (
          <p>
            New here?{' '}
            <button type="button" className="text-button" onClick={() => show('sign up')}>
              Sign up with this email
            </button>
          </p>
        )}

        <button type="submit" className="main-button" disabled={isSending}>
          {isSending ? 'One moment…' : BUTTONS[view]}
        </button>
        <div className="choices">
          <button type="button" className="text-button" disabled={isSending} onClick={() => show(view === 'log in' ? 'sign up' : 'log in')}>
            {view === 'log in' ? 'Create an account' : isSigningUp ? 'I have an account' : 'Back to log in'}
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
