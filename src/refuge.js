(function(){
  'use strict';
  // Stay in the same open interval between enemies. When surrounded,
  // aim for the midpoint instead of chasing the nearest enemy's opposite.
  function refuge(x,threats,width,margin,radius,offset=0){
    const edge=Math.min(margin,width/2);
    let left=-Infinity,right=Infinity;
    for(const m of threats){
      if(m.x<x || (m.x===x && x<=width/2))left=Math.max(left,m.x);
      else right=Math.min(right,m.x);
    }
    const distance=Math.min(x-left,right-x);
    const lo=Math.max(edge,left),hi=Math.min(width-edge,right);
    const room=Math.min(Math.abs(offset),(hi-lo)*0.28);
    const min=lo+(offset>0?room:0),max=hi-(offset<0?room:0);
    const safeLeft=left+radius,safeRight=right-radius;
    const desired=safeLeft>safeRight?(min+max)/2:Math.max(safeLeft,Math.min(safeRight,x));
    return {distance,target:Math.max(min,Math.min(max,desired))};
  }
  // Require sustained intent to reverse when the safe gap is moving.
  function steady(actor,x,target,dt){
    const dx=target-x,dir=Math.sign(dx);
    if(Math.abs(dx)<(actor.escaping?0.1:4)){
      actor.escaping=false;actor.turnWait=0;
      return x;
    }
    if(actor.escapeDir && dir!==actor.escapeDir){
      actor.turnWait=(actor.turnWait||0)+dt;
      actor.escaping=false;
      if(actor.turnWait<0.35)return x;
    }
    actor.escapeDir=dir;actor.turnWait=0;actor.escaping=true;
    return target;
  }
  function reset(actor){
    actor.escapeDir=0;actor.escaping=false;actor.turnWait=0;
  }
  const api={refuge,steady,reset};
  if(typeof module!=='undefined')module.exports=api;
  else globalThis.villageRefuge=api;
})();
