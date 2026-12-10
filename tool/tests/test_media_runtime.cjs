const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('assets/runtime/media_runtime.js', 'utf8');
function fixture(nextSelector = '.ytp-next-button', configure = () => {}) {
  let plays=0, pauses=0, nextClicks=0, styles=0;
  const classes = new Set();
  const video={isConnected:true,ended:false,paused:false,readyState:4,tagName:'VIDEO',currentTime:12,duration:120,
    play(){plays++;this.paused=false;return Promise.resolve();},pause(){pauses++;this.paused=true;}};
  const next={disabled:false,getAttribute:()=>null,getClientRects:()=>[{}],click:()=>nextClicks++};
  const env={window:{outerWidth:228,outerHeight:128,dispatchEvent(){}},location:{hostname:"m.youtube.com"},screen:{width:1080,height:2400},Event:class {constructor(type){this.type=type;}},navigator:{mediaSession:{metadata:{title:'Test song',artist:'Artist'}}},document:{
    title:'Page',createElement:()=>({}),documentElement:{appendChild(){styles++;},classList:{toggle(name,on){if(on)classes.add(name);else classes.delete(name);}}},
    querySelectorAll:selector=>selector==='video,audio'?[video]:[],querySelector:selector=>selector===nextSelector?next:null,
  }};
  const listeners = new Map();
  env.window.parent = env.window;
  env.window.addEventListener = (type, callback) => listeners.set(type, callback);
  configure(env, video);
  vm.createContext(env);
  vm.runInContext(source,env);
  return {env,video,next,classes,listeners,stats:()=>({plays,pauses,nextClicks,styles}),api:env.window.__mvMedia};
}
test('media controls report real capabilities, respect disabled buttons and pause without replay',()=>{
  const {api,video,next,stats}=fixture();
  assert.equal(api.snapshot().playing,true);
  assert.equal(api.snapshot().next,true);
  assert.equal(api.snapshot().previous,false);
  api.command('next');assert.equal(stats().nextClicks,1);
  next.disabled=true;
  assert.equal(api.snapshot().next,false);
  api.command('next');assert.equal(stats().nextClicks,1);
  api.command('pause');api.snapshot();assert.equal(video.paused,true);assert.equal(stats().plays,0);
  api.command('play');assert.equal(video.paused,false);assert.equal(stats().plays,1);
  api.command('stop');assert.equal(video.paused,true);
});
test('runtime is idempotent and PiP restores page styling; invalid times stay finite',()=>{
  const {env,api,video,classes,stats}=fixture();
  vm.runInContext(source,env);assert.equal(stats().styles,1);
  api.pip(true);assert(classes.has('mv-media-pip'));
  api.pip(false);assert(!classes.has('mv-media-pip'));
  video.duration=Infinity;video.currentTime=NaN;
  assert.equal(api.snapshot().duration,0);assert.equal(api.snapshot().position,0);
});

test('mobile YouTube skip buttons remain available when player controls are hidden',()=>{
  const {api,next,stats}=fixture('button.player-middle-controls-prev-next-button[aria-label="Next video"]');
  assert.equal(api.snapshot().next,true);
  next.getClientRects=()=>[];
  assert.equal(api.snapshot().next,true);
  api.command('next');assert.equal(stats().nextClicks,1);
  next.disabled=true;
  assert.equal(api.snapshot().next,false);
});

test('native PiP keeps YouTube resize detection from pausing playback and restores dimensions',()=>{
  const {env,api}=fixture();
  api.pip(true);
  assert.equal(env.window.outerWidth,1080);
  assert.equal(env.window.outerHeight,2400);
  api.pip(true);
  api.pip(false);
  assert.equal(env.window.outerWidth,228);
  assert.equal(env.window.outerHeight,128);
  env.location.hostname='example.com';
  api.pip(true);
  assert.equal(env.window.outerWidth,228);
});

