import { describe, expect, it, vi } from 'vitest';
import { Mailer } from '../../server/src/auth/mailer.ts';

const email = { to: 'asha@example.com', subject: 'Hello', text: 'A link' };
const answering = (text: string) => new Mailer('https://script.example', 's3cret', async () => new Response(text));

describe('the mailer', () => {
  it('gives the script the email and the secret', async () => {
    const post = vi.fn<typeof fetch>(async () => new Response('sent'));
    const mailer = new Mailer('https://script.example', 's3cret', post);
    await mailer.send(email);
    expect(post.mock.calls[0][0]).toBe('https://script.example');
    expect(JSON.parse(String(post.mock.calls[0][1]?.body))).toEqual({ secret: 's3cret', ...email });
    expect(mailer.isWorking()).toBe(true);
  });

  it('knows a page that Google answers with 200 is a failure, and pauses for 10 minutes', async () => {
    const mailer = answering('<html>Service invoked too many times for one day: email.</html>');
    await expect(mailer.send(email)).rejects.toThrow('not sent');
    expect(mailer.isWorking()).toBe(false);
    expect(mailer.isWorking(Date.now() + 11 * 60_000)).toBe(true);
  });

  it('never puts the secret in an error', async () => {
    const error = await answering('refused').send(email).catch(String);
    expect(error).toContain('the secret is wrong');
    expect(error).not.toContain('s3cret');
  });
});
