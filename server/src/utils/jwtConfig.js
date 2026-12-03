/**
 * Returns the JWT signing secret.
 * Fails fast in production if JWT_SECRET is not configured.
 */
export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret && process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: JWT_SECRET environment variable must be set in production');
  }
  return secret || 'queueme_dev_jwt_secret_fallback_key';
}

/**
 * Returns the configured JWT expiration duration (default: 14d).
 */
export function getJwtExpiresIn() {
  return process.env.JWT_EXPIRES_IN || '14d';
}
