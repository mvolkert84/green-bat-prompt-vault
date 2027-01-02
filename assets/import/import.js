import {inspect,extract} from './zip.js?v=2';
const cloud=window.GreenBatCloudClient.create();
const byId=id=>document.getElementById(id);
const status=message=>byId('summary').textContent=message;
const input=byId('archive'), publish=byId('publish'), meter=byId('meter');
const canonical=s=>s.trim().toLowerCase().replace(/^beach shack dream$/,'beach shack dreams');
const verify=async(file,url)=>{
  const r=await fetch(url,{cache:'no-store',credentials:'omit'});
  if(!r.ok)throw Error('Audio verification request failed');
  const hash=async blob=>new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()));
  const [a,b]=await Promise.all([hash(file),hash(await r.blob())]);
  return a.every((x,i)=>b[i]===x);
};
async function duration(file) {
  const a=new Audio(),url=URL.createObjectURL(file);
  try {
    return await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('Audio metadata timed out')),15000);
      a.onloadedmetadata=()=>{clearTimeout(timeout);resolve(a.duration)};
      a.onerror=()=>{clearTimeout(timeout);reject(Error('Invalid MP3'))};
      a.preload='metadata';a.src=url;
    });
  } finally {a.removeAttribute('src');a.load();URL.revokeObjectURL(url)}
}
let zip,list;
input.onchange=async()=>{
  publish.textContent='Publish and verify MP3s';
  publish.disabled=true;
  if(!input.files.length)return;
  input.disabled=true;zip=input.files[0];byId('records').replaceChildren();
  try {
    list=await inspect(zip);
    await cloud.sync();if(cloud.error)throw Error(cloud.error);
    const keys=new Set();
    meter.max=list.length;meter.value=0;
    for(const item of list) {
      const matches=cloud.library.tracks.filter(t=>t.groupId===item.groupId&&canonical(t.title)===canonical(item.title));
      const key=item.groupId+' '+canonical(item.title);
      if(matches.length>1||keys.has(key))throw Error('Ambiguous match for '+item.name);
      keys.add(key);item.current=matches[0];
      status('Checking files locally · '+(meter.value+1)+' of '+list.length);
      const file=await extract(zip,item);
      const seconds=await duration(file);
      if(!(seconds>0&&Number.isFinite(seconds)))throw Error('Invalid MP3 duration for '+item.name);
      item.seconds=seconds;
      item.row=document.createElement('li');
      item.row.textContent=(item.current?'Match':'New')+' · '+item.name;
      item.row.textContent+=' · '+Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
      byId('records').appendChild(item.row);
      meter.value++;
    }
    const v=list.filter(i=>i.groupId==='vertigo').length;
    status(v+' Vertigo, '+(list.length-v)+' Loose Change. '+list.filter(i=>!i.current).length+' new songs. '+list.filter(i=>i.current).length+' existing matches.');
    publish.disabled=!cloud.admin;
    if (!cloud.admin) byId('notice').textContent='Preview only. Sign in to the Vault in this tab to publish.';
  } catch(e){status(e.message)} finally {input.disabled=false}
};
async function publishOne(item,file,seconds,index) {
  const {groupId,artist,title}=item;
  const label=(index+1)+' of '+list.length+' · '+item.name;
  let phase='';
  for(let attempt=0;attempt<4;attempt++){
    try {
      if(attempt){
        status('Retrying '+label+' after '+phase);
        await new Promise(resolve=>setTimeout(resolve,1200*2**attempt));
        await cloud.sync();if(cloud.error)throw Error(cloud.error);
      }
      const matches=cloud.library.tracks.filter(t=>t.groupId===groupId&&canonical(t.title)===canonical(title));
      if(matches.length>1 || (item.current && item.current.id!==matches[0]?.id))
        throw Error('Match changed. Please review the ZIP again');
      let id=matches[0]?.id;
      phase='Comparing existing audio';
      const same=async()=>verify(file,cloud.url('/audio/'+encodeURIComponent(id)+'?check='+Date.now()));
      if(id){
        status(phase+' · '+label);
        if(await same() && matches[0].title===title)return;
      }
      phase='Uploading';
      status(phase+' · '+label);
      const response=await cloud.upload(file,{title,groupId,artist,duration:seconds,driveImport:'1',existingId:id||''});
      id=response.track.id;
      phase='Verifying stream';
      status(phase+' · '+label);
      if(!await same())throw Error('MP3 verification failed');
      return;
    }catch(error){
      if(error.status===401||error.status===403||error.status===409||/Match changed/.test(error.message))throw error;
      if(attempt===3)throw Error(phase+' · '+error.message);
    }
  }
}
publish.onclick=async()=>{
  input.disabled=publish.disabled=true;
  let done=0,failed=0;meter.value=0;
  try {
    for(const [index,item] of list.entries()){
      if(item.verified){meter.value=++done;continue}
      try {
        const file=await extract(zip,item);
        await publishOne(item,file,item.seconds,index);
        item.verified=true;
        item.row.textContent='Verified · '+item.name;
        meter.value=++done;
      } catch(e) {
        item.row.textContent='Needs review · '+item.name+' · '+e.message;
        failed++;
        if(e.status===401||e.status===403||e.status===409||/Match changed/.test(e.message))throw e;
      }
    }
    await cloud.sync();if(cloud.error)throw Error(cloud.error);
    status('Verified '+done+' MP3s. '+failed+' need review. Live catalog totals — '+['vertigo','loose-change'].map(id=>id+' '+cloud.library.tracks.filter(t=>t.groupId===id).length).join(', '));
    if(failed){publish.textContent='Retry unverified songs';publish.disabled=!cloud.admin;}
  } catch(e){status('Stopped after '+done+' verified · '+e.message+'. Choose the ZIP again to resume.')}
  finally{input.disabled=false;input.value=''}
};
await cloud.restore();
input.disabled=false;
status('Choose a Drive ZIP to review.');
byId('notice').textContent=cloud.admin?'Signed in as administrator':'Preview only. Files stay on this device until you sign in and publish.';
