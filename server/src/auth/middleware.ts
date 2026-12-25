import type { NextFunction, Request, Response } from 'express';
import type { User } from '../../../shared/api.ts';
import type { UserStore } from '../db/users.ts';
import { HttpError } from '../httpError.ts';
import type { Tokens } from './tokens.ts';

/** Lets a request through only with a valid token. Routes after it can call currentUser. */
export function requireUser(users: UserStore, tokens: Tokens) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    const userId = scheme.toLowerCase() === 'bearer' && token ? tokens.read(token) : null;
    // The role comes from the database every time, so a change to it works at once.
    const user = userId && (await users.findById(userId));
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
