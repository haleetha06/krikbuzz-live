import type { NextFunction, Request, Response } from 'express';
import type { User } from '../../../shared/api.ts';
import type { UserStore } from '../db/users.ts';
import { HttpError } from '../httpError.ts';
import type { Login, Tokens } from './tokens.ts';

/** The user id in the request's token, or null when there is no valid token. */
export function userIdFrom(req: Request, tokens: Tokens): string | null {
  return loginFrom(req, tokens)?.userId ?? null;
}

function loginFrom(req: Request, tokens: Tokens): Login | null {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  return scheme.toLowerCase() === 'bearer' && token ? tokens.read(token) : null;
}

/** Lets a request through only with a valid token. Routes after it can call currentUser. */
export function requireUser(users: UserStore, tokens: Tokens) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const login = loginFrom(req, tokens);
    // The role comes from the database every time, so a change to it works at once.
    const user = login && (await users.findByLogin(login));
    if (!user) throw new HttpError(401, 'Please log in');
    res.locals.user = user;
    next();
  };
}

export function requireAdmin(_req: Request, res: Response, next: NextFunction): void {
  if (currentUser(res).role !== 'admin') throw new HttpError(403, 'Only an admin can do this');
  next();
}

export function currentUser(res: Response): User {
  return res.locals.user as User;
}
