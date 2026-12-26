import { isIP } from 'node:net';
import type { Request } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';

/**
 * Whose requests to count together. Render puts Cloudflare and its own proxies in front of us,
 * so req.ip can be the address of a proxy that many fans share. Cloudflare puts the
 * fan's own address in this header. Without Cloudflare, such as on a developer's computer,
 * req.ip is used. Only use this for limits, never to decide who someone is.
 */
export function addressKey(req: Request): string {
  const address = req.get('cf-connecting-ip') ?? '';
  // One home can have billions of IPv6 addresses. ipKeyGenerator counts them as one.
  return ipKeyGenerator(isIP(address) ? address : (req.ip ?? ''));
}
