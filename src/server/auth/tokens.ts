import "server-only";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { authTokens } from "@/server/db/schema";
import { randomToken, sha256 } from "./crypto";

type Kind = "email_verification" | "password_reset";
const TTL: Record<Kind, number> = {
  email_verification: 48 * 60 * 60 * 1000,
  password_reset: 60 * 60 * 1000,
};

/** Issues a single-use token. Only its hash is stored. Older unused tokens of the same kind are invalidated. */
export async function issueToken(userId: string, kind: Kind): Promise<string> {
  const token = randomToken();
  await db()
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(authTokens.userId, userId), eq(authTokens.kind, kind), isNull(authTokens.usedAt)));
  await db()
    .insert(authTokens)
    .values({ userId, kind, tokenHash: sha256(token), expiresAt: new Date(Date.now() + TTL[kind]) });
  return token;
}

/** Atomically consumes a token, returning its user id if it was valid. */
export async function consumeToken(token: string, kind: Kind): Promise<string | null> {
  if (!token || token.length > 100) return null;
  const [row] = await db()
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(authTokens.tokenHash, sha256(token)),
        eq(authTokens.kind, kind),
        isNull(authTokens.usedAt),
        gt(authTokens.expiresAt, new Date()),
      ),
    )
    .returning({ userId: authTokens.userId });
  return row?.userId ?? null;
}
