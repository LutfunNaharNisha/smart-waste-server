import mongoose from "mongoose";
import { auth } from "../auth/auth.js";
import { connectDb, ensureMongoClient } from "../config/db.js";
import { env } from "../config/env.js";
import { findAuthUser, updateAuthUser } from "../utils/helpers.js";

/**
 * Creates (or promotes) the first ADMIN account.
 * Usage: set ADMIN_NAME / ADMIN_EMAIL / ADMIN_PASSWORD in .env, then `npm run create-admin`.
 */
async function main() {
  const name = env.adminName;
  const email = (env.adminEmail || "").toLowerCase();
  const password = env.adminPassword;
  if (!email || !password) {
    console.error("Set ADMIN_EMAIL and ADMIN_PASSWORD in .env first (see .env.example).");
    process.exit(1);
  }
  await ensureMongoClient();
  await connectDb();
  const existing = await findAuthUser(undefined, email);
  let id: string;
  if (existing) {
    id = String((existing as never as { _id: unknown })._id);
    console.log(`Account ${email} already exists — promoting it to ADMIN.`);
  } else {
    const result = await auth.api.signUpEmail({ body: { name, email, password } });
    id = String((result.user as { id: string }).id);
    console.log(`Created account ${email}.`);
  }
  await updateAuthUser(id, { role: "ADMIN", status: "ACTIVE", name });
  console.log(`Done. Sign in as ADMIN with ${email} (role is server-controlled and cannot be self-assigned from the UI).`);
  await mongoose.disconnect();
  process.exit(0);
}

main().catch((e) => {
  console.error(`Create-admin failed: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
