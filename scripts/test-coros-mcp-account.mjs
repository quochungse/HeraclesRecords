import assert from "node:assert/strict";
import { createRequire } from "node:module";

// Connecting COROS MCP with the account the app already knows, through the
// real connection manager: the email reaches COROS sign-in, and the built-in
// server follows the account's region until it is authorized. Then the page
// opened right after a COROS login, filled in with that login. Electron,
// storage, the registry, and the MCP SDK are stubbed.
const require = createRequire(import.meta.url);
const stub = (id, exports) => { require.cache[require.resolve(id)] = { exports }; };

const US = "https://mcpus.coros.com/mcp";
const EU = "https://mcpeu.coros.com/mcp";
const settings = new Map();
const servers = new Map();
const connections = [];
let gate;
// Set while a test expects COROS's page: the server then asks for authorization.
let signInPage;

function register(id, url, builtin = false) {
  servers.set(id, {
    id, name: id, url, builtin, enabled: true,
    authType: "oauth", transport: "streamable-http"
  });
}

const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (value) => Buffer.from(value),
  decryptString: (value) => value.toString()
};
stub("electron", {
  app: { getVersion: () => "test" },
  safeStorage,
  BrowserWindow: class {
    constructor(options) {
      this.shown = options.show !== false;
      if (!signInPage) assert.fail("No sign-in window expected");
      signInPage.windows.push(this);
      this.handlers = {};
      this.scripts = [];
      this.webContents = {
        on: (event, handler) => { this.handlers[event] = handler; },
        setWindowOpenHandler() {},
        getURL: () => this.url,
        executeJavaScript: async (script) => { this.scripts.push(script); }
      };
    }
    on(event, handler) { this.handlers[event] = handler; }
    isDestroyed() { return false; }
    show() { this.shown = true; }
    close() { this.handlers.closed?.(); }
    async loadURL(url) { this.url = url; signInPage.opened(this); }
    /** What the page was filled with, the injected close button aside. */
    fills() { return this.scripts.filter((script) => script.includes("txt_userName")); }
  },
  screen: {
    getPrimaryDisplay: () => ({ workAreaSize: { width: 1440, height: 875 } }),
    getDisplayMatching: () => ({ workArea: { x: 0, y: 25, width: 1440, height: 875 } })
  },
  shell: {}
});
stub("../dist-electron/database.js", {
  getSetting: (key) => settings.get(key),
  setSetting: (key, value) => settings.set(key, value),
  deleteSettings: (keys) => keys.forEach((key) => settings.delete(key))
});
stub("../dist-electron/mcpServersStore.js", {
  getMcpServer: (id) => servers.get(id),
  listMcpServers: () => [...servers.values()],
  getMcpBearer: () => undefined,
  mcpSecretKey: (id, key) => `mcp.${id}.${key}`,
  updateMcpServer: (id, changes) => Object.assign(servers.get(id), changes)
});
stub("@modelcontextprotocol/sdk/client/index.js", { Client: class {
  async connect(transport) {
    await gate;
    const { authProvider } = transport.options;
    if (signInPage && !authProvider.tokens()) {
      if (authProvider.interactive) {
        signInPage.provider = authProvider;
        authProvider.state();
        authProvider.redirectToAuthorization(new URL(signInPage.url));
      }
      throw new UnauthorizedError();
    }
    connections.push({
      url: transport.url.toString(),
      loginHint: transport.options.authProvider?.config.loginHint
    });
  }
  setNotificationHandler() {}
  async listTools() { return { tools: [] }; }
  async close() { this.onclose?.(); }
} });
stub("@modelcontextprotocol/sdk/client/streamableHttp.js", {
  StreamableHTTPClientTransport: class {
    constructor(url, options) { this.url = url; this.options = options; }
    async finishAuth(code) {
      this.options.authProvider.saveTokens({ access_token: code, token_type: "Bearer" });
    }
  }
});

