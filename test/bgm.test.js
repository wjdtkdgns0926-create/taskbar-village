'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {tracks,normalize,createPlayer}=require('../src/renderer/bgm');

test('music defaults off and validates saved track, volume and flag',()=>{
 assert.deepEqual(normalize(),{bgmEnabled:false,bgmTrack:'village',bgmVolume:25});
 assert.deepEqual(normalize(null),normalize());
 assert.deepEqual(normalize({bgmEnabled:'true',bgmTrack:'../../foo',bgmVolume:-1}),normalize());
 assert.deepEqual(normalize({bgmEnabled:true,bgmTrack:'seasons',bgmVolume:100}),{bgmEnabled:true,bgmTrack:'seasons',bgmVolume:100});
});

test('local BGM is independent from SFX, loops, pauses, resumes, and switches without duplicate audio',async()=>{
 const made=[];const player=createPlayer(()=>{
  const audio={paused:true,volume:1,loop:false,plays:0,stops:0,readyState:4,currentTime:0,
   play(){this.plays++;this.paused=false;return Promise.resolve()},
   pause(){this.stops++;this.paused=true},removeAttribute(name){delete this[name]},load(){}};
  made.push(audio);return audio;
 });
 const music={bgmEnabled:true,bgmTrack:'village',bgmVolume:25,sound:false};
 player.update(true,{...music,bgmEnabled:false,sound:true});assert.equal(made.length,0);
 player.update(true,music);assert.equal(made.length,1);assert.equal(made[0].src,tracks.village.file);assert.equal(made[0].loop,true);assert.equal(made[0].volume,.1625);
 player.update(true,music);assert.equal(made[0].plays,1);
 player.update(true,{...music,sound:true,bgmVolume:50});assert.equal(made[0].volume,.325);assert.equal(made[0].plays,1);
 player.update(false,music);assert.equal(made[0].paused,true);
 player.update(true,music);assert.equal(made[0].plays,2);
 player.update(true,{...music,bgmTrack:'seasons'});assert.equal(made.length,2);assert.equal(made[0].paused,true);assert.equal(made[0].src,undefined);assert.equal(made[1].src,tracks.seasons.file);
 await Promise.resolve();assert.equal(made[1].paused,false);
 player.update(true,{...music,bgmTrack:'seasons',bgmVolume:0});assert.equal(made[1].paused,true);
 player.update(true,{...music,bgmTrack:'screen',bgmVolume:75,sound:true});
 assert.equal(made.length,3);assert.equal(made[1].paused,true);assert.equal(made[2].src,tracks.screen.file);assert.equal(made[2].loop,true);assert.ok(Math.abs(made[2].volume-.4875)<1e-8);
 player.dispose();assert.equal(player.state().desired,false);
});
