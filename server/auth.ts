import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "./db.js";
import { users } from "../shared/schema.js";

/** Converts any entered email into the one canonical account lookup key. */
export function normaliseEmail(rawEmail: string): string {
  return rawEmail.trim().toLowerCase();
}

export async function findUserByEmail(rawEmail: string) {
  const email = normaliseEmail(rawEmail);
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return user ?? null;
}

export async function createUser(rawEmail: string, plainPassword: string) {
  const email = normaliseEmail(rawEmail);
  const passwordHash = await bcrypt.hash(plainPassword, 10);
  const [user] = await db
    .insert(users)
    .values({ email, password_hash: passwordHash, email_reminders_enabled: false })
    .onConflictDoNothing({ target: users.email })
    .returning();
  return user ?? null;
}

export async function verifyPassword(rawEmail: string, plainPassword: string) {
  const user = await findUserByEmail(rawEmail);
  if (!user) return null;
  return (await bcrypt.compare(plainPassword, user.password_hash)) ? user : null;
}

export async function setUserPassword(userId: number, plainPassword: string) {
  const passwordHash = await bcrypt.hash(plainPassword, 10);
  await db.update(users)
    .set({ password_hash: passwordHash, updated_at: new Date() })
    .where(eq(users.id, userId));
}