const SITE = 'https://shyboy.github.io';
const DEV = 'http://127.0.0.1:4183';
const LAST_GAME = 82;

function reply(data, status = 200) {
  return Response.json(data, {status, headers: {'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'}});
}

async function fingerprint(key, game) {
  const bytes = new TextEncoder().encode(game + ':' + key);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

// Keep a separate pseudonym for each game. Group IPv6 privacy addresses by /64.
function networkPrefix(ip) {
  if (!ip.includes(':')) return ip;
  const [head,tail=''] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  return [...left,...Array(Math.max(0,8-left.length-right.length)).fill('0'),...right]
    .slice(0,4).map(part=>parseInt(part,16).toString(16)).join(':');
}
async function networkId(ip,game,secret){
  const encoder=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=await crypto.subtle.sign('HMAC',key,encoder.encode(game+':'+networkPrefix(ip)));
  return Array.from(new Uint8Array(signature),b=>b.toString(16).padStart(2,'0')).join('');
}

async function verify(token,game,ip,secret){
  if(typeof token!=='string' || !token || token.length>2048)return false;
  const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
    method:'POST',body:new URLSearchParams({secret,response:token,remoteip:ip}),
    signal:AbortSignal.timeout(7000)
  });
  if(!response.ok)throw new Error('Turnstile unavailable');
  const proof=await response.json();
  return proof.success===true && proof.hostname==='shyboy.github.io' && proof.action==='rate_'+game;
}

const totals = 'SELECT game, count(*) AS votes, sum(stars) AS points, sum(note != \'\') AS comments FROM reviews WHERE hidden=0';

async function handle(request, env, url, origin) {
  if (request.method === 'OPTIONS') return new Response(null, {status:204});
  const local=url.hostname==='127.0.0.1' && !env.TURNSTILE_SECRET;
  const ip=request.headers.get('CF-Connecting-IP') || (local?'127.0.0.1':'');
  if(!ip)return reply({error:'无法确认请求来源。'},403);
  if (!(await env.READS.limit({key:networkPrefix(ip)})).success) return reply({error:'读取频繁，请稍后重试。'},429);
  if (request.method === 'GET' && url.pathname === '/ratings') {
    const {results} = await env.DB.prepare(totals + ' GROUP BY game').all();
    return reply(results);
  }
  const match = /^\/game\/(0|[1-9]\d{0,4})$/.exec(url.pathname);
  if (!match || Number(match[1]) > LAST_GAME) return reply({error:'游戏不存在'},404);
  if (!origin || request.method !== 'POST' || request.headers.get('Content-Type') !== 'application/json') {
    return reply({error:'请求格式错误'},400);
  }
  const length = Number(request.headers.get('Content-Length'));
  if (!length || length > 6144) return reply({error:'请求长度不正确'},413);
  const body = await request.json().catch(()=>null);
  if (!body || typeof body.key !== 'string' || !/^[a-f0-9]{64}$/.test(body.key) ||
      !['list','save','remove'].includes(body.action)) return reply({error:'无效请求'},400);
  const game = Number(match[1]);
  const owner = await fingerprint(body.key,game);
  const query = (sql, ...args) => env.DB.prepare(sql).bind(...args);
  const ops = [];
  if (body.action !== 'list') {
    if (!(await env.WRITES.limit({key:networkPrefix(ip)})).success) return reply({error:'操作频繁，请一分钟后再试。'},429);
    if (body.action === 'remove') {
      ops.push(query('DELETE FROM reviews WHERE game=? AND owner=? AND hidden=0',game,owner));
    } else {
      const {stars,note,device} = body;
      if (!Number.isInteger(stars) || stars < 1 || stars > 5 || typeof note !== 'string' || note.length > 180 ||
          !['','电脑','手机','平板'].includes(device)) return reply({error:'请选择 1–5 星，短评最多 180 个字符。'},400);
      if (/https?:|www\.|[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/i.test(note)) {
        return reply({error:'请去掉外部链接或特殊控制字符。'},400);
      }
      if(!local) {
        if(!env.TURNSTILE_SECRET || !env.NETWORK_KEY)return reply({error:'评分服务暂未就绪。'},503);
        if(!await verify(body.proof,game,ip,env.TURNSTILE_SECRET))return reply({error:'请重新完成人机验证后再发布。'},403);
      }
      const now=Date.now(), cutoff=now-86400000;
      const network=await networkId(ip,game,env.NETWORK_KEY || 'local-test');
      // D1 batches run in a transaction. An edit retains the original slot and creation time.
      ops.push(query('UPDATE reviews SET network=NULL WHERE network IS NOT NULL AND created<=?',cutoff));
      ops.push(query(`INSERT INTO reviews(game,owner,stars,note,device,created,network,updated)
        SELECT ?,?,?,?,?,?,?,?
        WHERE EXISTS (SELECT 1 FROM reviews WHERE game=? AND owner=?)
           OR (SELECT count(*) FROM reviews WHERE network=? AND created>?) < 2
        ON CONFLICT(game,owner) DO UPDATE SET stars=excluded.stars,note=excluded.note,
        device=excluded.device,updated=excluded.updated WHERE hidden=0`,
        game,owner,stars,note.trim(),device,now,network,now,game,owner,network,cutoff));
    }
  }
  ops.push(query(totals+' AND game=? GROUP BY game',game),
    query("SELECT device,count(*) AS votes,avg(stars) AS score FROM reviews WHERE game=? AND hidden=0 AND device!='' GROUP BY device ORDER BY votes DESC,device",game),
    query('SELECT id,stars,note,device,updated,hidden FROM reviews WHERE game=? AND owner=?',game,owner),
    query("SELECT id,stars,note,device,updated FROM reviews WHERE game=? AND hidden=0 AND note!='' ORDER BY updated DESC,id DESC LIMIT 20",game));
  const [stats,devices,personal,latest] = (await env.DB.batch(ops)).slice(-4);
  const mine = personal.results[0];
  if (!mine && body.action==='save') return reply({error:'这个网络过去 24 小时已为本游戏新增两份评分，请稍后再试。原评分仍可修改。'},429);
  if (mine?.hidden && body.action==='save') return reply({error:'此点评已由管理员隐藏。'},403);
  return reply({devices:devices.results,stats:stats.results[0] || {game, votes:0,points:0,comments:0},mine:mine?.hidden ? null : mine || null,latest:latest.results});
}

export default {
  async fetch(request,env) {
    const origin = request.headers.get('Origin');
    const url = new URL(request.url);
    const allowed = origin===SITE || (origin===DEV && url.hostname==='127.0.0.1');
    if (origin && !allowed) return reply({error:'来源不受支持'},403);
    let res;
    try { res=await handle(request,env,url,origin); }
    catch { res=reply({error:'点评服务暂时不可用，请稍后重试。'},503); }
    if (allowed) {
      res.headers.set('Access-Control-Allow-Origin',origin);
      res.headers.set('Vary','Origin');
      res.headers.set('Access-Control-Allow-Methods','POST,GET,OPTIONS');
      res.headers.set('Access-Control-Allow-Headers','Content-Type');
      res.headers.set('Access-Control-Max-Age','3600');
    }
    return res;
  }
};
