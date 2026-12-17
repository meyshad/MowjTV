import { mkdir, readFile, writeFile, chmod, copyFile, symlink, stat } from "node:fs/promises";
import { randomBytes, createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { relayCatalog } from "./relay-catalog.mjs";
import { execFileSync } from "node:child_process";

process.umask(0o077);
const root = fileURLToPath(new URL("../", import.meta.url));
const test = process.argv.includes("--test");
const base = root + "outputs/gem-host/";
const path = base + (test ? "test/tv/" : "deploy/");
const source = root + "public/tv/";
const load = name => readFile(root + "hosting/gem/" + name, "utf8");
const php = async name => (await load(name)).replace(/^<\?php\s+declare\(strict_types=1\);/, "");
const channels = JSON.parse(await load("channels.json"));
const ids = Object.values(channels).map(row => row[0]);
const transport = await php("transport.php");
const sports = transport.match(/\['mxstr\.abntv\.live', '[0-9.]+', '(\w+)'\]/);
if (!sports) throw new Error("Missing GEM Sports source");
channels["GEMSports2.tr"][4]="https://mxstr.abntv.live/hls/"+sports[1]+".m3u8";

const data = async key => JSON.parse(await readFile(source+"data/"+key+".json","utf8")).c;
const app = await readFile(source+"assets/app.js","utf8");
const fixes = JSON.parse(app.match(/var STREAM_FIXES = (\{[^;]+\});/)[1].replace(/,\s*}/,"}"));
const catalog = relayCatalog(await data("all"),channels,fixes,[...await data("fas"),...await data("cooking")]);
await mkdir(path+"relay-data",{recursive:true});
await mkdir(path+"assets",{recursive:true});
if (!test) await mkdir(path+"data",{recursive:true});
let secret = randomBytes(32).toString("hex");
if (!test) {
  const keyFile = base+"relay.key";
  try { secret = (await readFile(keyFile,"utf8")).trim(); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    await writeFile(keyFile,secret,{flag:"wx",mode:0o600});
  }
  if (!/^[0-9a-f]{64}$/.test(secret)) throw new Error("Invalid signing key");
}
const config = [
  "<?php","declare(strict_types=1);","const GEM_TEST = "+test+";",
  "const GEM_IDS = "+JSON.stringify(ids)+";", "const GEM_KEY = '"+secret+"';",
  transport, await php("hls.php"), await php("relay.php")
].join("\n");
const client = (await load("client.js")).replace("__CHANNELS__",JSON.stringify(channels));
const css = await readFile(source+"assets/emerald.css","utf8");
const screen = await readFile(source+"assets/screen.js","utf8");
const version = createHash("sha256").update(client+app+css+screen).digest("hex").slice(0,12);
const html = (await readFile(source+"index.html","utf8"))
  .replace('<script defer src="./assets/idle.js', '<script defer src="assets/gem.js?v='+version+'"></script>\n    <script defer src="./assets/idle.js')
  .replace(/assets\/screen\.js\?v=\d+/, "assets/screen.js?v="+version)
  .replace(/assets\/app\.js\?v=\d+/, "assets/app.js?v="+version)
  .replace(/assets\/emerald\.css\?v=\d+/, "assets/emerald.css?v="+version);
if (!html.includes("assets/gem.js") || !app.includes("gem.plan(") || html.includes("gemGate")) throw new Error("GEM integration incomplete");
const files = {...catalog.files, "gem.php":config, "assets/gem.js":client, "assets/screen.js":screen, "assets/app.js":app, "assets/emerald.css":css, "index.php":html};
if (!test) for (const file of ["data/index.json","data/cooking.json","data/navigation.js","assets/navigation.js","assets/app.css"]) {
  files[file]=await readFile(source+file);
}
for (const [file,body] of Object.entries(files)) {
  await writeFile(path+file,body);
  await chmod(path+file,0o644);
}
execFileSync("php", ["-l",path+"gem.php"]);
console.error(catalog.count+" catalog channels and "+ids.length+" GEM routes");
if (test) {
  for (const dir of ["data","logos","assets/fonts","assets/vendor"]) {
    if (!await stat(path+dir).catch(()=>null)) await symlink(source+dir,path+dir);
  }
  for(const file of ["assets/app.css","assets/lists.js","assets/idle.js","assets/wave.svg","assets/ocean.jpg","assets/touch-icon.png","favicon.svg","favicon.png","assets/navigation.js"]) {
    await copyFile(source+file,path+file);
  }
} else {
  const zip = base+"mowj-tv-"+randomBytes(12).toString("hex")+".zip";
  execFileSync("zip",["-qX",zip,...Object.keys(files)],{cwd:path});
  await chmod(zip,0o600);
  console.log(zip);
}
