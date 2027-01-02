import {inspect,extract} from './zip.js';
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
publish.onclick=async()=>{
  input.disabled=publish.disabled=true;
  let done=0;meter.value=0;
  try {
    for(const item of list){
      status('Checking '+(done+1)+' of '+list.length+' · '+item.name);
      const file=await extract(zip,item);
      const seconds=await duration(file);
      if(!(seconds>0&&Number.isFinite(seconds)))throw Error('Invalid audio duration');
      const {groupId,artist,title,current}=item;
      const source=cloud.url('/audio/');
      let id=current?.id;
      if(!id||!(await verify(file,source+encodeURIComponent(id)+'?check='+Date.now()))||current.title!==title){
        const metadata={title,groupId,artist,duration:seconds,driveImport:'1',existingId:id||''};
        const response=await cloud.upload(file,metadata);
        id=response.track.id;
        if(!await verify(file,source+encodeURIComponent(id)+'?check='+Date.now()))throw Error('MP3 verification failed');
      }
      item.row.textContent='Verified · '+item.name;
      meter.value=++done;
    }
    await cloud.sync();if(cloud.error)throw Error(cloud.error);
    status('Verified '+done+' MP3s. Live catalog totals — '+['vertigo','loose-change'].map(id=>id+' '+cloud.library.tracks.filter(t=>t.groupId===id).length).join(', '));
  } catch(e){status('Stopped after '+done+' verified · '+list[done]?.name+' · '+e.message+'. Choose the ZIP again to resume.')}
  finally{input.disabled=false;input.value=''}
};
await cloud.restore();
input.disabled=false;
status('Choose a Drive ZIP to review.');
byId('notice').textContent=cloud.admin?'Signed in as administrator':'Preview only. Files stay on this device until you sign in and publish.';
