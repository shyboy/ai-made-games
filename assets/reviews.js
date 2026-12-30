'use strict';
window.arcadeReviews = ({cards, dialog, title, render, open}) => {
  const local=location.origin==='http://127.0.0.1:4183';
  const api=local?'http://127.0.0.1:8794':'https://ai-made-games-reviews.tgdream.workers.dev';
  const $ = id => document.getElementById(id);
  const form = $('review-form'), message = $('review-message'), buttons = new Map();
  const scores = new Map(), versions = new Map();
  const hints = ['点星星打分','不推荐','有点失望','还可以','值得一玩','强烈推荐'];
  let status='pending', current, serial=0, saving=false;
  const average = s => s?.votes ? s.points/s.votes : 0;
  const label = s => s?.votes ? average(s).toFixed(1)+' · '+s.votes+' 份评分' : '待评分';
  const make = (tag,text) => {
    const el=document.createElement(tag);
    el.textContent=text;
    return el;
  };
  async function request(path,body) {
    const options = {signal:AbortSignal.timeout(12000),credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'};
    if(body)Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const response=await fetch(api+path,options);
    const data=await response.json();
    if(response.status===404 && body?.action==='list'){
      throw Error('这款游戏的点评暂未开放，可以先试玩，稍后重试。');
    }
    if(!response.ok)throw Error(data.error || '未能完成操作。');
    return data;
  }
  function token(id) {
    const key='ai-arcade.review.'+id;
    const existing=localStorage.getItem(key);
    if(existing && /^[a-f0-9]{64}$/.test(existing))return existing;
    const value=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
    localStorage.setItem(key,value);
    return value;
  }
  for(const card of cards){
    const btn=make('button','');
    btn.className='rate-link';
    btn.onclick=()=>open(card);
    card.append(btn);
    buttons.set(card.dataset.id,btn);
  }
  function paint(){
    let votes=0, comments=0;
    for(const card of cards){
      const id=card.dataset.id, s=scores.get(id), btn=buttons.get(id);
      votes+=s?.votes||0; comments+=s?.comments||0;
      const copy=s?.votes?label(s):s||status==='ready'?'待评分 · 写点评':status==='pending'?'读取中…':'查看点评';
      btn.textContent=copy;
      btn.classList.toggle('rated',!!s?.votes);
      btn.setAttribute('aria-label',title(card)+'，'+copy);
    }
    $('activity').textContent=status==='error'?'评分加载失败，点此重试':votes?votes+' 份评分 · '+comments+' 条短评':status==='ready'?'玩过一款？点星星写下第一条点评':'读取评分中…';
    $('activity').disabled=status!=='error';
    if(['rating','popular'].includes($('sort').value))render();
  }
  async function load(){
    const before=new Map(versions);
    status='pending';paint();
    try{
      const result=await request('/ratings');
      const latest=new Map(result.map(row=>[String(row.game),row]));
      for(const id of buttons.keys()){
        if(versions.get(id)===before.get(id))scores.set(id,latest.get(id));
      }
      status='ready';
    }catch{status='error';}
    paint();
  }
  $('activity').onclick=load;
  function compare(a,b,mode){
    const x=scores.get(a.dataset.id), y=scores.get(b.dataset.id);
    const u=x?.votes||0, v=y?.votes||0;
    if(mode==='popular')return v-u || average(y)-average(x);
    return Number(v>=3)-Number(u>=3) || average(y)-average(x) || v-u;
  }
  for(let n=1;n<=5;n++){
    const l=make('label',''),radio=document.createElement('input');
    radio.type='radio';radio.name='stars';radio.value=n;radio.required=true;
    radio.setAttribute('aria-label',n+' 星，'+hints[n]);
    l.append(radio,make('span','★'));form.querySelector('.stars').append(l);
  }
  function refreshForm(){
    const n=Number(form.elements.stars.value);
    $('score-hint').textContent=hints[n];
    form.querySelectorAll('.stars label').forEach((l,i)=>l.classList.toggle('on',i<n));
    $('chars').textContent=form.elements.note.value.length+' / 180';
  }
  form.oninput=refreshForm;
  function showNotes(data){
    const list=$('notes');
    list.replaceChildren(make('h3',data.stats.comments?'最新短评 · '+data.stats.comments:'还没有短评'));
    for(const row of data.latest){
      const item=document.createElement('div'),head=make('p','★ '+row.stars);
      head.append(make('span',[row.id===data.mine?.id?'我':'匿名玩家',row.device,new Date(row.updated).toLocaleDateString('zh-CN')].filter(Boolean).join(' · ')));
      const report=make('a','反馈');
      report.href='https://github.com/shyboy/ai-made-games/issues/new?title='+encodeURIComponent('点评反馈 · 游戏 '+data.stats.game+' / 短评 '+row.id);
      report.target='_blank';report.rel='noopener noreferrer';
      head.append(report);item.append(head,make('p',row.note));list.append(item);
    }
    if(data.stats.comments>20)list.append(make('p','仅展示最近 20 条短评。'));
  }
  // Request a single-use proof only after the player chooses to publish.
  let scriptReady, cancelProof;
  function loadWidget(){
    if(!scriptReady)scriptReady=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      const timeout=setTimeout(fail,15000);
      function fail(){
        clearTimeout(timeout);
        script.remove();
        scriptReady=null;
        reject(Error('验证组件暂时无法加载，请检查网络后重试。'));
      }
      script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async=true;
      script.onerror=fail;
      script.onload=()=>{clearTimeout(timeout);window.turnstile?resolve(window.turnstile):fail();};
      document.head.append(script);
    });
    return scriptReady;
  }
  async function proof(id,turn){
    const widget=await loadWidget();
    if(turn!==serial || !dialog.open)throw Error('验证已取消。');
    const el=$('verification');
    el.hidden=false;
    el.scrollIntoView({block:'nearest'});
    return new Promise((resolve,reject)=>{
      let ref;
      const timer=setTimeout(()=>finish(null),120000);
      function finish(value){
        clearTimeout(timer);
        cancelProof=null;
        if(ref!=null)widget.remove(ref);
        el.replaceChildren();el.hidden=true;
        if(value)resolve(value);
        else reject(Error('未完成防刷验证，请重试。'));
      }
      cancelProof=()=>finish(null);
      try{
        ref=widget.render(el,{
          sitekey:'0x4AAAAAAHEwgf7dSmnr4yi9',action:'rate_'+id,
          size:el.clientWidth<305?'compact':'normal',theme:'dark',language:'zh-cn',
          callback:finish,'error-callback':()=>{finish(null);return true;},
          'timeout-callback':()=>finish(null),'expired-callback':()=>finish(null)
        });
      }catch{finish(null);}
    });
  }
  dialog.addEventListener('close',()=>{serial++;cancelProof?.();});
  async function sync(action){
    const id=current.dataset.id, turn=++serial, reading=action==='list';
    let key,canEdit=true;
    try{key=token(id);}catch{
      canEdit=false;
      if(!reading){message.textContent='请启用浏览器存储后再提交。';return;}
      key='0'.repeat(64);
    }
    const payload={action,key};
    if(action==='save')Object.assign(payload,{stars:Number(form.elements.stars.value),note:form.elements.note.value,device:form.elements.device.value});
    $('retry').hidden=true;
    saving=!reading;form.inert=true;
    message.textContent=reading?'正在读取点评…':'正在保存…';
    try{
      if(action==='save' && !local){
        message.textContent='正在验证，请稍候…';
        payload.proof=await proof(id,turn);
        if(turn!==serial || !dialog.open)return;
        message.textContent='正在发布评分…';
      }
      const data=await request('/game/'+id,payload);
      if(turn!==serial)return;
      scores.set(id,data.stats);versions.set(id,turn);paint();
      $('score-total').textContent=label(data.stats);
      $('review-tab').textContent='玩家点评'+(data.stats.votes?' · '+data.stats.votes:'');
      const breakdown=$('device-results');
      breakdown.hidden=!data.devices.length;
      breakdown.replaceChildren(...data.devices.map(row=>make('span',row.device+' '+row.score.toFixed(1)+' 分 · '+row.votes+' 份')));
      showNotes(data);
      form.reset();
      if(data.mine){
        form.elements.stars.value=String(data.mine.stars);
        form.elements.device.value=data.mine.device;
        form.elements.note.value=data.mine.note;
      }
      refreshForm();
      $('withdraw').hidden=!data.mine;
      form.querySelector('[type=submit]').textContent=data.mine?'更新点评':'发布评分';
      form.hidden=!canEdit;
      message.textContent=!canEdit?'启用浏览器存储后可以评分。':reading?'':action==='remove'?'已撤回你的评分和短评。':'你的评分已公开，随时可以更新。';
    }catch(error){
      if(turn!==serial)return;
      $('retry').hidden=!reading;
      message.textContent=/[\u4e00-\u9fff]/.test(error.message)?error.message:reading?'暂时读不到点评，仍可正常玩游戏。':'未确认保存结果，请重新打开点评查看。';
    }finally{if(turn===serial){form.inert=false;saving=false;}}
  }
  form.onsubmit=e=>{e.preventDefault();if(!saving)sync('save');};
  $('withdraw').onclick=()=>{if(!saving && confirm('撤回这款游戏的评分和短评？'))sync('remove');};
  $('retry').onclick=()=>sync('list');
  function display(card,rate){
    current=card;serial++;cancelProof?.();saving=false;
    const id=card.dataset.id, s=scores.get(id);
    $('review-tab').textContent='玩家点评'+(s?.votes?' · '+s.votes:'');
    $('about-tab').setAttribute('aria-pressed',String(!rate));
    $('review-tab').setAttribute('aria-pressed',String(rate));
    $('review-pane').hidden=!rate;$('about-pane').hidden=rate;
    dialog.classList.toggle('reviewing',rate);
    dialog.scrollTop=0;
    if(rate){
      $('score-total').textContent=s||status==='ready'?label(s):'玩家评分';
      form.hidden=true;$('device-results').hidden=true;$('notes').replaceChildren();sync('list');
    }
  }
  function changeTab(rate){
    if(rate===!$('review-pane').hidden)return;
    if(/^#(game|review)-/.test(location.hash))history.replaceState(null,'','#'+(rate?'review':'game')+'-'+current.dataset.id);
    display(current,rate);
  }
  $('about-tab').onclick=$('play-again').onclick=()=>changeTab(false);
  $('review-tab').onclick=()=>changeTab(true);
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden && !dialog.open && status!=='pending')load();
  });
  function rankingNote(){
    if(status==='error')return '评分暂时无法加载，可以继续按玩法选游戏。';
    if(status==='pending')return '正在汇总评分…';
    if(![...scores.values()].some(s=>s?.votes))return '还没有玩家评分，当前按推荐顺序展示。玩过后，点卡片下的星星写第一条点评。';
    return '满 3 份评分的游戏优先，再按均分和评分数排列。未评分的排在最后。';
  }
  return {load,compare,display,rankingNote};
};
