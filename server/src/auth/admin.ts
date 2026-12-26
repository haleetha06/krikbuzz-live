import type { UserStore } from '../db/users.ts';
import { hashPassword, passwordMatches } from './passwords.ts';

/** Creates the admin account from the server's settings, or updates its password. */
export async function ensureAdmin(
  users: UserStore,
  emailSetting: string | undefined,
  password: string | undefined,
): Promise<void> {
  if (!emailSetting || !password) return console.log('No admin account is set up');
  const email = emailSetting.trim().toLowerCase();

  const existing = await users.findByEmail(email);
  if (!existing) {
    await users.create({ email, name: 'Admin', passwordHash: await hashPassword(password), role: 'admin' });
  } else if (existing.user.role !== 'admin') {
    // Someone signed up with this email first. Making them an admin would hand over control.
    console.error('ADMIN_EMAIL already belongs to a fan, so no admin was created');
  } else if (!(await passwordMatches(password, existing.passwordHash))) {
    await users.setPassword(existing.user.id, await hashPassword(password));
  }
}
