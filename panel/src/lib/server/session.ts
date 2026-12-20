import "server-only";

import { io } from "next/cache";
import { redirect } from "next/navigation";
import { cache } from "react";

import { auth, isAllowedGithub } from "@/auth";

import { devLoginEnabled } from "./env";

export interface Admin {
  name: string;
  login: string | null;
  image: string | null;
}

/**
 * The sign-in cookie, read fresh for each request. `io()` comes first because Auth.js draws
 * random values while reading it, and those must never be baked into a prerendered page.
 */
export async function currentSession() {
  await io();
  return auth();
}

/** The signed-in admin, or null. For route handlers, which answer 401 instead of redirecting. */
export const currentAdmin = cache(async (): Promise<Admin | null> => {
  const session = await currentSession();
  const user = session?.user;
  const allowed =
    !!user &&
    ((user.provider === "dev" && devLoginEnabled) || (user.provider === "github" && isAllowedGithub(user.githubId, user.login)));
  if (!user || !allowed) return null;
  return { name: user.name ?? user.login ?? "ادمین", login: user.login ?? null, image: user.image ?? null };
});

/**
 * The signed-in admin, or a redirect to /login. Every page and every action calls this
 * first (proxy.ts is only the first gate). The allow list is checked again on each request,
 * so removing someone from PANEL_ADMINS locks them out at once, not when their cookie expires.
 */
export const requireAdmin = cache(async (): Promise<Admin> => {
  const admin = await currentAdmin();
  if (!admin) redirect("/login");
  return admin;
});