const { UnauthorizedError } = require("@modelcontextprotocol/sdk/client/auth.js");
const manager = require("../dist-electron/mcpClientManager.js");
const handoff = require("../dist-electron/corosSignInHandoff.js");
const coros = require("../dist-electron/corosMcpService.js");

async function connect(id, interactive = true) {
  connections.length = 0;
  await coros.connectMcpServerWithCorosAccount(id, interactive, null);
  assert.equal(connections.length, 1);
  const [connection] = connections;
  await manager.disconnectMcpServer(id, { clearAuthorization: false });
  return connection;
}

register("coros", US, true);
register("coros-eu", EU);
register("strava", "https://mcp.strava.com/mcp");

// Without a COROS account, connecting behaves as before.
assert.deepEqual(await connect("coros"), { url: US, loginHint: undefined });

// A European account moves the unauthorized built-in server and drops the
// client registration made with the US authorization server.
coros.setCorosMcpAccountSource(() => ({ email: "runner@example.com", region: "eu" }));
settings.set("corosMcp.clientInfo", JSON.stringify({ client_id: "us-registration" }));
assert.deepEqual(await connect("coros"), { url: EU, loginHint: "runner@example.com" });
assert.equal(servers.get("coros").url, EU);
assert.equal(settings.get("corosMcp.clientInfo"), undefined);

// An authorized server keeps its endpoint, whatever the account region.
servers.get("coros").url = US;
settings.set("corosMcp.resourceUrl", US);
settings.set("corosMcp.tokens", Buffer.from(JSON.stringify({
  access_token: "a", refresh_token: "r", token_type: "Bearer"
})).toString("base64"));
assert.deepEqual(await connect("coros"), { url: US, loginHint: "runner@example.com" });
assert.equal(servers.get("coros").url, US);
assert.ok(settings.get("corosMcp.tokens"), "Authorization survives");
settings.delete("corosMcp.tokens");

// Added COROS servers keep the endpoint the user chose but get the email.
coros.setCorosMcpAccountSource(() => ({ email: "runner@example.com", region: "us" }));
assert.deepEqual(await connect("coros-eu"), { url: EU, loginHint: "runner@example.com" });
assert.equal(servers.get("coros-eu").url, EU);

// Other servers never see the COROS account.
assert.deepEqual(await connect("strava"), {
  url: "https://mcp.strava.com/mcp",
  loginHint: undefined
});

// Silent reconnects open no sign-in, so they neither move nor prefill.
coros.setCorosMcpAccountSource(() => ({ email: "runner@example.com", region: "eu" }));
assert.deepEqual(await connect("coros", false), { url: US, loginHint: undefined });

// A connection already underway keeps its endpoint.
let release;
gate = new Promise((resolve) => { release = resolve; });
const first = manager.connectMcpServer("coros", true, null);
const second = coros.connectMcpServerWithCorosAccount("coros", true, null);
release();
await Promise.all([first, second]);
gate = undefined;
assert.deepEqual(connections.at(-1), { url: US, loginHint: undefined });
assert.equal(servers.get("coros").url, US);
await manager.disconnectMcpServer("coros", { clearAuthorization: false });

// An unreadable account only loses the convenience.
coros.setCorosMcpAccountSource(() => { throw new Error("Secure storage locked"); });
assert.deepEqual(await connect("coros"), { url: US, loginHint: undefined });

// ----- right after a COROS login -----

const AUTHORIZE = "https://openeu.coros.com/oauth2/authorize?client_id=x";
const PASSWORD = "test-password";
function expectPage(opened, url = AUTHORIZE) {
  signInPage = { url, opened, windows: [], provider: undefined };
  return signInPage;
}
async function resetCoros() {
  signInPage = undefined;
  await manager.disconnectMcpServer("coros");
  servers.get("coros").enabled = true;
}
const signedInAs = (userId, more = {}) =>
  coros.setCorosMcpAccountSource(() => ({ region: "eu", userId, ...more }));
