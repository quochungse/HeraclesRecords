import type { CorosMcpRegion } from "./types";

// COROS runs one MCP deployment per account region, and each hands sign-in to
// that region's open platform (openus/openeu/opencn.coros.com). mcp.coros.com
// publishes the US deployment's metadata, so it counts as US. Node-free: the
// MCP servers panel reads these too. From upstream CorosLink (issue #128).
const COROS_MCP_URLS: Record<CorosMcpRegion, string> = {
  us: "https://mcpus.coros.com/mcp",
  eu: "https://mcpeu.coros.com/mcp",
  cn: "https://mcpcn.coros.com/mcp"
};

export const COROS_MCP_REGION_LABELS: Record<CorosMcpRegion, string> = {
  us: "United States",
  eu: "Europe",
  cn: "Mainland China"
};

const COROS_MCP_HOST = /^mcp(us|eu|cn)?\.coros\.com$/;
const COROS_SIGN_IN_HOST = /^open(?:us|eu|cn)?\.coros\.com$/;

/** The account region a COROS MCP endpoint serves, or null for any other server. */
export function corosMcpRegion(url: string): CorosMcpRegion | null {
  const parsed = parseHttpsUrl(url);
  const match = parsed ? COROS_MCP_HOST.exec(parsed.hostname) : null;
  if (!match) return null;
  return (match[1] as CorosMcpRegion | undefined) ?? "us";
}

export function isCorosMcpUrl(url: string): boolean {
  return corosMcpRegion(url) !== null;
}

export function corosMcpUrl(region: CorosMcpRegion): string {
  return COROS_MCP_URLS[region];
}

/** COROS's OAuth sign-in form, where a known account email can be filled in. */
export function isCorosSignInPage(url: string): boolean {
  const parsed = parseHttpsUrl(url);
  return Boolean(
    parsed &&
      COROS_SIGN_IN_HOST.test(parsed.hostname) &&
      parsed.pathname === "/oauth2/authorize"
  );
}

/**
 * Fills the sign-in form. With the email alone it leaves a form that already
 * holds one and focuses the password. With the password too — the athlete has
 * just signed in with both — it replaces whatever account the page remembered.
 * The input events let the page re-check its "Authorize" button; the terms and
 * the button itself are the athlete's to press, so a short window scrolls to them.
 */
export function corosSignInScript(email: string, password?: string): string {
  return `(() => {
  const known = ${password ? JSON.stringify(password) : "null"};
  const email = document.getElementById("txt_userName");
  const password = document.getElementById("psw_password");
  const fill = (field, value) => {
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };
  if (!(email instanceof HTMLInputElement)) return;
  if (known === null && email.value.trim()) return;
  fill(email, ${JSON.stringify(email)});
  if (!(password instanceof HTMLInputElement)) return;
  if (known === null) return password.focus();
  fill(password, known);
  document.getElementById("loginSubmit")?.scrollIntoView({ block: "nearest" });
})();`;
}

function parseHttpsUrl(value: string): URL | null {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed : null;
  } catch {
    return null;
  }
}
