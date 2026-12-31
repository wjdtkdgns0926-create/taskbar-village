'use strict';

const hosts=['wttr.in','wttr.is'];
const refreshMs=5*60*1000, retryMs=90*1000, maxCacheAge=30*60*1000;

// Only the weather category crosses into the renderer. Never persist the response.
function category(data){
  const current=data?.current_condition?.[0];
  const code=Number(current?.weatherCode);
  if([227,230,335,338,371,395].includes(code))return 'blizzard';
  if([179,182,185,317,320,323,326,329,332,350,362,365,368,374,377,392].includes(code))return 'snow';
  if([200,302,305,308,356,359,386,389].includes(code))return 'shower';
  if([176,263,266,281,284,293,296,299,311,314,353].includes(code))return 'rain';
  if([143,248,260].includes(code))return 'fog';
  if([113,116,119,122].includes(code))return 'clear';
  const desc=String(current?.weatherDesc?.[0]?.value||'').toLowerCase();
  if(/blizzard|heavy snow/.test(desc))return 'blizzard';
  if(/snow|sleet|ice pellets|freezing drizzle/.test(desc))return 'snow';
  if(/thunder|heavy rain|rain shower/.test(desc))return 'shower';
  if(/rain|drizzle/.test(desc))return 'rain';
  if(/fog|mist/.test(desc))return 'fog';
  if(/sunny|clear|cloudy|overcast/.test(desc))return 'clear';
  throw Error('Unknown current weather');
}

// Wttr's observation time is UTC. Reject an obviously old response rather
// than presenting hours-old weather as a new observation.
function currentObservation(data,now){
  const time=String(data?.current_condition?.[0]?.observation_time||'');
  const parts=/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(time);
  if(!parts)return true;
  const hour=Number(parts[1]),minute=Number(parts[2]);
  if(hour<1||hour>12||minute>59)return false;
  const utc=new Date(now),observed=(hour%12+(parts[3].toUpperCase()==='PM'?12:0))*60+minute;
  const age=(utc.getUTCHours()*60+utc.getUTCMinutes()-observed+1440)%1440;
  return age<=180||age>=1435; // Allow five minutes of clock skew.
}

function createWeather(publish,request=globalThis.fetch,{now=Date.now,schedule=setTimeout,cancel=clearTimeout}={}){
  let controller=null,timer=null,last=null,loading=false,failures=0,location='';
  function report(value,area,state,at=null){publish(value,area,{state,at});}
  async function refresh(run){
    if(controller!==run||loading)return;
    loading=true;
    let received=null;
    for(const host of hosts){
      try{
        const signal=AbortSignal.any([run.signal,AbortSignal.timeout(12000)]);
        const result=await request('https://'+host+'/'+encodeURIComponent(location)+'?format=j1',{
          signal,redirect:'error',credentials:'omit',cache:'no-store',headers:{Accept:'application/json','Cache-Control':'no-cache'}
        });
        if(controller!==run)return;
        if(!result.ok)throw Error('Weather unavailable');
        const data=await result.json();
        if(controller!==run)return;
        if(!currentObservation(data,now()))throw Error('Old observation');
        const sky=category(data);
        const area=String(data.nearest_area?.[0]?.areaName?.[0]?.value||location).replace(/[&\x00-\x1f]/g,'').slice(0,48);
        received={sky,area,at:now()};
        break;
      }catch{
        if(controller!==run)return;
      }
    }
    if(controller!==run)return;
    loading=false;
    if(received){
      last=received;failures=0;
      report(last.sky,last.area,'live',last.at);
    }else{
      failures++;
      if(last&&now()-last.at<=maxCacheAge)report(last.sky,last.area,'cached',last.at);
      else{last=null;report(null,location,'failed');}
    }
    if(controller===run)timer=schedule(()=>{timer=null;refresh(run);},received?refreshMs:Math.min(15*60*1000,retryMs*2**Math.min(failures-1,4)));
  }
  function enable(on,city=''){
    const changed=city!==location;
    if(!changed&&Boolean(controller)===on)return;
    cancel(timer);timer=null;
    controller?.abort();loading=false;last=null;failures=0;location=city;
    controller=on?new AbortController():null;
    if(controller){report(null,city,'loading');refresh(controller);}
    else report(null,'','off');
  }
  enable.refresh=()=>{
    if(!controller||loading)return;
    cancel(timer);timer=null;
    if(!last)report(null,location,'loading');
    refresh(controller);
  };
  return enable;
}
module.exports={category,currentObservation,createWeather};