signedInAs("1001");

// The page opens filled in with the login, on the account's region, and the
// server is connected once the athlete authorizes it.
await resetCoros();
assert.equal(coros.getCorosMcpStatus().asksAfterSignIn, true, "the sign-in form says what follows");
let page = expectPage(async (window) => {
  assert.equal(window.shown, false, "No empty window over the app");
  window.handlers["dom-ready"]();
  assert.equal(window.shown, true);
  // COROS shows its form again when it refuses it: not filled a second time.
  window.handlers["dom-ready"]();
  const state = signInPage.provider.state();
  await fetch(`http://127.0.0.1:1456/coros-mcp/callback?code=granted&state=${state}`);
});
handoff.holdCorosSignIn(" runner@example.com ", PASSWORD);
assert.equal(await coros.connectCorosMcpAfterSignIn(null), true);
assert.equal(servers.get("coros").url, EU);
assert.equal(page.windows.length, 1);
assert.equal(settings.get("corosMcp.account"), "1001");
assert.equal(coros.getCorosMcpStatus().asksAfterSignIn, false);
const [filled, again] = page.windows[0].fills();
assert.ok(filled.includes('"runner@example.com"') && filled.includes(`"${PASSWORD}"`));
assert.ok(!again.includes(PASSWORD), "The password is filled in once");
assert.equal(page.provider.config.loginPassword, undefined, "A connected server keeps no password");
assert.equal(handoff.takeCorosSignIn(), undefined, "The login is handed over once");
assert.ok(![...settings.values()].some((value) => String(value).includes(PASSWORD)));

// Already connected, or authorized: nothing opens, and the login is let go.
page = expectPage(() => assert.fail("Nothing to authorize"));
handoff.holdCorosSignIn("runner@example.com", PASSWORD);
assert.equal(await coros.connectCorosMcpAfterSignIn(null), false);
assert.equal(handoff.takeCorosSignIn(), undefined);

// Turned off by the athlete: it stays off.
await resetCoros();
servers.get("coros").enabled = false;
expectPage(() => assert.fail("The server is turned off"));
handoff.holdCorosSignIn("runner@example.com", PASSWORD);
assert.equal(await coros.connectCorosMcpAfterSignIn(null), false);
assert.equal(servers.get("coros").enabled, false);
assert.equal(handoff.takeCorosSignIn(), undefined);

// Closing the page skips it without an error.
await resetCoros();
page = expectPage((window) => window.close());
handoff.holdCorosSignIn("runner@example.com", PASSWORD);
assert.equal(await coros.connectCorosMcpAfterSignIn(null), false);
assert.equal(page.provider.config.loginPassword, undefined);

// ...and is remembered: the same account is not asked at its next sign-in,
// another one is, and so is the first once it has signed out.
assert.equal(coros.getCorosMcpStatus().asksAfterSignIn, false);
page = expectPage(() => assert.fail("Skipped by this account"));
handoff.holdCorosSignIn("runner@example.com", PASSWORD);
assert.equal(await coros.connectCorosMcpAfterSignIn(null), false);
signedInAs("2002");
page = expectPage((window) => window.close());
handoff.holdCorosSignIn("other@example.com", PASSWORD);
await coros.connectCorosMcpAfterSignIn(null);
assert.equal(page.windows.length, 1);
await coros.releaseCorosMcp();
assert.equal(coros.getCorosMcpStatus().asksAfterSignIn, true);

// Disconnecting it in Settings counts as skipping too.
signedInAs("1001");
coros.skipCorosMcpAfterSignIn();
page = expectPage(() => assert.fail("Disconnected by this account"));
handoff.holdCorosSignIn("runner@example.com", PASSWORD);
assert.equal(await coros.connectCorosMcpAfterSignIn(null), false);
await coros.releaseCorosMcp();

