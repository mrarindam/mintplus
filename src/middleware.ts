import { NextResponse, type NextRequest } from "next/server";
import {
  isAuthConfigured,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/session";

const PUBLIC_PAGE_PATHS = new Set(["/login"]);
const PUBLIC_API_PREFIXES = [
  "/api/auth/login",
  "/api/auth/logout",
  "/api/cron/dispatch", // Protected by its own CRON_SECRET check inside the route
  "/api/calendar/", // Protected by its own 128-bit cryptographic feed token
];

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PAGE_PATHS.has(pathname)) return true;
  return PUBLIC_API_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Always allow static assets & Next.js internals
  if (
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    pathname === "/icon.png" ||
    pathname === "/logo.png" ||
    pathname === "/manifest.webmanifest"
  ) {
    return NextResponse.next();
  }

  const cookieToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = isAuthConfigured()
    ? await verifySessionToken(cookieToken)
    : null;

  // Redirect already-authenticated owner away from /login straight to dashboard
  if (pathname === "/login") {
    if (session) {
      return NextResponse.redirect(new URL("/", request.url));
    }
    return NextResponse.next();
  }

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  // FAIL-CLOSED: Block all unauthenticated requests (including if env vars aren't set yet)
  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Unauthorized. Sign in required." },
        {
          status: 401,
          headers: { "Cache-Control": "no-store" },
        }
      );
    }

    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/") {
      loginUrl.searchParams.set("next", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png|logo.png|manifest.webmanifest).*)",
  ],
};
