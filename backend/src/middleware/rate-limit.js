// Applique un RateLimiter (security/RateLimiter.js) à une route.
import { TooManyRequestsError } from '../domain/errors.js';

export function rateLimit(limiter, keyOf) {
  return (req, res, next) => {
    const retryAfter = limiter.hit(keyOf(req));
    if (retryAfter) {
      res.set('Retry-After', String(retryAfter));
      throw new TooManyRequestsError(retryAfter);
    }
    next();
  };
}
