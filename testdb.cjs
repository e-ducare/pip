const fs = require("fs");
const { Client } = require("pg");

const line = fs
  .readFileSync(".env.local", "utf8")
  .split(/\r?\n/)
  .find((l) =>
    l.startsWith("CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE="),
  );
if (!line) throw new Error("Variable not found in .env.local");

const url = line
  .slice(line.indexOf("=") + 1)
  .trim()
  .replace(/^["']|["']$/g, "");
const c = new Client({ connectionString: url });
c.connect()
  .then(() => c.query("select 1 as ok"))
  .then((r) => {
    console.log("connected", r.rows);
    return c.end();
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
