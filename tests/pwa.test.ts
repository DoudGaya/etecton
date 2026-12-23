import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import manifest from "../app/manifest";

test("The install manifest has a stable app ID and real standalone icons", () => {
  const app = manifest();
  assert.equal(app.id, "/");
  assert.equal(app.start_url, "/");
  assert.equal(app.display, "standalone");
  assert.equal(app.scope, "/");
  for (const icon of app.icons || []) {
    const bytes = fs.readFileSync("public" + icon.src);
    assert.equal(bytes.subarray(1, 4).toString(), "PNG");
    const [width, height] = String(icon.sizes).split("x").map(Number);
    assert.equal(bytes.readUInt32BE(16), width);
    assert.equal(bytes.readUInt32BE(20), height);
  }
  assert.ok(
    app.icons?.some(
      (icon) => icon.sizes === "192x192" && icon.purpose === "any",
    ),
  );
  assert.ok(
    app.icons?.some(
      (icon) => icon.sizes === "512x512" && icon.purpose === "any",
    ),
  );
  assert.ok(app.icons?.some((icon) => icon.purpose === "maskable"));
});

test("The service worker supports offline startup without caching private records or forcing updates", async () => {
  const handlers = new Map<string, (event: unknown) => void>();
  const stores = new Map<string, Map<string, Response>>();
  let skips = 0;
  let offline = false;
  const key = (request: string | Request) =>
    typeof request === "string" ? request : new URL(request.url).pathname;
  const caches = {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return {
        put: async (request: string | Request, response: Response) => {
          store.set(key(request), response.clone());
        },
        match: async (request: string | Request) =>
          store.get(key(request))?.clone(),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (request: string | Request) => {
      for (const store of stores.values()) {
        const response = store.get(key(request));
        if (response) return response.clone();
      }
    },
  };
  const self = {
    addEventListener: (name: string, fn: (event: unknown) => void) =>
      handlers.set(name, fn),
    location: { origin: "https://app.example" },
    clients: { claim: async () => {} },
    skipWaiting: async () => {
      skips++;
    },
  };
  const fetch = async (request: string | Request) => {
    if (offline) throw Error("Offline");
    return new Response(
      key(request) === "/offline"
        ? '<html><script src="/_next/static/offline.js"></script></html>'
        : "response",
    );
  };
  vm.runInNewContext(fs.readFileSync("public/sw.js", "utf8"), {
    self,
    caches,
    fetch,
    URL,
    Response,
  });
  let work: Promise<unknown> | undefined;
  handlers.get("install")!({
    waitUntil: (promise: Promise<unknown>) => {
      work = promise;
    },
  });
  await work;
  assert.equal(skips, 0, "An update must wait for user approval");
  const cached = [...stores.values()].flatMap((store) => [...store.keys()]);
  assert.ok(cached.includes("/offline"));
  assert.ok(cached.includes("/_next/static/offline.js"));
  assert.ok(
    cached.every(
      (url) =>
        url === "/offline" ||
        url.startsWith("/_next/static/") ||
        url.startsWith("/app-icon-") ||
        url.startsWith("/icons/") ||
        url.startsWith("/brand/") ||
        url === "/favicon.ico" ||
        url === "/manifest.webmanifest",
    ),
  );
  for (const pathname of [
    "/api/records",
    "/api/expenses",
    "/api/system",
    "/print/expenses",
    "/verify/private",
  ]) {
    let intercepted = false;
    handlers.get("fetch")!({
      request: {
        url: "https://app.example" + pathname,
        method: "GET",
        mode: "navigate",
      },
      respondWith: () => {
        intercepted = true;
      },
    });
    assert.equal(intercepted, false, pathname);
  }
  let response: Promise<Response> | undefined;
  handlers.get("fetch")!({
    request: {
      url: "https://app.example/expenses",
      method: "GET",
      mode: "navigate",
    },
    respondWith: (promise: Promise<Response>) => {
      response = promise;
    },
  });
  await response;
  assert.ok(
    ![...stores.values()].some((store) => store.has("/expenses")),
    "Signed-in page HTML must not enter the shared app cache",
  );
  offline = true;
  handlers.get("fetch")!({
    request: {
      url: "https://app.example/expenses",
      method: "GET",
      mode: "navigate",
    },
    respondWith: (promise: Promise<Response>) => {
      response = promise;
    },
  });
  assert.equal((await response)!.status, 302);
  handlers.get("fetch")!({
    request: {
      url: "https://app.example/offline",
      method: "GET",
      mode: "navigate",
    },
    respondWith: (promise: Promise<Response>) => {
      response = promise;
    },
  });
  assert.ok((await (await response)!.text()).includes("offline.js"));
  handlers.get("message")!({ data: { type: "ACTIVATE_UPDATE" } });
  assert.equal(skips, 1);
});

test("A missing offline app script prevents an incomplete worker from installing", async () => {
  let install:
    | ((event: { waitUntil: (promise: Promise<unknown>) => void }) => void)
    | undefined;
  let work: Promise<unknown> | undefined;
  vm.runInNewContext(fs.readFileSync("public/sw.js", "utf8"), {
    self: {
      addEventListener: (name: string, handler: typeof install) => {
        if (name === "install") install = handler;
      },
    },
    caches: { open: async () => ({ put: async () => {} }) },
    fetch: async (url: string) =>
      new Response(
        url === "/offline"
          ? '<script src="/_next/static/missing.js"></script>'
          : "Unavailable",
        { status: url === "/offline" ? 200 : 503 },
      ),
    URL,
    Response,
  });
  install!({
    waitUntil: (promise) => {
      work = promise;
    },
  });
  await assert.rejects(work!, /offline app file/);
});
