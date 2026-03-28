import { SignJWT, jwtVerify } from 'jose';
import { config } from '../config.js';

const accessSecret = new TextEncoder().encode(config.jwtAccessSecret);
const refreshSecret = new TextEncoder().encode(config.jwtRefreshSecret);

export async function signAccessToken(userId: string): Promise<string> {
  return new SignJWT({ userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(accessSecret);
}

export async function signRefreshToken(userId: string): Promise<string> {
  return new SignJWT({ userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(refreshSecret);
}

export async function verifyAccessToken(token: string): Promise<{ userId: string }> {
  const { payload } = await jwtVerify(token, accessSecret);
  if (typeof payload.userId !== 'string') {
    throw new Error('Invalid token payload');
  }
  return { userId: payload.userId };
}

export async function verifyRefreshToken(token: string): Promise<{ userId: string }> {
  const { payload } = await jwtVerify(token, refreshSecret);
  if (typeof payload.userId !== 'string') {
    throw new Error('Invalid token payload');
  }
  return { userId: payload.userId };
}
