import { NextResponse, type NextRequest } from "next/server";

const same = (a: string, b: string) => {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++)
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1));
  return diff === 0;
};

/** Asks for APP_PASSWORD when it is set. Any user name works. */
export function proxy(request: NextRequest) {
  const password = process.env.APP_PASSWORD?.trim();
  if (!password) return NextResponse.next();
  const [kind, code] = (request.headers.get("authorization") ?? "").split(" ");
  if (kind === "Basic" && code) {
    const given = Buffer.from(code, "base64").toString("utf8");
    if (same(given.slice(given.indexOf(":") + 1), password))
      return NextResponse.next();
  }
  return new NextResponse("Password needed.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Find It", charset="UTF-8"' },
  });
}

export const config = {
  matcher: "/((?!_next/static|_next/image|favicon.ico).*)",
};