test('YouTube Music audio uses square artwork and switches to real video dimensions',()=>{
  const {env,api,video}=fixture();
  env.location.hostname='music.youtube.com';
  video.videoWidth=0;video.videoHeight=0;
  const cover={currentSrc:'https://example.com/cover.jpg',naturalWidth:544,naturalHeight:544};
  const overlay={src:'',hidden:true};
  env.document.createElement=()=>overlay;
  env.document.querySelector=selector=>selector==='ytmusic-player #song-image img'?cover:null;
  assert.equal(api.snapshot().aspectRatio,1);
  api.pip(true);
  assert.equal(overlay.src,cover.currentSrc);
  assert.equal(overlay.hidden,false);
  cover.currentSrc='https://example.com/next.jpg';api.snapshot();
  assert.equal(overlay.src,cover.currentSrc);
  video.videoWidth=1920;video.videoHeight=1080;
  assert.equal(api.snapshot().aspectRatio,16/9);
  assert.equal(overlay.hidden,true);
  api.pip(false);assert.equal(overlay.hidden,true);
});

test('YouTube metadata includes current media title, author and thumbnail without browser metadata',()=>{
  const {env,api}=fixture();
  env.navigator.mediaSession.metadata=null;
  env.document.querySelector=selector=>selector==='#movie_player'?{getVideoData:()=>({title:'Video title',author:'Channel',video_id:'abcdefghijk'})}:null;
  const state=api.snapshot();
  assert.equal(state.title,'Video title');
  assert.equal(state.artist,'Channel');
  assert.equal(state.artwork,'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg');
  env.location.hostname='example.com';
  assert.equal(api.snapshot().artwork,'');
});
test('Music uses song labels and cover instead of the generic page title',()=>{
  const {env,api}=fixture();
  env.location.hostname='music.youtube.com';env.navigator.mediaSession.metadata=null;
  const nodes={
    'ytmusic-player-bar .title':{textContent:'Song title'},
    'ytmusic-player-bar .byline':{textContent:'Artist name'},
    'ytmusic-player #song-image img':{currentSrc:'https://example.com/art.jpg'},
  };
  env.document.querySelector=selector=>nodes[selector]||null;
  const state=api.snapshot();
  assert.equal(state.title,'Song title');assert.equal(state.artist,'Artist name');
  assert.equal(state.artwork,'https://example.com/art.jpg');
});

function frameTree(depth) {
  const queue = [];
  const nodes = Array.from({length: depth + 1}, (_, index) => fixture(undefined, (env, video) => {
    env.location.hostname = `frame${index}.example`;
    if (index < depth) env.document.querySelectorAll = () => [];
    video.videoWidth = 1920; video.videoHeight = 1080;
  }));
  const frames = [];
  for (let i = 0; i < depth; i++) {
    const parent = nodes[i], child = nodes[i + 1], classes = new Set();
    const frame = {isConnected: true, classList: {toggle(name, active) {
      if (active) classes.add(name); else classes.delete(name);
    }}, contentWindow: {postMessage(data) {
      queue.push(() => child.listeners.get('message')?.({source: child.env.window.parent, data: structuredClone(data)}));
    }}};
    child.env.window.parent = {postMessage(data) {
      queue.push(() => parent.listeners.get('message')?.({source: frame.contentWindow, data: structuredClone(data)}));
    }};
    parent.env.document.querySelectorAll = selector => selector === 'iframe' && frame.isConnected ? [frame] : [];
    frames.push({frame, classes});
  }
  const flush = () => { let count = 0; while (queue.length) {
    assert(++count < 100, 'frame messaging must settle'); queue.shift()();
  }};
  const poll = () => { for (let i = 0; i <= depth + 1; i++) { nodes[0].api.snapshot(); flush(); }
    return nodes[0].api.snapshot(); };
  return {nodes, frames, flush, poll};
}

test('native snapshot detects a playing video in a nested cross-origin iframe', () => {
  const {poll} = frameTree(2);
  const state = poll();
  assert.equal(state.available, true);
  assert.equal(state.playing, true);
  assert.equal(state.video, true);
  assert.equal(state.aspectRatio, 16 / 9);
});

