import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';
const clientScript = await readFile(new URL('../cloud-client.js',import.meta.url),'utf8');
const token = 'gbms1_'+'4'.repeat(64);
const key = 'fixture-only-not-a-real-admin-key';
function storage() {
  const m = new Map();
  return {getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),values:()=>[...m.values()]};
}
test('Vault only persists the temporary sign-in, restores it after reopening, and revokes on sign-out',async()=>{
  const localStorage = storage(), sessionStorage = storage();
  let revoked = false;
  const window = {GREEN_BAT_CLOUD_CONFIG:{endpoint:'https://example.test'}};
  const fetch = async (_,init) => {
    const bearer = new Headers(init.headers).get('Authorization');
    if (init.method === 'POST' && bearer === 'Bearer ' + key) {
      return Response.json({token,expiresAt:Date.now()+3600000},{status:201});
    }
    if (init.method === 'DELETE' && bearer === 'Bearer ' + token) { revoked = true; return Response.json({}); }
    if (bearer === 'Bearer ' + key || (bearer === 'Bearer ' + token && !revoked)) return Response.json({admin:true});
    return new Response(null,{status:401});
  };
  vm.runInNewContext(clientScript,{window,localStorage,sessionStorage,fetch,Headers});
  const first = window.GreenBatCloudClient.create();
  await first.signIn(key,true);
  assert.ok(first.admin);
  assert.equal(sessionStorage.values().length,0);
  assert.ok(localStorage.values()[0].includes(token));
  assert.ok(!localStorage.values()[0].includes(key));
  const reopened = window.GreenBatCloudClient.create();
  await reopened.restore();
  assert.ok(reopened.admin);
  reopened.signOut();
  assert.ok(revoked);
  assert.equal(localStorage.values().length,0);
  assert.equal(window.GreenBatCloudClient.create().admin,false);
});
