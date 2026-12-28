import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { jwt } from "better-auth/plugins";
import { env, isProd } from "../config/env.js";
import { getMongoClient } from "../config/db.js";

const googleEnabled = Boolean(env.googleClientId && env.googleClientSecret);

/**
 * Better Auth instance (MongoDB adapter).
 * Role safety: `role` and `status` are server-controlled (input:false).
 * Public sign-ups therefore always land as CUSTOMER/ACTIVE. Admin promotes
 * operators / creates the first admin by updating the user document directly
 * on the server (see helpers.updateAuthUser), never from the client.
 */
export const auth = betterAuth({
  appName: "EcoCycle",
  secret: env.authSecret,
  // In the recommended proxied production setup BETTER_AUTH_URL is the frontend URL
  // (auth cookies are first-party there). Fall back to client URL, then localhost backend.
  baseURL:
    env.authUrl || env.clientUrl || `http://localhost:${env.port}`,
  trustedOrigins: env.trustedOrigins,
  database: mongodbAdapter(getMongoClient().db(env.mongoDbName)),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
    maxPasswordLength: 128,
    requireEmailVerification: false,
  },
  ...(googleEnabled
    ? {
        socialProviders: {
          google: {
            clientId: env.googleClientId,
            clientSecret: env.googleClientSecret,
            accessType: "offline",
            prompt: "select_account consent",
          },
        },
      }
    : {}),
  user: {
    additionalFields: {
      phone: { type: "string", required: false, input: true },
      role: {
        type: "string",
        required: false,
        input: false,
        defaultValue: "CUSTOMER",
      },
      status: {
        type: "string",
        required: false,
        input: false,
        defaultValue: "ACTIVE",
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh daily
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  advanced: {
    useSecureCookies: isProd,
    ...(env.cookieDomain
      ? { crossSubDomainCookies: { enabled: true, domain: env.cookieDomain } }
      : {}),
    // Production: auth is proxied same-origin by the frontend (first-party cookies).
    // Direct cross-origin calls also work because browsers send None+Secure cookies over HTTPS.
    defaultCookieAttributes: isProd
      ? { sameSite: "none" as const, secure: true, httpOnly: true }
      : { sameSite: "lax" as const, secure: false, httpOnly: true },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          // Force safe defaults for anything created via public/OAuth flows.
          return {
            data: {
              ...(user as Record<string, unknown>),
              role: (user as Record<string, unknown>).role === "ADMIN" ? "ADMIN" : "CUSTOMER",
              status: "ACTIVE",
            },
          } as never;
        },
      },
    },
  },
  plugins: [jwt()],
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
  },
});
