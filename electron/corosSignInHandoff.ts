// The email and password of a COROS login that just went through, kept so the
// COROS MCP sign-in opened right after it need not ask for them again. COROS's
// form takes the plaintext password, which the app stores nowhere: it lives in
// this module only, until the MCP step takes it, the login is given up, or
// HOLD_MS passes (long enough for an emailed code to arrive).

export interface CorosSignIn {
  email: string;
  password: string;
}

const HOLD_MS = 10 * 60_000;

let held: CorosSignIn | undefined;
let expiry: NodeJS.Timeout | undefined;

export function holdCorosSignIn(email: string, password: string): void {
  dropCorosSignIn();
  held = { email: email.trim(), password };
  expiry = setTimeout(dropCorosSignIn, HOLD_MS);
  expiry.unref?.();
}

/** Hands the login over once; nothing is kept behind. */
export function takeCorosSignIn(): CorosSignIn | undefined {
  const signIn = held;
  dropCorosSignIn();
  return signIn;
}

export function dropCorosSignIn(): void {
  held = undefined;
  if (expiry) clearTimeout(expiry);
  expiry = undefined;
}
