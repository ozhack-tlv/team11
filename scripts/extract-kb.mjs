// Builds src/lib/magia/kb.json from public/magia-li.html, so the server's
// advisor prompt uses the exact same knowledge base as the page.
// Run again after editing the KB or the rates in the page:  node scripts/extract-kb.mjs
import fs from "node:fs";
import vm from "node:vm";

const html = fs.readFileSync("public/magia-li.html", "utf8");
const engine = html.slice(html.indexOf("/*ENGINE-START*/"), html.indexOf("/*ENGINE-END*/"));
const kbStart = html.indexOf("const KB = [");
const kbEnd = html.indexOf("\n  ];", kbStart) + "\n  ];".length;
if (!engine || kbStart < 0) throw new Error("Engine or KB block not found in public/magia-li.html");

const ctx = { module: { exports: {} }, out: null };
vm.createContext(ctx);
vm.runInContext(
  engine + "\nconst R = ML.RATES[0];\n" + html.slice(kbStart, kbEnd) +
    "\nout = KB.map(e => ({ k: e.k, t: e.t, a: e.a, law: e.law }));",
  ctx,
);
fs.mkdirSync("src/lib/magia", { recursive: true });
fs.writeFileSync("src/lib/magia/kb.json", JSON.stringify(ctx.out, null, 2) + "\n");
console.log(`kb.json: ${ctx.out.length} entries`);
