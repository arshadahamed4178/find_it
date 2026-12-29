import "server-only";

export function fail(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

/** Reads required settings, or names the ones still empty in .env.local. */
export function readEnv<K extends string>(...names: K[]) {
  const values = {} as Record<K, string>;
  const missing: K[] = [];
  for (const name of names) {
    values[name] = process.env[name]?.trim() ?? "";
    if (!values[name]) missing.push(name);
  }
  return {
    values,
    problem: missing.length
      ? `Add ${missing.join(", ")} to .env.local, then try again.`
      : null,
  };
}
