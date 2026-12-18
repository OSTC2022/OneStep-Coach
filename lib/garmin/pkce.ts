import 'server-only'

import { createHash, randomBytes } from 'crypto'

function base64Url(buffer: Buffer): string {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

export function createGarminCodeVerifier(): string {
  return base64Url(randomBytes(32))
}

export function createGarminCodeChallenge(verifier: string): string {
  return base64Url(createHash('sha256').update(verifier).digest())
}

export function createGarminOAuthState(): string {
  return base64Url(randomBytes(24))
}
