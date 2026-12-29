// Imita as partes do Supabase que o app usa, em cima do Postgres de teste.
// Só para testes: guarda senhas em memória e não confere assinaturas de verdade.
import { createHmac, randomUUID } from "node:crypto";
import http from "node:http";
import pg from "pg";

const SECRET = "segredo-de-teste";
const db = new pg.Pool({ database: process.env.TEST_DB ?? "nossas_contas_teste" });
const users = new Map();
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const sign = (data) => createHmac("sha256", SECRET).update(data).digest("base64url");

function session(user) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const data = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, role: "authenticated", exp })}`;
  return {
    access_token: `${data}.${sign(data)}`, token_type: "bearer", expires_in: 3600, expires_at: exp,
    refresh_token: user.id, user: { id: user.id, email: user.email, aud: "authenticated", app_metadata: {}, user_metadata: {} },
  };
}
function subject(req) {
  const [head, body, signature] = (req.headers.authorization ?? "").replace("Bearer ", "").split(".");
  return body && sign(`${head}.${body}`) === signature ? JSON.parse(Buffer.from(body, "base64url")).sub : null;
}

async function rpc(name, args, userId) {
  const client = await db.connect();
  try {
    const { rows: [fn] } = await client.query(
      `select proargnames as names, proargtypes::regtype[]::text[] as types from pg_proc
       where proname = $1 and pronamespace = 'public'::regnamespace`, [name]);
    if (!fn) throw Object.assign(new Error("função não existe"), { code: "PGRST202" });
    const type = (key) => fn.types[fn.names.indexOf(key)];
    const keys = Object.keys(args);
    const values = keys.map((key) => (type(key) === "jsonb" && args[key] !== null ? JSON.stringify(args[key]) : args[key]));
    await client.query("begin");
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId })]);
    await client.query(`set local role ${userId ? "authenticated" : "anon"}`);
    const call = keys.map((key, i) => `${key} => $${i + 1}::${type(key)}`).join(", ");
    const { rows } = await client.query(`select to_jsonb(public.${name}(${call})) as result`, values);
    await client.query("commit");
    return rows[0].result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

http.createServer(async (req, res) => {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", req.headers["access-control-request-headers"] ?? "*");
  res.setHeader("access-control-allow-methods", "*");
  const reply = (status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(body === undefined ? undefined : JSON.stringify(body));
  };
  if (req.method === "OPTIONS") return reply(204);
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : {};
  const { pathname, searchParams } = new URL(req.url, "http://localhost");

  try {
    if (pathname === "/auth/v1/signup") {
      if (users.has(body.email)) return reply(422, { code: "user_already_exists", message: "existe" });
      const user = { id: randomUUID(), email: body.email, password: body.password };
      users.set(body.email, user);
      await db.query("insert into auth.users values ($1, $2, $3)", [user.id, user.email, body.data ?? {}]);
      return reply(200, session(user));
    }
    if (pathname === "/auth/v1/token") {
      const user = searchParams.get("grant_type") === "refresh_token"
        ? [...users.values()].find((u) => u.id === body.refresh_token)
        : users.get(body.email);
      if (!user || (body.password !== undefined && user.password !== body.password)) {
        return reply(400, { code: "invalid_credentials", message: "não confere" });
      }
      return reply(200, session(user));
    }
    if (pathname === "/auth/v1/logout") return reply(204);
    if (pathname.startsWith("/functions/v1/")) return reply(202, { ok: true });
    if (pathname.startsWith("/rest/v1/rpc/")) {
      return reply(200, await rpc(pathname.split("/").at(-1), body, subject(req)));
    }
    reply(404, { message: "rota não imitada" });
  } catch (error) {
    reply(400, { code: error.code ?? "XX000", message: error.message });
  }
}).listen(5490, () => console.log("Supabase de teste na porta 5490"));
