import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const script = await readFile(new URL("../public/tv/assets/screen.js",import.meta.url),"utf8");

function mockPhone(w,h,touch=true) {
  const handlers={}, addEventListener=(name,fn)=>{handlers[name]=fn;};
  const window={innerWidth:w,innerHeight:h,addEventListener};
  const document={addEventListener,visibilityState:"visible",activeElement:null};
  runInNewContext(script,{window,document,navigator:{maxTouchPoints:touch?5:0},setTimeout:f=>f(),clearTimeout(){}});
  const state={playing:false,menu:"",enterCount:0,exitCount:0};
  const full={
    active:false,
    enter(){this.active=true;state.enterCount++;},
    exit(){this.active=false;state.exitCount++;}
  };
  window.MowjPhone({
    fullscreen:full, $:()=>({addEventListener}),player:{isPlayingNow:()=>state.playing},
    layers:{top:()=>state.menu || (full.active?"full":"")}
  });
  const resize=(width,height)=>{window.innerWidth=width;window.innerHeight=height;handlers.resize();};
  return {state,handlers,full,document,resize};
}

test("rotation enters once during playback, respects exit, and restores portrait",()=>{
  const {state,handlers,full,resize}=mockPhone(390,844);
  resize(844,390);
  assert.equal(full.active,false);
  state.playing=true;
  handlers.playing();
  assert.equal(full.active,true);
  resize(844,365);
  assert.equal(state.enterCount,1);
  resize(390,844);
  assert.equal(state.exitCount,1);
  resize(844,390);
  full.exit();
  handlers.playing();
  resize(844,350);
  assert.equal(state.enterCount,2);
  resize(390,844);
  assert.equal(state.exitCount,2);
});

test("rotation leaves dialogs, text input and manual fullscreen alone",()=>{
  const {state,document,handlers,full,resize}=mockPhone(393,852);
  state.playing=true;
  state.menu="quick";
  resize(852,393);
  assert.equal(full.active,false);
  state.menu="";
  document.activeElement={tagName:"INPUT"};
  handlers.focusin();
  assert.equal(full.active,false);
  document.activeElement=null;
  full.enter();
  resize(393,852);
  assert.equal(state.exitCount,0);
});

test("TV and desktop layout changes never force phone fullscreen",()=>{
  const {state,full,resize}=mockPhone(1920,1080,false);
  state.playing=true;
  resize(1280,720);
  resize(960,540);
  assert.equal(full.active,false);
  assert.equal(full.phone,false);
});

function displayMock(kind) {
  const calls=[], events={}, classes=new Set();
  classes.remove=key=>classes.delete(key);
  const element=id=>({
    addEventListener(name,fn){events[id+name]=fn;},
    setAttribute(name,value){this[name]=value;}
  });
  const controls={fullBtn:element("full"),fitBtn:element("fit"),nativeBtn:element("native")};
  const video=element("video"),root={};
  const document={documentElement:root,body:{classList:classes},
    addEventListener(name,fn){events[name]=fn;},
    exitFullscreen(){calls.push("exit");document.fullscreenElement=null;}
  };
  if (kind==="ios") {
    video.readyState=2;
    video.webkitEnterFullscreen=()=>calls.push("video");
  } else {
    root.requestFullscreen=async options=>{
      calls.push(options?.navigationUI);
      if (kind==="deny") throw new Error("gesture required");
      document.fullscreenElement=root;
    };
  }
  const window={screen:{orientation:{
    lock(dir){calls.push(dir);return Promise.resolve();},
    unlock(){calls.push("unlock");}
  }}};
  const full={phone:true,active:true,manualPhone(){},showUi(){},exit(){this.active=false;screen.exit();}};
  runInNewContext(script,{window,document});
  const screen=window.MowjScreen(full,video,id=>controls[id]);
  return {calls,events,classes,screen,full,document};
}

test("manual fullscreen hides navigation, locks once and releases on system exit",async()=>{
  const {calls,events,classes,screen,full,document}=displayMock("android");
  screen.enter(false);
  await Promise.resolve();
  events.fullscreenchange();
  assert.deepEqual(calls,["hide","landscape"]);
  assert.ok(classes.has("phone-full"));
  document.fullscreenElement=null;
  events.fullscreenchange();
  assert.equal(full.active,false);
  assert.equal(classes.size,0);
  assert.deepEqual(calls,["hide","landscape","unlock"]);
});

test("automatic landscape leaves rotation unlocked and a rejected request can be retried by touch",async()=>{
  const auto=displayMock("android");
  auto.screen.enter(true);
  await Promise.resolve();
  auto.full.exit();
  assert.deepEqual(auto.calls,["hide","exit"]);
  const denied=displayMock("deny");
  denied.screen.enter(true);
  await Promise.resolve();
  assert.ok(denied.classes.has("offer-native"));
  denied.events.nativeclick();
  await Promise.resolve();
  assert.equal(denied.classes.has("offer-native"),false);
  assert.ok(denied.classes.has("phone-full"));
  assert.deepEqual(denied.calls,["hide","hide"]);
});

test("WebKit uses video fullscreen on tap and returns on Done",()=>{
  const {calls,events,screen,full}=displayMock("ios");
  screen.enter(true);
  assert.deepEqual(calls,[]);
  events.nativeclick();
  assert.deepEqual(calls,["video"]);
  events.videowebkitendfullscreen();
  assert.equal(full.active,false);
});
