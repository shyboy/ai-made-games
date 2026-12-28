(() => {
  'use strict';
  const one = (selector, parent = document) => parent.querySelector(selector);
  const all = (selector, parent = document) => [...parent.querySelectorAll(selector)];
  const shelf = one('.shelf');
  const cards = all('article', shelf);
  const lookup = new Map(cards.map(card => [card.dataset.id, card]));
  const search = one('#search');
  const sort = one('#sort');
  const dialog = one('#details');
  const hero = one('.hero');
  const scopeMenu = one('#scope-menu');
  const viewTitles = { home:'全部游戏', favorites:'我的收藏', recent:'最近玩过' };
  const scopeLabels = { any:'全部来源', local:'仓库内游戏', external:'其他外部游戏' };
  const features = [
    ['69','EV LOONG','夜闯秋名山，漂移拿高分，还得护住车里的豆腐。'],
    ['71','Echo Squad','前两发骑士会沿原路飞出。第三发，试试让他们同时命中。'],
    ['47','Simon Willison','穿过森林，探索魔法村庄。花上十五分钟，开启一场像素冒险。'],
    ['67','Ant Games','驾驶星际战机，迎战深空中的黑暗。']
  ];
  const title = card => one('h3',card).textContent;
  const picks = {
    solo:['自己放松','一个人也能玩。想随时停下来，试试翻牌或消除。',['14','17','19','48','0','15']],
    friends:['朋友同玩','两人可以拆船票、下棋，三人以上可以用一部手机玩默契问答。',['73','80','72','36','31','40']],
    lab:['动手实验','试着改变一个条件，看看水流、桥梁承重和飞行操控会怎样变化。',['81','65','63','64']]
  };
  const reviews=window.arcadeReviews?.({cards,dialog,title,render,open:card=>detail(card,true)}) || {
    load(){ one('.score-strip').hidden=true;one('.detail-tabs').hidden=true; },
    compare(){return 0;},display(){},rankingNote(){return '评分暂不可用。';}
  };
  const norm = s => s.normalize('NFKC').toLowerCase().replace(/[\s·:：，、。._?-]+/g,'');
  const terms = new Map(cards.map(card => [card, norm([
    card.dataset.title,card.dataset.author,card.dataset.info,one('.cardline',card).textContent,
    one('.extra p',card).textContent,card.dataset.origin==='local'?'仓库内 下载 HTML':'外部游戏',
    ...card.dataset.genre.split(' ').map(id=>one('.filters [data-genre="'+id+'"]').textContent)
  ].join(' '))]));
  let view='home', genre='all', scope='any', index=0, shown=[], toastTimer, volatile=false;
  const key = id => 'ai-arcade.v1.'+id;
  function read(id) {
    try {
      const v = JSON.parse(localStorage.getItem(key(id)) || '[]');
      return Array.isArray(v) ? [...new Set(v.filter(k=>lookup.has(k)))] : [];
    } catch { return []; }
  }
  function store(id, values) {
    try { localStorage.setItem(key(id),JSON.stringify(values)); }
    catch { volatile=true; }
  }
  let saved=new Set(read('favorites')), recent=read('recent');
  function notify(s) {
    const el=one('.toast');
    el.textContent=s; el.hidden=false;
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>{ el.hidden=true; },1800);
  }
  function syncSave(btn,id) {
    const yes=saved.has(id);
    btn.setAttribute('aria-pressed',String(yes));
    btn.setAttribute('aria-label',(yes?'取消收藏 ':'收藏 ')+title(lookup.get(id)));
    if (one('span',btn)) one('span',btn).textContent=yes?'已收藏':'收藏';
  }
  function toggle(id) {
    const add=!saved.has(id);
    if(add) saved.add(id); else saved.delete(id);
    store('favorites',[...saved]);
    syncSave(one('.save',lookup.get(id)),id);
    syncSave(one('#hero-save'),features[index][0]);
    if (dialog.open) syncSave(one('#detail-save'),dialog.dataset.id);
    if(view==='favorites') render();
    if(!dialog.open) notify((add?'已加入我的收藏':'已取消收藏')+(volatile?' · 仅本次有效':''));
    else if(volatile) one('#session-note').hidden=false;
  }
  function remember(id) {
    recent=[id,...recent.filter(k=>k!==id)].slice(0,cards.length);
    store('recent',recent);
    if(view==='recent') render();
  }
  function showFeature(i) {
    index=(i+features.length)%features.length;
    const [id,series,pitch]=features[index];
    const card=lookup.get(id);
    const img=one('.scene');
    if(hero.dataset.feature!==id) {
      if(hero.dataset.feature) {
        img.src=img.dataset['slide'+index] || 'assets/arcade/hero-'+id+'.webp';
        if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
          img.animate([{opacity:.6,transform:'scale(1.02)'},{opacity:1,transform:'scale(1)'}],{duration:400,easing:'ease-out'});
        }
      }
      hero.dataset.feature=id;
    }
    one('h1').textContent=title(card);
    one('#series').textContent=series;
    one('#pitch').textContent=pitch;
    one('#start').href=one('.launch',card).getAttribute('href');
    syncSave(one('#hero-save'),id);
    all('.pips button').forEach((b,k)=>k===index?b.setAttribute('aria-current','true'):b.removeAttribute('aria-current'));
  }
  features.forEach(([id],i)=>{
    const button=document.createElement('button');
    button.setAttribute('aria-label','展示 '+title(lookup.get(id)));
    button.addEventListener('click',()=>showFeature(i));
    one('.pips').append(button);
  });
  one('#prev').onclick=()=>showFeature(index-1);
  one('#next').onclick=()=>showFeature(index+1);
  one('#hero-save').onclick=()=>toggle(features[index][0]);
  one('#start').onclick=()=>remember(features[index][0]);
  hero.addEventListener('keydown',e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();showFeature(index+(e.key==='ArrowRight'?1:-1));
    }
  });
  let touch;
  hero.addEventListener('touchstart',e=>{touch=e.touches.length===1?e.touches[0]:null;},{passive:true});
  hero.addEventListener('touchend',e=>{
    if(!touch)return;
    const dx=e.changedTouches[0].clientX-touch.clientX, dy=e.changedTouches[0].clientY-touch.clientY;
    if(Math.abs(dx)>55 && Math.abs(dx)>Math.abs(dy)*1.6)showFeature(index+(dx>0?-1:1));
    touch=null;
  },{passive:true});
  const setMenu = isOpen=>{
    scopeMenu.hidden=!isOpen;
    one('#scope').setAttribute('aria-expanded',String(isOpen));
  };
  function render(){
    const words=search.value.trim().split(/\s+/).map(norm).filter(Boolean);
    const pick=Object.hasOwn(picks,location.hash.slice(1)) && view==='home' ? picks[location.hash.slice(1)] : null;
    const filters=words.length>0||scope!=='any'||genre!=='all';
    hero.hidden=view!=='home'||words.length>0||!!pick;
    all('.pick-row a').forEach(a=>{
      if(a.hash===location.hash)a.setAttribute('aria-current','true');else a.removeAttribute('aria-current');
    });
    const rating=sort.value==='rating';
    const selection=one('#selection');
    selection.hidden=!rating && !pick;
    one('span',selection).textContent=(pick?pick[1]+' ':'')+(rating?reviews.rankingNote():'');
    one('#selection a').textContent=pick?'退出选集':'恢复默认';
    one('#listtitle').textContent=words.length?'搜索结果':pick?pick[0]:viewTitles[view];
    all('nav a').forEach(el=>{
      if (view===el.dataset.view) el.setAttribute('aria-current','page');
      else el.removeAttribute('aria-current');
    });
    all('.filters button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.genre===genre)));
    one('#scope span').textContent=scopeLabels[scope];
    all('#scope-menu button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scope===scope)));
    const order=pick?pick[2]:view==='recent'?recent:view==='favorites'?[...saved].reverse():null;
    const matches = card => (!order || order.includes(card.dataset.id)) &&
       (scope==='any'||card.dataset.origin===scope) &&
       (genre==='all'||card.dataset.genre.split(' ').includes(genre)) &&
       words.every(word=>terms.get(card).includes(word));
    shown=cards.filter(matches);
    sort.options[0].textContent=view==='recent'?'最近玩过':view==='favorites'?'最近收藏':'推荐排序';
    one('#sorttext').textContent=sort.selectedOptions[0].textContent;
    // The previous static gallery listed recent batches at the end, after the original groups.
    const priority=c=>{const n=Number(c.dataset.id);return n<8?63.1+n/100:n;};
    if(sort.value==='rating'||sort.value==='popular') shown.sort((a,b)=>reviews.compare(a,b,sort.value));
    else if(sort.value==='latest') shown.sort((a,b)=>priority(b)-priority(a));
    else if(sort.value==='name') shown.sort((a,b)=>title(a).localeCompare(title(b),'zh-CN'));
    else if(order) shown.sort((a,b)=>order.indexOf(a.dataset.id)-order.indexOf(b.dataset.id));
    const visible=new Set(shown);
    for(const card of cards) card.hidden=!visible.has(card);
    const current=all('article:not([hidden])',shelf);
    if(shown.some((card,i)=>card!==current[i]))shelf.append(...shown);
    one('#count').textContent=shown.length;
    one('.bar .lucky').disabled=!shown.length;
    one('.empty').hidden=!!shown.length;
    if(!shown.length){
      one('.empty h3').textContent=filters?'没有匹配的游戏':view==='favorites'?'还没有收藏游戏':'还没有游玩记录';
      one('.empty p').textContent=filters?'试试其他关键词，或清除筛选条件。':view==='favorites'?'点击游戏封面上的爱心，把喜欢的游戏留在这里。':'打开游戏后，就能在这里快速找到它。';
      one('#reset').textContent=filters?'清除筛选':'去发现游戏';
    }
    if(dialog.open)one('#details .lucky').hidden=shown.length<2;
  }
  function resetFilters(){
    genre='all';scope='any';sort.value='default';search.value='';
    one('.filters').scrollLeft=0;
    setMenu(false);
  }
  function route(){
    const hash=location.hash.slice(1);
    const linkedCard=/^(game|review)-[0-9]+$/.test(hash) && lookup.get(hash.split('-')[1]);
    if(dialog.open && !linkedCard)dialog.close();
    resetFilters();
    view=Object.hasOwn(viewTitles,hash)?hash:'home';
    if(hash==='ratings')sort.value='rating';
    if(hash==='ad-games'||hash==='ad-title')genre='ads';
    if(hash==='local-title')scope='local';
    if(hash==='external-title')scope='external';
    mobileSearch(false);
    render();
    if(genre!=='all'||scope!=='any'||hash==='ratings'||Object.hasOwn(picks,hash))one('.discovery').scrollIntoView();else window.scrollTo(0,0);
    if(linkedCard)detail(linkedCard,hash.startsWith('review-'));
  }
  function setHash(hash){
    if(location.hash.slice(1)===hash||(!location.hash&&hash==='home'))route();
    else location.hash=hash;
  }
  function filterChange(){
    const hash=Object.hasOwn(picks,location.hash.slice(1))?location.hash.slice(1):view!=='home'?view:genre==='ads'?'ad-games':scope==='local'?'local-title':scope==='external'?'external-title':'home';
    if(location.hash!=='#'+hash)try{history.replaceState(null,'','#'+hash)}catch{}
    render();
  }
  all('nav a,.brand,.discovery a,#selection a').forEach(a=>a.addEventListener('click',e=>{
    if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    e.preventDefault();setHash(a.hash.slice(1));
  }));
  window.addEventListener('hashchange',route);
  one('#reset').onclick=()=>{
    if(genre!=='all'||scope!=='any'||search.value){resetFilters();filterChange();}
    else setHash('home');
  };
  all('.filters button').forEach(b=>b.onclick=()=>{
    genre=b.dataset.genre;
    if (genre==='ads')scope='any';
    filterChange();
    const box=one('.filters'), rect=b.getBoundingClientRect(), edge=box.getBoundingClientRect();
    if(rect.right>edge.right-18)box.scrollLeft+=rect.right-edge.right+24;
    if(rect.left<edge.left+3)box.scrollLeft-=edge.left-rect.left+5;
  });
  one('#scope').onclick=()=>setMenu(scopeMenu.hidden);
  all('#scope-menu button').forEach(btn=>btn.onclick=()=>{
    scope=btn.dataset.scope;
    if(scope!=='any'&&genre==='ads')genre='all';
    setMenu(false);filterChange();one('#scope').focus({preventScroll:true});
  });
  document.addEventListener('click',e=>{if(!e.target.closest('.source'))setMenu(false);});
  sort.onchange=()=>{
    if(location.hash==='#ratings' && sort.value!=='rating')history.replaceState(null,'','#home');
    render();
  };
  function mobileSearch(open) {
    document.body.classList.toggle('searching',open);
    one('#mobile-search use').setAttribute('href',open?'#i-x':'#i-search');
    one('#mobile-search').setAttribute('aria-label',open?'关闭搜索':'搜索游戏');
    if(open)search.focus();
  }
  one('#mobile-search').onclick=()=>{
    if(document.body.classList.contains('searching')){search.value='';mobileSearch(false);render();}
    else mobileSearch(true);
  };
  search.oninput=render;
  document.addEventListener('keydown',e=>{
    if(dialog.open)return;
    if(e.key==='Escape'){
      if(!scopeMenu.hidden){setMenu(false);one('#scope').focus();}
      else {search.value='';search.blur();mobileSearch(false);render();}
    }
    if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.target!==search){
      e.preventDefault();mobileSearch(true);search.select();
    }
  });
  function detail(card,rate=false){
    const {id,title:full,info,author,origin,action}=card.dataset;
    if(/^#(game|review)-/.test(location.hash) && !rate && location.hash!=='#game-'+id){
      try{history.replaceState(null,'','#game-'+id)}catch{}
    }
    dialog.dataset.id=id;
    one('img',dialog).src=one('img',card).src;
    one('#detail-info').textContent=info+'  ·  '+(origin==='local'?'仓库内游戏':'外部游戏');
    one('#detail-title').textContent=full;
    one('#credit').textContent=author?(id==='21'||id==='22'||id==='23'||id==='29'?'发布者：':'作者：')+author:'';
    one('#description').textContent=one('.extra p',card).textContent;
    one('#session-note').hidden=!volatile;
    one('#verify').hidden=!['68','69','70','77','78','79'].includes(id);
    const main=one('.primary',dialog);
    main.href=one('.launch',card).getAttribute('href');
    one('span',main).textContent=action;
    one('.links',dialog).replaceChildren(...all('.links a',card).map(a=>a.cloneNode(true)));
    one('.lucky',dialog).hidden=shown.length<2;
    syncSave(one('#detail-save'),id);
    reviews.display(card,rate);
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
  }
  for(const card of cards) {
    const id=card.dataset.id;
    one('.cardline',card).onclick=()=>detail(card);
    one('.save',card).onclick=()=>toggle(id);
    one('.launch',card).onclick=()=>remember(id);
    syncSave(one('.save',card),id);
  }
  one('.primary',dialog).onclick=()=>remember(dialog.dataset.id);
  one('#detail-save').onclick=()=>toggle(dialog.dataset.id);
  dialog.addEventListener('close',()=>{
    if(/^#(game|review)-/.test(location.hash) && !dialog.open)filterChange();
  });
  one('.close',dialog).onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{
    const box=dialog.getBoundingClientRect();
    if(e.target===dialog && (e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom))dialog.close();
  });
  all('.lucky').forEach(b=>b.onclick=()=>{
    const pool=shown.filter(c=>!dialog.open||dialog.dataset.id!==c.dataset.id);
    if(pool.length) detail(pool[Math.floor(Math.random()*pool.length)]);
  });
  window.addEventListener('storage',e=>{
    if(e.key && !e.key.startsWith('ai-arcade.v1.'))return;
    saved=new Set(read('favorites'));recent=read('recent');
    for(const card of cards)syncSave(one('.save',card),card.dataset.id);
    syncSave(one('#hero-save'),features[index][0]);
    if(dialog.open)syncSave(one('#detail-save'),dialog.dataset.id);
    render();
  });
  showFeature(0);route();reviews.load();
})();