// A page that never arrives is said, not left empty over the app, and is no skip.
page = expectPage((window) => {
  window.handlers["did-fail-load"]({}, -3, "", "", true);
  window.handlers["did-fail-load"]({}, -105, "", "", false);
  assert.ok(signInPage.provider.settleCode, "A redirect or a missing image is not a failure");
  window.handlers["did-fail-load"]({}, -105, "", "", true);
});
handoff.holdCorosSignIn("runner@example.com", PASSWORD);
await assert.rejects(coros.connectCorosMcpAfterSignIn(null), /sign-in page did not load/);
assert.equal(page.windows[0].shown, false);
assert.equal(coros.getCorosMcpStatus().asksAfterSignIn, true);

// Signing out before the page opened leaves nothing to open.
page = expectPage(() => assert.fail("Signed out meanwhile"));
gate = new Promise((resolve) => { release = resolve; });
handoff.holdCorosSignIn("runner@example.com", PASSWORD);
const leaving = coros.connectCorosMcpAfterSignIn(null);
await new Promise((resolve) => setImmediate(resolve));
await coros.releaseCorosMcp();
release();
assert.equal(await leaving, false);
gate = undefined;

// A page that is not COROS's sign-in form is given nothing.
await resetCoros();
page = expectPage((window) => {
  window.handlers["dom-ready"]();
  window.close();
}, "https://openeu.coros.com.evil.example/oauth2/authorize");
handoff.holdCorosSignIn("runner@example.com", PASSWORD);
assert.equal(await coros.connectCorosMcpAfterSignIn(null), false);
assert.deepEqual(page.windows[0].fills(), []);

// Reconnecting a saved account promised that no password is needed: no page.
await coros.releaseCorosMcp();
await resetCoros();
signedInAs("1001", { email: "saved@example.com" });
page = expectPage(() => assert.fail("A saved account has no password to fill in"));
assert.equal(await coros.connectCorosMcpAfterSignIn(null), false);

// Connecting from Settings then fills in the email alone.
page = expectPage((window) => {
  window.handlers["dom-ready"]();
  window.close();
});
await assert.rejects(coros.connectCorosMcp(null), /window was closed/);
assert.equal(page.windows[0].fills().length, 1);
assert.ok(page.windows[0].fills()[0].includes('"saved@example.com"'));
assert.ok(page.windows[0].fills()[0].includes("const known = null"));

// ----- whose authorization it is -----

const authorize = () => settings.set("corosMcp.tokens", Buffer.from(JSON.stringify({
  access_token: "a", token_type: "Bearer"
})).toString("base64"));
await coros.releaseCorosMcp();

// Authorized before owners were recorded: taken as the signed-in account's.
authorize();
assert.equal(await coros.matchCorosMcpToAccount(), false);
assert.equal(settings.get("corosMcp.account"), "1001");
assert.equal(await coros.matchCorosMcpToAccount(), false, "The same account keeps it");
// Nobody signed in: nothing to compare with.
signedInAs(undefined);
assert.equal(await coros.matchCorosMcpToAccount(), false);
assert.ok(settings.get("corosMcp.tokens"));
// Another account signs in: the first one's authorization goes.
signedInAs("2002");
assert.equal(await coros.matchCorosMcpToAccount(), true);
assert.equal(settings.get("corosMcp.tokens"), undefined);
assert.equal(settings.get("corosMcp.account"), undefined);
// Even with no authorization left, what was cached from it is the first one's.
settings.set("corosMcp.account", "1001");
assert.equal(await coros.matchCorosMcpToAccount(), true);

// A login given up is dropped.
handoff.holdCorosSignIn("runner@example.com", PASSWORD);
handoff.dropCorosSignIn();
assert.equal(handoff.takeCorosSignIn(), undefined);
await resetCoros();

// A removed COROS server stays removed.
servers.delete("coros");
await assert.rejects(coros.connectCorosMcp(null), /MCP server is no longer here/);

console.log("coros-mcp-account tests passed (region, email hint, authorized, added, silent, in-flight, after sign-in, skipped, owner)");
