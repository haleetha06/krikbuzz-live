// Forgot password, and confirming an email address. Both send a one-time link by email.
import { Router, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { AccountEmailResponse, SentResponse } from '../../../shared/api.ts';
import type { LoginLimit } from '../auth/loginLimit.ts';
import type { Mailer } from '../auth/mailer.ts';
import { currentUser, userIdFrom } from '../auth/middleware.ts';
import { hashPassword } from '../auth/passwords.ts';
import type { Tokens } from '../auth/tokens.ts';
import { ChatLimit } from '../chat/chatLimit.ts';
import { addressKey } from '../clientAddress.ts';
import type { EmailLinkStore } from '../db/emailLinks.ts';
import type { UserStore } from '../db/users.ts';
import { HttpError } from '../httpError.ts';
import type { RoomHub } from '../realtime/roomHub.ts';
import { validate } from '../validate.ts';
import { emailRule, newPasswordRule } from './auth.ts';

const HOUR_MS = 60 * 60_000;
const OLD_LINK = 'This link is too old or was already used. Ask for a new one.';

const token = z.string(OLD_LINK).min(1, OLD_LINK).max(100, OLD_LINK);
const forgotSchema = z.object({ email: emailRule });
const resetSchema = z.object({ token, password: newPasswordRule });
const confirmSchema = z.object({ token });

export interface AccountEmailOptions {
  users: UserStore;
  tokens: Tokens;
  links: EmailLinkStore;
  loggedIn: RequestHandler;
  loginLimit: LoginLimit;
  roomHub: RoomHub;
  /** Left out when no email script is set up. The app then never offers these features. */
  mailer?: Mailer;
  /** Where the app lives. Never taken from the request, which anyone can write. */
  appUrl: string;
}

export function accountEmailRoutes(options: AccountEmailOptions): Router {
  const { users, tokens, links, loggedIn, loginLimit, roomHub, mailer, appUrl } = options;
  const router = Router();
  /** Stops anyone from filling one person's inbox, or using up the day's emails alone. */
  const inboxLimit = new ChatLimit(3, HOUR_MS);
  const addressLimit = new ChatLimit(10, HOUR_MS);

  function workingMailer(): Mailer {
    if (mailer?.isWorking()) return mailer;
    throw new HttpError(503, 'Emails can’t be sent right now. Try again later.');
  }

  function refuseIfTooMany(address: string): void {
    if (addressLimit.waitMs(address) === 0) return;
    throw new HttpError(429, 'Too many emails asked for. Try again in an hour.');
  }

  // What the app may offer.
  router.get('/email', async (req, res) => {
    const userId = userIdFrom(req, tokens);
    const body: AccountEmailResponse = {
      canSend: mailer?.isWorking() ?? false,
      isConfirmed: userId ? await users.isEmailConfirmed(userId) : null,
    };
    res.json(body);
  });

  router.post('/forgot', (req, res: Response<SentResponse>) => {
    const { email } = validate(forgotSchema, req.body);
    const sender = workingMailer();
    refuseIfTooMany(addressKey(req));
    // Answer before looking for the account, so neither the words nor the time give it away.
    res.status(202).json({ sent: true });
    if (inboxLimit.waitMs(email) > 0) return;
    sendResetLink(sender, email).catch((error: unknown) => console.error(error));
  });

  async function sendResetLink(sender: Mailer, email: string): Promise<void> {
    const found = await users.findByEmail(email);
    // The admin's password is one of the server's settings, so it can only change there.
    if (found?.user.role !== 'fan') return;
    const link = `${appUrl}/#reset=${await links.create(found.user.id, 'reset')}`;
    await sender.send({
      to: email,
      subject: 'Choose a new password for Krikbuzz Live',
      text: `Open this link to choose a new password. It works once, for 30 minutes.\n\n${link}\n\nIf you didn't ask for this, ignore this email. Your password stays the same.`,
    });
  }

  router.post('/reset', async (req, res) => {
    const input = validate(resetSchema, req.body);
    // Checked first, because hashing is slow and made-up links must not cost us that.
    const isValid = await links.isValid(input.token, 'reset');
    const user = isValid && (await links.resetPassword(input.token, await hashPassword(input.password)));
    if (!user) throw new HttpError(400, OLD_LINK);

    loginLimit.clear(user.email);
    roomHub.endLogins(user.id);
    res.json({ changed: true });
    if (!mailer?.isWorking()) return;
    const text = `The password of your Krikbuzz Live account was just changed, and every device was logged out.\n\nIf this wasn't you, choose a new password with "Forgot password?" at ${appUrl}`;
    mailer
      .send({ to: user.email, subject: 'Your Krikbuzz Live password was changed', text })
      .catch((error: unknown) => console.error(error));
  });

  router.post('/confirm/send', loggedIn, async (req, res: Response<SentResponse>) => {
    const { id, email } = currentUser(res);
    const sender = workingMailer();
    refuseIfTooMany(addressKey(req));
    if (inboxLimit.waitMs(email) > 0) {
      throw new HttpError(429, 'We already sent a few emails. Check your inbox and spam.');
    }
    const link = `${appUrl}/#confirm=${await links.create(id, 'confirm')}`;
    try {
      await sender.send({
        to: email,
        subject: 'Confirm your email for Krikbuzz Live',
        text: `Open this link to confirm that this is your email. It works once, for 24 hours.\n\n${link}\n\nIf you didn't sign up, ignore this email.`,
      });
    } catch (error) {
      console.error(error);
      throw new HttpError(503, 'Emails can’t be sent right now. Try again later.');
    }
    res.status(202).json({ sent: true });
  });

  router.post('/confirm', async (req, res) => {
    const input = validate(confirmSchema, req.body);
    if (!(await links.confirmEmail(input.token))) throw new HttpError(400, OLD_LINK);
    res.json({ confirmed: true });
  });

  return router;
}
