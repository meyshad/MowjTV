import test from "node:test";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { relayCatalog } from "../scripts/relay-catalog.mjs";
import { runInNewContext } from "node:vm";
import { collectCooking } from "../scripts/cooking.mjs";

const read = name => readFile(new URL("../"+name,import.meta.url),"utf8");
test("the public catalog keeps English GEM titles and adds both Food channels to Cooking", async () => {
  const config = await read("hosting/gem/channels.json");
  const source = (await read("hosting/gem/client.js")).replace("__CHANNELS__", config);
  assert.doesNotMatch(source, /=>|\?\.|\?\?|\x60|^\s*(?:let|const)\s/m);
  assert.doesNotMatch(source, /gemGate|pin=|gemCode/);
  const window = { MowjNames:{ "GZT.tr": "GZT" } };
  runInNewContext(source, {
    window,document: {
      createElement: () => ({ set href(val) {this.path = new URL(val,"https://m-web.ir/tv/").href;},get href(){return this.path;} })
    }
  });
  const gem = window.MowjGem;
  const direct={direct:true}, proxy={proxy:true};
  assert.equal(gem.wait(direct,null,false),false);
  assert.equal(gem.wait(direct,null,true),true);
  assert.equal(gem.wait(direct,null,true),false);
  const stats={loaded:0,loading:{end:0}};
  const hls={inFlightFragments:{main:{frag:{stats}}}};
  assert.equal(gem.wait(proxy,hls,true),false);
  stats.loaded=1000000;
  assert.equal(gem.wait(proxy,hls,true),true);
  assert.equal(gem.wait(proxy,hls,true),false);
  stats.loading.end=3000;
  assert.equal(gem.wait({proxy:true},hls,true),false);
  const rows = [["GEMFood.tr@SD","GEM Food"]];
  gem.extend(rows,{key:"news"});
  assert.equal(rows.length,1);
  gem.extend(rows,{key:"cooking"});
  assert.deepEqual(rows.map(x=>x[1]),["GEM Food","GEM Food 2"]);
  gem.extend(rows,{key:"fas"});
  gem.extend(rows,{key:"fas"});
  assert.equal(rows.length,14);
  assert.equal(window.MowjNames["GEMFood.tr"], "GEM Food");
  assert.equal(gem.alias("GEMFood.tr"),"جم فود");
  for (const id of ["GEMFood.tr@SD","PMC.ae@SD","BBCFood.us@SD","GZT.tr@SD","ToloTV.af@SD"]) {
    const url="https://example.org/a.m3u8";
    const channel={id,base:id.split("@")[0],sources:[{url}]};
    const plan=gem.plan(channel,4);
    assert.equal(plan[0].direct,true);
    assert.equal(plan[1].proxy,true);
    const proxy=new URL(plan[1].url);
    assert.equal(proxy.pathname,"/tv/gem.php");
    assert.equal(proxy.searchParams.get("file"),"live.m3u8");
    if (channel.base==="GEMFood.tr") assert.equal(proxy.searchParams.get("c"),"gemfood");
    else assert.equal(proxy.searchParams.get("p"),id);
    assert.deepEqual(channel.sources,[{url}]);
  }
});

test("Cooking includes matches beyond the upstream tags, with no duplicate feeds", async () => {
  const index=JSON.parse(await read("public/tv/data/index.json"));
  assert.ok(!index.lists.other);
  const cooking=JSON.parse(await read("public/tv/data/cooking.json"));
  const all=JSON.parse(await read("public/tv/data/all.json"));
  const ids=new Set(cooking.c.map(r=>r[0]));
  for (const r of all.c) if (r[3]==="cooking" || /food|chef|kitchen/i.test(r[1])) assert.ok(ids.has(r[0]),r[1]);
  collectCooking({cooking,all});
  assert.equal(cooking.c.length,ids.size);
  assert.ok(cooking.c.some(r=>r[1]==="GEM Food"));
});

