/**
 * The first gate: anyone without a session is sent to /login before a page renders.
 * Pages and actions check again with requireAdmin() (lib/server/session.ts).
 */
export { auth as proxy } from "@/auth";

export const config = {
  // Everything except sign-in itself and files (anything with a dot: the logo, icons, Next.js assets).
  matcher: ["/((?!api/auth|login|_next/|.*\\..*).*)"],
};
