import { timingSafeEqual } from 'node:crypto';

export function deliveryAccess(header: string | undefined | null, method: string) {
  const key = process.env.DELIVERY_KEY;
  const expected = Buffer.from('Bearer ' + key);
  const given = Buffer.from(header ?? '');
  if (!key || key.length < 32 || expected.length !== given.length || !timingSafeEqual(expected, given))
    return {
      status: 401,
      headers: { 'WWW-Authenticate': 'Bearer' } as Record<string, string>,
      error: 'unauthorized'
    };
  if (!['GET', 'HEAD'].includes(method))
    return {
      status: 405,
      headers: { Allow: 'GET, HEAD' } as Record<string, string>,
      error: 'method_not_allowed'
    };
}
