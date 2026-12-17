import { createHash } from "node:crypto";

const digest = value => createHash("sha256").update(value).digest("hex");

// Keep bulk routing information off the TV. PHP opens only one of these
// partitions and the input to require() is a single generated hex digit.
export function relayCatalog(rows, special, fixes, previousLists) {
  const shards = Array.from({length:16}, () => new Map());
  function add(key, url) {
    const shard = shards[parseInt(digest(key)[0],16)];
    if (shard.has(key) && shard.get(key)!==url) throw new Error("Unstable relay key "+key);
    shard.set(key,url);
  }
  function clean(raw) {
    const src = new URL(raw);
    if (src.protocol!=="https:" || src.username || src.password ||
        !/^[a-z0-9.-]+$/.test(src.hostname) || src.port==="0" ||
        /\.mp4$/i.test(src.pathname) || src.href.length>3000) return null;
    src.hash="";
    return src.href;
  }
  let count=0;
  for (const [id,,,,,,urls] of rows) {
    const base=id.split("@")[0];
    if (special[base]) continue;
    if (!/^[\w.+-]+@[\w.+-]+$/.test(id)) throw new Error("Unsupported feed ID: "+id);
    const approved = [...new Set([...(fixes[base] || []),...urls].map(clean).filter(Boolean))];
    if (!approved.length) throw new Error("No HTTPS relay route for "+id);
    approved.slice(0,2).forEach((url,i)=>add(id+(i?"~1":""),url));
    count++;
  }
  // Old clients may still have the previous script in memory during deployment.
  for (const [id,,,,,,urls] of previousLists) {
    if (special[id.split("@")[0]]) continue;
    const old = urls.filter(u=>["","1936","19360","8087"].includes(new URL(u).port)).slice(0,2);
    for (const raw of old) {
      const url=clean(raw);
      if (url) add(digest(id+"|"+raw).slice(0,16),url);
    }
  }
  const literal = s => "'"+s.replace(/['\\]/g,"\\$&")+"'";
  const files = {};
  shards.forEach((shard,i)=>{
    const entries = Array.from(shard,([key,url])=>literal(key)+"=>"+literal(url));
    files["relay-data/"+i.toString(16)+".php"] =
      "<?php\nif (!defined('GEM_KEY')) { http_response_code(404); exit; }\nreturn [\n"+entries.join(",\n")+"\n];\n";
  });
  return {files,count};
}
