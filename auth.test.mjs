import assert from "node:assert/strict";
import { spawn } from "node:child_process";
const url = "http://127.0.0.1:3212";
const server = spawn(process.execPath, ["server.mjs"], {
  env: { ...process.env, RENDER: "", DATABASE_URL: "", DB_FILE: ":memory:",
    MOHITH_PIN: "112233", PRATHIKSHA_PIN: "001122", PORT: "3212" },
  stdio: "inherit",
});
try {
  for (let i = 0; i < 150; i++) {
    try { if ((await fetch(url + "/healthz")).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  function client() {
    const cookies = new Map();
    let version;
    return async (action, body = {}, status = 200) => {
      const response = await fetch(url + "/api", {
        method: "POST",
        headers: { "Content-Type": "application/json",
          Cookie: [...cookies].map(([k,v]) => k + "=" + v).join("; ") },
        body: JSON.stringify({ version, action, ...body }),
      });
      for (const cookie of response.headers.getSetCookie()) {
        const [key, value] = cookie.split(";")[0].split("=");
        cookies.set(key, value);
      }
      const data = await response.json();
      assert.equal(response.status, status, action + " " + (data.error || ""));
      assert(!data.accounts && !JSON.stringify(data).includes('"hash":'));
      if (data.version != null) version = data.version;
      return data;
    };
  }
  async function activate(call, user, temporary, pin) {
    const start = await call("login", { user, pin: temporary });
    assert(start.setup && !start.recipes);
    await call("createAccount", {}, 403);
    await call("setup", { user, pin, confirmPin: temporary }, 400);
    return call("setup", { user, pin, confirmPin: pin });
  }
  const a = client(), b = client(), fresh = client();
  const create = { x: { name: "Test Baker" }, pin: "445566" };
  assert.equal((await fresh("read", {}, 401)).preferred, null);
  await fresh("register", {}, 403);
  await fresh("createAccount", create, 401);
  assert.equal((await activate(a,"Prathiksha","001122","222222")).isAdmin,false);
  await a("createAccount", create, 403);
  await a("logout");
  assert.equal((await b("read", {}, 401)).preferred,"Prathiksha");
  assert.equal((await activate(b,"Mohith","112233","333333")).isAdmin,true);
  assert((await b("createAccount",create)).profiles.includes("Test Baker"));
  await b("createAccount",{ ...create, x:{name:"mOhith"} },400);
  await b("createAccount",{ ...create, x:{name:"<b>"} },400);
  await b("logout");
  assert.equal((await fresh("read", {}, 401)).preferred,null);
  assert.equal((await a("read", {}, 401)).preferred,"Prathiksha");
  assert.equal((await b("read", {}, 401)).preferred,"Mohith");
  const user = await activate(fresh,"Test Baker","445566","666666");
  assert.equal(user.isAdmin,false);
  await fresh("createAccount",create,403);
  await fresh("pin",{ user:"Mohith",pin:"555555" },400);
  await fresh("logout");
  await fresh("login",{user:"Test Baker",pin:"445566"},400);
  assert.equal((await fresh("login",{user:"Test Baker",pin:"666666"})).who,"Test Baker");
  console.log("Account and network preference checks passed");
} finally {
  server.kill();
}
