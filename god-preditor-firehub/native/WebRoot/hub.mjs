export const PAGES=Object.freeze([
 {id:'original-v2',label:'V2',title:'GOD PREDITOR V2',url:'./sites/v2/index.html'},
 {id:'original-v3',label:'V3',title:'GOD PREDITOR V3',url:'./sites/v3/index.html'},
 {id:'premium2',label:'2×',title:'Premium 2× · Паук и огонь',url:'https://miuiproking.github.io/luckyjet-telegram-mini-app/god-preditor-premium2/premium2/?v=flame1'},
 {id:'time-echo',label:'TIME',title:'Lucky Jet Time Echo',url:'https://miuiproking.github.io/MiuiProKing/luckyjet-time-echo/'},
 {id:'orb',label:'ORB',title:'GOD PREDITOR Lucky Jet Orb',url:'https://god-preditor-luckyjet-orb.miuipro1993.chatgpt.site/'},
 {id:'complete',label:'COMPLETE',title:'GOD PREDITOR Complete V2',url:'https://miuiproking.github.io/luckyjet-telegram-mini-app/god-preditor-pro-vip/complete-v2/'},
 {id:'orb-v2',label:'ORB V2',title:'GOD PREDITOR Orb V2',url:'https://god-preditor-luckyjet-orb.miuipro1993.chatgpt.site/v2?v=spider-7'},
]);

export function mountHub(doc=document,win=window){
 const viewport=doc.getElementById('pages'),tabs=doc.getElementById('tabs'),launch=doc.getElementById('launch');
 const panels=new Map(),frames=new Map(),buttons=new Map(),loaded=new Set();
 const KEY='god-preditor-page-v1';let selected=PAGES[0].id,finished=false;
 try{const saved=win.localStorage.getItem(KEY);if(PAGES.some(page=>page.id===saved))selected=saved;}catch{}
 const dismiss=()=>{if(finished)return;finished=true;launch?.classList.add('finished');win.setTimeout(()=>{if(launch)launch.hidden=true;},300);};
 const startupLimit=win.setTimeout(dismiss,8000);
 function select(id){
  if(!panels.has(id))return false;selected=id;
  for(const page of PAGES){const active=page.id===id,panel=panels.get(page.id),frame=frames.get(page.id),button=buttons.get(page.id);panel.classList.toggle('active',active);panel.setAttribute('aria-hidden',String(!active));panel.inert=!active;panel.toggleAttribute('inert',!active);frame.tabIndex=active?0:-1;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;}
  try{win.localStorage.setItem(KEY,id);}catch{}
  if(loaded.has(id))dismiss();
  return true;
 }
 for(const [i,page]of PAGES.entries()){
  const panel=doc.createElement('section');panel.className='page-panel';panel.id='panel-'+page.id;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','tab-'+page.id);
  const frame=doc.createElement('iframe');frame.id='page-'+page.id;frame.title=page.title;frame.loading='eager';frame.setAttribute('allow','autoplay; fullscreen');frame.setAttribute('allowfullscreen','');frame.addEventListener('load',()=>{loaded.add(page.id);if(selected===page.id)dismiss();});frame.src=page.url;panel.append(frame);viewport.append(panel);panels.set(page.id,panel);frames.set(page.id,frame);
  const button=doc.createElement('button');button.type='button';button.className='fire-tab';button.id='tab-'+page.id;button.textContent=page.label;button.title=page.title;button.setAttribute('role','tab');button.setAttribute('aria-label',page.title);button.setAttribute('aria-controls',panel.id);button.style.setProperty('--i',String(i));button.addEventListener('click',()=>select(page.id));tabs.append(button);buttons.set(page.id,button);
 }
 tabs.addEventListener('keydown',event=>{const ix=PAGES.findIndex(p=>p.id===selected);let next;if(event.key==='ArrowRight')next=(ix+1)%PAGES.length;else if(event.key==='ArrowLeft')next=(ix+PAGES.length-1)%PAGES.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=PAGES.length-1;else return;event.preventDefault();select(PAGES[next].id);buttons.get(PAGES[next].id).focus();});
 select(selected);
 win.addEventListener('pagehide',()=>{win.clearTimeout(startupLimit);},{once:true});
 return Object.freeze({select,get selected(){return selected;},frames,panels,buttons});
}

if(typeof document!=='undefined'&&document.getElementById('pages'))mountHub();
