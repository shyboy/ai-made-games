// Only use the loopback Worker. No remote writes.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
const api='http://127.0.0.1:8794';
const origin='http://127.0.0.1:4183';
const keys=[0,1,2].map(()=>randomBytes(32).toString('hex'));
const save={action:'save',stars:5,note:'本地自动测试',device:'电脑'};
async function post(body, status=200, game=81, site=origin, retry=true) {
  const response=await fetch(api+'/game/'+game,{method:'POST',redirect:'error',
    headers:{Origin:site,'Content-Type':'application/json'},body:JSON.stringify({key:keys[0],...body})});
  const result=await response.json();
  if (retry && response.status===429 && status!==429 && !result.error.includes('24 小时')) {
    console.log('Rate limit reached. Waiting for next local test window.');
    await new Promise(resolve=>setTimeout(resolve,61000));
    return post(body,status,game,site,false);
  }
  assert.equal(response.status,status,JSON.stringify(result));
  assert.ok(!JSON.stringify(result).includes(keys[0]) && !JSON.stringify(result).includes('"owner"'));
  return result;
}
const before=await post({action:'list'});
assert.equal(before.mine,null);
await post(save,403,81,'https://example.org');
await post(save,404,99999);
await post({...save,stars:0},400);
await post({...save,stars:3.5},400);
await post({...save,note:'x'.repeat(181)},400);
await post({...save,note:'https://example.org'},400);
try{
  const first=await post(save);
  const again=await post({...save,stars:4});
  assert.equal(first.mine.id,again.mine.id);
  const second=await post({...save,key:keys[1],stars:3,device:'手机'});
  assert.equal(second.stats.votes,before.stats.votes+2);
  await post({...save,key:keys[2],stars:2,note:'',device:''},429);
  const third=await post({...save,key:keys[0],stars:4});
  assert.equal(third.stats.votes,before.stats.votes+2);
  assert.equal(third.stats.points,before.stats.points+7);
  assert.equal(third.stats.comments,before.stats.comments+2);
  assert.equal(third.devices.find(d=>d.device==='手机').votes,(before.devices.find(d=>d.device==='手机')?.votes||0)+1);
  assert.deepEqual((await post({action:'list'},200,80)).mine,null);
  assert.deepEqual((await (await fetch(api+'/ratings')).json()).find(r=>r.game===81),third.stats);
}finally{
  for(const key of keys.slice(0,2))await post({action:'remove',key});
}
assert.deepEqual((await post({action:'list'})).stats,before.stats);
console.log('Local review API passed. Test rows removed.');
