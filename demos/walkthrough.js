/* Demo-only replay controller. It uses the actual controls of each archived project. */
(() => {
  const query = new URLSearchParams(location.search);
  const mode=query.get('mode'), kind=document.documentElement.dataset.ccDemo;
  const lang=query.get('lang')==='en'?'en':'zh', auto=mode==='auto';
  const send=(index,total,zh,en,done=false)=>parent.postMessage({type:'cc-demo-step',index,total,text:lang==='en'?en:zh,done},'*');
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const visible=e=>e&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
  const find=s=>[...document.querySelectorAll(s)].find(e=>visible(e)&&!e.disabled);
  async function available(s,timeout=8000){for(let i=0;i<timeout;i+=100){let e=find(s);if(e)return e;await sleep(100)}throw new Error(s)}
  const marker=document.createElement('div');
  marker.style.cssText='position:fixed;width:28px;height:28px;border:3px solid #fff;box-shadow:0 0 0 8px #f3b75b80,0 0 20px #0009;border-radius:50%;z-index:2147483647;pointer-events:none;transform:translate(-50%,-50%);opacity:0;transition:left .25s,top .25s,opacity .24s;background:#f3b75b80';
  document.body.append(marker);
  async function tap(s,delay=620){let e=await available(s);e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});await sleep(100);let r=e.getBoundingClientRect();marker.style.left=(r.left+r.width/2)+'px';marker.style.top=(r.top+r.height/2)+'px';marker.style.opacity='1';await sleep(240);e.click();await sleep(delay);marker.style.opacity='0'}
  async function dazi(){
    send(1,5,'从今天的心情开始','Start with a mood');
    await tap('#screen-home .btn',700);await tap('#stateOptions .option-card');await tap('#stateNext');
    send(2,5,'选择场景与同行的搭子','Choose an occasion and companion');
    await tap('#sceneOptions .option-card:nth-child(3)');await tap('#sceneNext');await tap('#buddyOptions .option-card');await tap('#buddyNext');
    send(3,5,'确定穿搭风格','Set a style direction');
    await tap('#styleOptions .option-card');await tap('#styleNext',500);
    send(4,5,'15 秒选品，将商品加入搭案购物篮','Pick products for the basket in 15 seconds');
    await tap('#productGrid .product-card',260);await tap('#categoryTabs .tab:nth-child(2)',260);await tap('#productGrid .product-card',260);await tap('#categoryTabs .tab:nth-child(3)',260);await tap('#productGrid .product-card',260);await tap('#categoryTabs .tab:nth-child(4)',260);await tap('#productGrid .product-card',260);await tap('#finishBtn',850);
    send(5,5,'生成专属搭案和分享海报','Reveal the personal outfit and share poster',true);
    document.querySelector('#resultPoster')?.scrollIntoView({block:'start',behavior:'instant'});
  }
  async function style(){
    send(1,5,'从穿搭场景开始','Choose a styling occasion');
    await tap('#startBtn',650);await tap('.scene-card[data-scene="cafe"]',800);
    send(2,5,'点选三种喜欢的颜色','Pick three favourite colours');
    await tap('.color-bubble[data-color=cream]',350);await tap('.color-bubble[data-color=skyblue]',350);await tap('.color-bubble[data-color=denim]',850);
    send(3,5,'选择风格、关注点和面料','Choose style, priorities and fabric');
    await tap('.pref-options[data-type=style] .pref-option[data-value=minimal]');await tap('.pref-options[data-type=focus] .pref-option[data-value=comfort]');await tap('.pref-options[data-type=fabric] .pref-option[data-value=cotton]');await tap('#continueBtn',750);
    send(4,5,'在衣橱里选择上衣、下装和鞋子','Build an outfit from the wardrobe');
    await tap('.clothes-card[data-item=shirt]');await tap('.clothes-card[data-item=jeans]');await tap('.clothes-card[data-item=sneakers]');await tap('#wardrobeCompleteBtn',1000);
    send(5,5,'生成穿搭人格、推荐搭配和分享结果','Reveal the style profile and recommendations',true);
  }
  async function jr(){
    send(1,3,'加载作品集公开样片（只读）','Load public portfolio sample photos (read-only)');
    await available('.card[data-id] .pick-box',20000);await sleep(600);
    send(2,3,'标记一张想保留的照片','Mark a photo to keep');
    await tap('.card[data-id] .fav',650);
    send(3,3,'进入大图检查照片','Open a full-size preview',true);
    await tap('.card[data-id] img',1000);
  }
  window.ccDemoManual=()=>send(0,0,'自由操作 · 使用作品原版交互','Explore the original interactions',true);
  const run=()=>{if(!auto){window.ccDemoManual();return}
    (kind==='dazi'?dazi():kind==='style'?style():jr()).catch(()=>send(0,0,'演示停在当前步骤，可继续手动操作或重播','Replay paused at the current step. Continue manually or restart.',true))
  }
  if(document.readyState==='complete')setTimeout(run,600);else window.addEventListener('load',()=>setTimeout(run,600),{once:true});
})();