test('PiP pause, play and stop reach the nested player and restore every frame', () => {
  const {nodes, frames, poll, flush} = frameTree(2);
  poll();
  nodes[0].api.command('pause'); flush();
  assert.equal(nodes[2].video.paused, true);
  poll(); nodes[0].api.command('play'); flush();
  assert.equal(nodes[2].video.paused, false);
  nodes[0].api.pip(true); flush();
  for (const node of nodes) assert(node.classes.has('mv-media-pip'));
  for (const {classes} of frames) assert(classes.has('mv-media-frame'));
  nodes[0].api.pip(false); flush();
  for (const node of nodes) assert(!node.classes.has('mv-media-pip'));
  for (const {classes} of frames) assert(!classes.has('mv-media-frame'));
  nodes[0].api.command('stop'); flush();
  assert.equal(nodes[2].video.paused, true);
});

test('removed and stale frames stop reporting playback; unrelated windows cannot supply state or commands', () => {
  const {nodes, frames, poll} = frameTree(1);
  assert.equal(poll().playing, true);
  const root = nodes[0];
  root.listeners.get('message')({source: {}, data: {__mvMedia: 'command', value: 'pause'}});
  assert.equal(nodes[1].video.paused, false);
  const state = {...root.api.snapshot(), title: 'Untrusted'};
  root.listeners.get('message')({source: {}, data: {__mvMedia: 'state', value: state}});
  assert.notEqual(root.api.snapshot().title, 'Untrusted');
  frames[0].frame.isConnected = false;
  assert.equal(root.api.snapshot().playing, false);
  frames[0].frame.isConnected = true;
  root.env.Date = class extends Date { static now() { return Date.now() + 4000; } };
  assert.equal(root.api.snapshot().playing, false);
});

test('malformed child snapshots cannot enable playback or pass unsafe fields to native', () => {
  const {nodes, frames} = frameTree(1);
  const root = nodes[0], source = frames[0].frame.contentWindow;
  root.listeners.get('message')({source, data: {__mvMedia: 'state', value: {playing: 'true'}}});
  assert.equal(root.api.snapshot().playing, false);
  root.listeners.get('message')({source, data: {__mvMedia: 'state', value: {
    available: true, playing: true, video: true, next: false, previous: false,
    title: 'x'.repeat(500), artist: {}, artwork: 'x'.repeat(3000),
    aspectRatio: Infinity, position: NaN, duration: {}, nativeCommand: 'arbitrary',
  }}});
  const state = root.api.snapshot();
  assert.equal(state.playing, true);
  assert.equal(state.title.length, 200);
  assert.equal(state.artist, '');
  assert.equal(state.artwork.length, 2048);
  assert.equal(state.aspectRatio, 0);
  assert.equal(state.position, 0);
  assert.equal(state.duration, 0);
  assert.equal(state.nativeCommand, undefined);
});

test('document-start injection waits for the document element and installs once', () => {
  let load, original;
  const {env, stats} = fixture(undefined, env => {
    original = env.document.documentElement;
    env.document.documentElement = null;
    env.document.addEventListener = (type, callback) => {
      assert.equal(type, 'DOMContentLoaded'); load = callback;
    };
  });
  assert.equal(env.window.__mvMedia, undefined);
  env.document.documentElement = original;
  load();
  assert.equal(env.window.__mvMedia.snapshot().playing, true);
  vm.runInContext(source, env);
  assert.equal(stats().styles, 1);
});

test('PiP follows playback back to the main page without leaving the iframe visible', () => {
  const {nodes, frames, poll, flush} = frameTree(1);
  poll(); nodes[0].api.pip(true); flush();
  assert(frames[0].classes.has('mv-media-frame'));
  nodes[0].env.document.querySelectorAll = selector => selector === 'iframe' ? [frames[0].frame]
    : selector === 'video,audio' ? [nodes[0].video] : [];
  poll(); flush();
  assert(!frames[0].classes.has('mv-media-frame'));
  assert(!nodes[1].classes.has('mv-media-pip'));
  assert(nodes[0].classes.has('mv-media-pip'));
});
