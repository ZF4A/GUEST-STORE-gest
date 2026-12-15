import { SignJWT, jwtVerify } from "jose";

// The signing secret MUST come from the environment. A hard-coded fallback
// would let anyone who reads the source code forge an ADMIN token.
function getSecret(): Uint8Array {
  const raw = process.env.JWT_SECRET || process.env.APP_SECRET;
  if (!raw || raw.length < 16) {
    throw new Error(
      "JWT_SECRET is not configured (min. 16 characters). Set it in Netlify → Site settings → Environment variables.",
    );
  }
  return new TextEncoder().encode(raw);
}

export function isJwtConfigured(): boolean {
  const raw = process.env.JWT_SECRET || process.env.APP_SECRET;
  return !!raw && raw.length >= 16;
}

export type TokenPayload = {
  id: number;
  employeeId: string;
  email: string;
  role: string;
};

export async function signToken(payload: TokenPayload): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(getSecret());
}

export async function verifyToken(token: string): Promise<TokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), { clockTolerance: 60 });
    return payload as unknown as TokenPayload;
  } catch {
    return null;
  }
}
