import { toast } from 'sonner';
import type { AccountEmailResponse } from '../../../shared/api.ts';
import { callApi, errorText } from '../api.ts';

const SHOWN_MS = 12_000;

/** After logging in, offers to confirm the email. It is only an offer: nothing is blocked. */
export async function offerToConfirm(token: string): Promise<void> {
  const state = await callApi<AccountEmailResponse>('/api/auth/email', { token }).catch(() => null);
  if (!state?.canSend || state.isConfirmed !== false) return;
  toast('Confirm your email', {
    description: 'So we know it reaches you if you forget your password.',
    duration: SHOWN_MS,
    action: { label: 'Send link', onClick: () => void sendLink(token) },
  });
}

async function sendLink(token: string): Promise<void> {
  try {
    await callApi('/api/auth/confirm/send', { body: {}, token });
    toast('Link sent. Look in spam too.');
  } catch (error) {
    toast(errorText(error));
  }
}

/** For the fan who has just opened that link. */
export async function confirmEmail(linkToken: string): Promise<void> {
  try {
    await callApi('/api/auth/confirm', { body: { token: linkToken } });
    toast('Your email is confirmed');
  } catch (error) {
    toast(errorText(error));
  }
}
