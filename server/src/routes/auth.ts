import { Router } from 'express';
import { z } from 'zod';
import type { AuthResponse } from '../../../shared/api.ts';
import type { LoginLimit } from '../auth/loginLimit.ts';
import { hashPassword, passwordMatches } from '../auth/passwords.ts';
import type { Tokens } from '../auth/tokens.ts';
import { hasAbusiveWords } from '../chat/wordCheck.ts';
import type { UserStore } from '../db/users.ts';
import { HttpError } from '../httpError.ts';
import { validate } from '../validate.ts';

export const emailRule = z
  .string('Enter your email')
  .trim()
  .toLowerCase()
  .max(254, 'This email is too long')
  .pipe(z.email('Enter a valid email'));

export const newPasswordRule = z
  .string('Enter a password')
  .min(6, 'Use at least 6 characters')
  .max(128, 'Use at most 128 characters');

// Anything else in the request, such as a role, is dropped here.
const signupSchema = z.object({
  email: emailRule,
  password: newPasswordRule,
  name: z
    .string('Enter your name')
    .trim()
    .min(1, 'Enter your name')
    .max(50, 'Use at most 50 characters')
    // Invisible characters alone would make a nameless fan, and the database refuses a zero byte.
    .refine((name) => /[^\p{C}\p{Z}\p{M}]/u.test(name) && !/\p{Cc}/u.test(name), 'Enter your name')
    // Other fans see this name beside every chat message.
    .refine((name) => !hasAbusiveWords(name), 'Choose a different name'),
});

const loginSchema = z.object({
  email: emailRule,
  password: z.string('Enter your password').min(1, 'Enter your password').max(128, 'Wrong password'),
});

export function authRoutes(users: UserStore, tokens: Tokens, loginLimit: LoginLimit): Router {
  const router = Router();

  router.post('/signup', async (req, res) => {
    const input = validate(signupSchema, req.body);
    const user = await users.create({
      email: input.email,
      name: input.name,
      passwordHash: await hashPassword(input.password),
      role: 'fan', // Always. The only admin comes from the server's own settings.
    });
    if (!user) {
      const message = 'An account with this email already exists';
      throw new HttpError(409, message, { email: message });
    }
    const body: AuthResponse = { token: tokens.create(user.id), user };
    res.status(201).json(body);
  });

  router.post('/login', async (req, res) => {
    const input = validate(loginSchema, req.body);
    const refuseIfBlocked = () => {
      if (!loginLimit.isBlocked(input.email)) return;
      throw new HttpError(429, 'Too many wrong passwords. Try again in 15 minutes.');
    };
    refuseIfBlocked();

    const found = await users.findByEmail(input.email);
    const matches = await passwordMatches(input.password, found?.passwordHash);
    // Ask again, because many guesses sent together all pass the first check. Passwords are
    // checked one at a time, so by now the wrong ones before this one have been counted.
    refuseIfBlocked();
    if (!found || !matches) {
      loginLimit.recordWrong(input.email);
      // The same answer for both, so guessing here never shows who has an account.
      // The app offers to sign up beside it.
      throw new HttpError(401, 'Wrong email or password');
    }

    loginLimit.clear(input.email);
    const body: AuthResponse = { token: tokens.create(found.user.id, found.loginVersion), user: found.user };
    res.json(body);
  });

  return router;
}
