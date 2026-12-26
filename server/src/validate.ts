import type { z } from 'zod';
import { HttpError } from './httpError.ts';

/** Returns the checked data, or answers 400 and says what is wrong with each field. */
export function validate<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;

  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    fields[issue.path.join('.') || 'body'] ??= issue.message;
  }
  throw new HttpError(400, Object.values(fields)[0], fields);
}
