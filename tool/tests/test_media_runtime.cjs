const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('assets/runtime/media_runtime.js', 'utf8');
function fixture(nextSelector = '.ytp-next-button') {
  let plays=0, pauses=0, nextClicks=0, styles=0;
  const classes = new Set();
  const video={isConnected:true,ended:false,paused:false,readyState:4,tagName:'VIDEO',currentTime:12,duration:120,
    play(){plays++;this.paused=false;return Promise.resolve();},pause(){pauses++;this.paused=true;}};
  const next={disabled:false,getAttribute:()=>null,getClientRects:()=>[{}],click:()=>nextClicks++};
  const env={window:{outerWidth:228,outerHeight:128,dispatchEvent(){}},location:{hostname:"m.youtube.com"},screen:{width:1080,height:2400},Event:class {constructor(type){this.type=type;}},navigator:{mediaSession:{metadata:{title:'Test song',artist:'Artist'}}},document:{
    title:'Page',createElement:()=>({}),documentElement:{appendChild(){styles++;},classList:{toggle(name,on){if(on)classes.add(name);else classes.delete(name);}}},
    querySelectorAll:()=>[video],querySelector:selector=>selector===nextSelector?next:null,
  }};
  vm.createContext(env);
  vm.runInContext(source,env);
  return {env,video,next,classes,stats:()=>({plays,pauses,nextClicks,styles}),api:env.window.__mvMedia};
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
