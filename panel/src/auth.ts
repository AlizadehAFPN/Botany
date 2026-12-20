import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import GitHub from "next-auth/providers/github";

import { allowedGithubAccounts, devLoginEnabled } from "@/lib/server/env";

declare module "next-auth" {
  interface Session {
    user: { name?: string | null; image?: string | null; login?: string; githubId?: string; provider?: string };
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    provider?: string;
    githubId?: string;
    login?: string;
  }
}

/** Whether this GitHub account may use the panel (PANEL_ADMINS: usernames or numeric ids). */
export function isAllowedGithub(id: string | undefined, login: string | undefined): boolean {
  const allowed = allowedGithubAccounts();
  return (!!id && allowed.has(id)) || (!!login && allowed.has(login.toLowerCase()));
}

/**
 * Sign-in with GitHub, only for the accounts in PANEL_ADMINS. The session is an encrypted
 * cookie (no database), valid for 14 days. On this computer, `PANEL_DEV_LOGIN=1` adds a
 * button that skips GitHub; production builds never have it.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    GitHub,
    ...(devLoginEnabled
      ? [
          Credentials({
            id: "dev",
            name: "Development",
            credentials: {},
            authorize: () => ({ id: "dev", name: "حالت توسعه" }),
          }),
        ]
      : []),
  ],
  session: { strategy: "jwt", maxAge: 14 * 24 * 60 * 60 },
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    signIn({ account, profile }) {
      if (account?.provider === "dev") return devLoginEnabled;
      if (account?.provider !== "github" || !profile) return false;
      return isAllowedGithub(profile.id == null ? undefined : String(profile.id), profile.login as string | undefined);
    },
    jwt({ token, account, profile }) {
      if (account) {
        token.provider = account.provider;
        token.githubId = profile?.id == null ? undefined : String(profile.id);
        token.login = (profile?.login as string | undefined) ?? undefined;
      }
      return token;
    },
    session({ session, token }) {
      session.user.provider = token.provider;
      session.user.githubId = token.githubId;
      session.user.login = token.login;
      return session;
    },
    /** For proxy.ts: any signed-in session may load pages; each page and action checks again. */
    authorized({ auth }) {
      return !!auth?.user;
    },
  },
});