test("all shipped feeds have server routes, no feed table is sent in the player script",async t=>{
  const rows=JSON.parse(await read("public/tv/data/all.json")).c;
  const config=JSON.parse(await read("hosting/gem/channels.json"));
  const catalog=relayCatalog(rows,config,{},[]);
  const script=await read("hosting/gem/client.js");
  assert.doesNotMatch(script,/__ROUTES__/);
  const window={MowjNames:{}};
  runInNewContext(script.replace("__CHANNELS__",JSON.stringify(config)),{
    window,document:{createElement:()=>({})}
  });
  const dir=await mkdtemp(join(tmpdir(),"mowj-map-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(join(dir,"relay-data"));
  for (const [file,body] of Object.entries(catalog.files)) await writeFile(join(dir,file),body);
  await writeFile(join(dir,"hls.php"),await read("hosting/gem/hls.php"));
  const expected=[];
  for(const [id,,,,,,urls] of rows){
    const base=id.split("@")[0];
    const plan=window.MowjGem.plan({id,base,sources:urls.map(url=>({url}))},4);
    assert.equal(plan[0].direct,true,id);
    const proxy=plan.find(s=>s.proxy);
    assert.ok(proxy,id);
    const path=new URL(proxy.url,"https://m-web.ir/tv/");
    if (config[base]) assert.equal(path.searchParams.get("c"),config[base][0]);
    else {
      assert.equal(path.searchParams.get("p"),id);
      expected.push(id);
    }
  }
  assert.equal(expected.length,catalog.count);
  if(spawnSync("php",["-v"]).error?.code==="ENOENT") return;
  const result=spawnSync("php",["-r",`
    const GEM_KEY='test';require 'hls.php';
    $map=[];
    foreach (glob('relay-data/*.php') as $path) $map+=require $path;
    foreach(json_decode(stream_get_contents(STDIN),true) as $key){
      if(!isset($map[$key])) exit(1);
      relayOrigin($map[$key]);
    }
    foreach(['GZT.tr@SD','BBCFood.us@SD','PMC.ae@SD'] as $key) if (relayLookup($key)!==$map[$key]) exit(2);
    if(relayLookup('Fake.test@SD') || relayLookup('../bad')) exit(3);
  `],{cwd:dir,input:JSON.stringify(expected),encoding:"utf8"});
  assert.equal(result.status,0,result.stderr);
});

test("direct and proxy connection states share the wave with a separate server hop",async()=>{
  const html=await read("public/tv/index.html");
  const script=await read("public/tv/assets/app.js");
  const css=await read("public/tv/assets/emerald.css");
  assert.match(html,/class="relay-hop"/);
  assert.match(script,/toggle\("is-proxy", mode === "proxy"/);
  assert.match(css,/\.relay-hop\{display:none\}/);
  assert.match(css,/\.is-proxy \.relay-hop/);
  assert.match(css,/animation:proxy-signal/);
});

test("public relay accepts no PIN or arbitrary input URLs, signs nested media, and rejects other hosts", t => {
  if (spawnSync("php", ["-v"]).error?.code === "ENOENT") return t.skip("PHP is unavailable");
  function check(setup, expected) {
    const script = `
      const GEM_KEY='test-only',GEM_TEST=false,GEM_IDS=['gemfood'],ROOT='https://example.org/live/main.m3u8';
      $_SERVER=['REQUEST_METHOD'=>'HEAD','HTTPS'=>'on','HTTP_HOST'=>'m-web.ir'];
      $_GET=['c'=>'gemfood'];
      require 'hosting/gem/transport.php';
      require 'hosting/gem/hls.php';
      ${setup}
      register_shutdown_function(static function () { echo http_response_code() ?: 200; });
      require 'hosting/gem/relay.php';
    `;
    const result = spawnSync("php", ["-r",script], {cwd:new URL("../",import.meta.url),encoding:"utf8"});
    assert.equal(result.status,0,result.stderr);
    assert.equal(result.stdout,String(expected),setup);
  }
  check("",200);
  check("$_SERVER['HTTPS']='off';",403);
  check("$_SERVER['HTTP_SEC_FETCH_SITE']='cross-site';",403);
  check("$_GET=['url'=>'https://example.org/'];",404);
  check("$_GET=['p'=>'other'];",404);
  check("$_GET+=['s'=>'1700000000000','e'=>strval(time()+60),'h'=>'invalid'];",403);
  check("$_GET=['p'=>'unknown','u'=>'a','d'=>'0','e'=>strval(time()+60),'h'=>'invalid'];",404);
  check("$_SERVER['REQUEST_METHOD']='POST';",405);
  check(String.raw`
    register_shutdown_function(static function () {
      $m=relayList("#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=400000\nlow/stream.m3u8\n","demo",ROOT,ROOT,"test",1);
      if (!str_contains($m,"&d=2&") || !str_contains($m,"&h=") || str_contains($m,"low/")) echo "invalid";
      foreach (["http://example.org/","//127.0.0.1/","https://example.org@bad.example/","//example.org:8443/"] as $x) {
        try { relayResolve(ROOT,ROOT,$x); echo "unsafe"; } catch (RuntimeException $e) {}
      }
    });
  `,200);
});

async function interruptionFixture() {
  const script=(await read("hosting/gem/client.js")).replace("__CHANNELS__","{}");
  const window={MowjNames:{}}, navigator={onLine:true};
  const document={visibilityState:"visible",createElement:()=>({})};
  runInNewContext(script,{window,document,navigator});
  const gem=window.MowjGem;
  const channel={id:"Test.us@SD",base:"Test.us",sources:[{url:"first"},{url:"second"},{url:"third"}]};
  const plan=()=>({sources:gem.plan(channel,4),si:0});
  return {gem,document,navigator,plan};
}

test("two distinct direct interruptions promote untried relays and preserve backup URLs",async()=>{
  const {gem,plan}=await interruptionFixture();
  const player=plan();
  const [first,second,proxy,backup,third]=player.sources;
  assert.equal(gem.interrupt(player,1000),false);
  assert.equal(gem.interrupt(player,10000),false,"a single continuous stall counts once");
  first.counted=false;
  assert.equal(gem.interrupt(player,61000),true);
  assert.deepEqual([...player.sources],[first,proxy,backup,second,third]);
  assert.ok(proxy.unstable && backup.unstable);
  player.si=1;
  assert.equal(gem.interrupt(player,62000),false,"no recursive proxy fallback");
  player.si=3;
  assert.equal(gem.interrupt(player,63000),false);
  second.counted=false;
  assert.equal(gem.interrupt(player,64000),false,"used relays cannot loop");
  const fresh=plan();
  assert.ok(fresh.sources[0].direct && fresh.sources[1].direct);
  assert.equal(gem.interrupt(fresh,65000),false);
});

test("one failed reconnect after a drop promotes the relay, isolated problems do not",async()=>{
  const {gem,plan}=await interruptionFixture();
  const player=plan();
  assert.equal(gem.interrupt(player,500,true),false,"initial startup uses normal fallback order");
  assert.equal(gem.interrupt(player,1000),false);
  player.sources[0].counted=false;
  assert.equal(gem.interrupt(player,62000),false,"old interruption expired");
  player.sources[0].counted=false;
  assert.equal(gem.interrupt(player,65000,true),true);
  assert.ok(player.sources[1].proxy);
});

test("manual pause, autoplay prompt, offline and hidden tabs cannot promote a relay",async()=>{
  const {gem,plan,document,navigator}=await interruptionFixture();
  const player=plan();
  for(const [object,key,value] of [[player,"userPaused",true],[player,"prompt",true],
    [navigator,"onLine",false],[document,"visibilityState","hidden"]]){
    const previous=object[key];
    object[key]=value;
    assert.equal(gem.interrupt(player,1000),false);
    assert.equal(player.sources[0].interruptedAt,undefined);
    object[key]=previous;
  }
  assert.equal(gem.interrupt(player,2000),false);
});
