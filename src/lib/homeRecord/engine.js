/* Generated from the approved design. */
const CSS="\n:host{color-scheme:light;\n--bg-primary:250 249 245;--bg-secondary:255 255 255;--bg-tertiary:240 238 230;--text-primary:20 20 19;--text-secondary:87 86 79;--text-muted:108 106 101;--border-default:232 230 220;--border-strong:134 132 126;\n--accent-fill:217 119 87;--accent-text:159 66 35;--accent-subtle:255 240 235;--accent-subtle-border:252 203 187;\n--cta-fill:20 20 19;--cta-text:20 20 19;--cta-hover:48 48 46;--cta-subtle:242 240 233;--cta-subtle-border:209 207 197;--on-cta:255 255 255;\n--success-text:0 114 40;--success-subtle:231 249 232;--danger-text:184 0 52;--danger-subtle:255 239 239;--danger-subtle-border:253 200 201;--warning-text:126 100 0;--warning-subtle:251 243 221;--info-text:0 88 179;--info-subtle:236 244 255;\n--focus-ring:159 66 35;--viz-1:134 54 26;--viz-2:53 67 173;--viz-5:143 98 0;--viz-8:105 105 100}\n:host([data-theme=\"dark\"]){color-scheme:dark;\n--bg-primary:20 20 19;--bg-secondary:37 37 35;--bg-tertiary:52 52 49;--text-primary:250 249 245;--text-secondary:193 192 182;--text-muted:176 175 168;--border-default:83 83 79;--border-strong:146 144 137;\n--accent-text:255 176 150;--accent-subtle:69 35 24;--accent-subtle-border:127 66 46;\n--cta-fill:250 249 245;--cta-text:250 249 245;--cta-hover:222 220 211;--cta-subtle:48 48 46;--cta-subtle-border:90 89 84;--on-cta:20 20 19;\n--success-text:80 233 111;--success-subtle:25 53 29;--danger-text:255 162 167;--danger-subtle:69 33 36;--danger-subtle-border:128 62 68;--warning-text:255 214 0;--warning-subtle:55 45 7;--info-text:141 196 255;--info-subtle:23 47 72;\n--focus-ring:255 176 150;--viz-1:217 119 87;--viz-2:112 130 255;--viz-5:226 167 59;--viz-8:174 173 165}\n@media (prefers-color-scheme:dark){:host(:not([data-theme=\"light\"])){color-scheme:dark;\n--bg-primary:20 20 19;--bg-secondary:37 37 35;--bg-tertiary:52 52 49;--text-primary:250 249 245;--text-secondary:193 192 182;--text-muted:176 175 168;--border-default:83 83 79;--border-strong:146 144 137;\n--accent-text:255 176 150;--accent-subtle:69 35 24;--accent-subtle-border:127 66 46;\n--cta-fill:250 249 245;--cta-text:250 249 245;--cta-hover:222 220 211;--cta-subtle:48 48 46;--cta-subtle-border:90 89 84;--on-cta:20 20 19;\n--success-text:80 233 111;--success-subtle:25 53 29;--danger-text:255 162 167;--danger-subtle:69 33 36;--danger-subtle-border:128 62 68;--warning-text:255 214 0;--warning-subtle:55 45 7;--info-text:141 196 255;--info-subtle:23 47 72;\n--focus-ring:255 176 150;--viz-1:217 119 87;--viz-2:112 130 255;--viz-5:226 167 59;--viz-8:174 173 165}}\n*{box-sizing:border-box}\n.vk{height:100%;scroll-padding-top:env(safe-area-inset-top,0px)}\n.vk{margin:0;min-height:100%;background:rgb(var(--bg-primary));color:rgb(var(--text-primary));font:14px/1.5 \"Vireek Sans\",system-ui,sans-serif;font-variant-numeric:tabular-nums;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px);scrollbar-gutter:stable;overscroll-behavior:none}\n:lang(fa){font-family:\"Vazirmatn\",\"Vireek Sans\",system-ui,sans-serif}\n::selection{background:rgb(var(--cta-subtle-border))}\n:focus-visible{outline:2px solid rgb(var(--focus-ring));outline-offset:2px}\n.skip{position:absolute;inset-inline-start:8px;top:-60px;background:rgb(var(--bg-secondary));padding:8px 12px;border-radius:8px;z-index:9}.skip:focus{top:8px}\nheader{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;padding:16px 24px;border-bottom:1px solid rgb(var(--border-default))}\nh1{font:600 20px/1.3 \"Vireek Sans\";margin:0}:lang(fa) h1{font-family:\"Vazirmatn\"}\n.sub{color:rgb(var(--text-secondary));font-size:13px;margin:2px 0 0}\n.bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}\nselect,button{font:inherit;color:inherit}\nselect{background:rgb(var(--bg-secondary));border:1px solid rgb(var(--border-strong));border-radius:8px;min-height:44px;padding:0 8px}\n.btn{min-height:44px;padding:0 16px;border-radius:8px;border:1px solid rgb(var(--border-strong));background:rgb(var(--bg-secondary));cursor:pointer;font-weight:500;transition:opacity 120ms cubic-bezier(.16,1,.3,1)}\n.btn:hover{background:rgb(var(--bg-tertiary))}.btn[disabled]{opacity:.5;cursor:not-allowed}\n.btn.p{background:rgb(var(--cta-fill));color:rgb(var(--on-cta));border-color:transparent}.btn.p:hover{background:rgb(var(--cta-hover))}\n.btn.g{border-color:transparent;background:none}\nnav[role=tablist]{display:flex;gap:4px;overflow-x:auto;padding:8px 24px;border-bottom:1px solid rgb(var(--border-default))}\n[role=tab]{min-height:44px;padding:0 14px;border-radius:8px;border:0;background:none;cursor:pointer;white-space:nowrap;color:rgb(var(--text-secondary));font-weight:500}\n[role=tab][aria-selected=true]{background:rgb(var(--cta-subtle));color:rgb(var(--cta-text));box-shadow:inset 0 0 0 1px rgb(var(--cta-subtle-border))}\nmain{max-width:1200px;margin:0 auto;padding:24px;display:grid;gap:16px}\n.card{background:rgb(var(--bg-secondary));border:1px solid rgb(var(--border-default));border-radius:12px;padding:20px;box-shadow:0 1px 1px rgb(20 20 19/.03),0 6px 20px -14px rgb(20 20 19/.22);min-width:0}\n.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}\nh2{font:600 16px/1.3 \"Vireek Sans\";margin:0 0 4px}h3{font:600 14px/1.3 \"Vireek Sans\";margin:0}:lang(fa) h2,:lang(fa) h3{font-family:\"Vazirmatn\"}\n.big{font:500 48px/1 \"Source Serif 4\",serif}:lang(fa) .big{font-family:\"Vazirmatn\";font-weight:600}\n.note{font-size:13px;color:rgb(var(--text-secondary))}.cap{font-size:12px;color:rgb(var(--text-muted))}\n.chip{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:500;padding:2px 8px;border-radius:6px;border:1px solid transparent}\n.chip.ok{background:rgb(var(--success-subtle));color:rgb(var(--success-text))}\n.chip.wn{background:rgb(var(--warning-subtle));color:rgb(var(--warning-text))}\n.chip.bad{background:rgb(var(--danger-subtle));color:rgb(var(--danger-text))}\n.chip.in{background:rgb(var(--info-subtle));color:rgb(var(--info-text))}\n.chip.live{background:rgb(var(--accent-subtle));color:rgb(var(--accent-text));border-color:rgb(var(--accent-subtle-border))}\ntable{width:100%;border-collapse:collapse}th,td{text-align:start;padding:10px 8px;border-bottom:1px solid rgb(var(--border-default));vertical-align:top}\nth{font-size:12px;font-weight:500;color:rgb(var(--text-muted))}td.n,th.n{text-align:end}\n.wrap{overflow-x:auto}\n.meter{height:8px;border-radius:4px;background:rgb(var(--bg-tertiary));overflow:hidden}.meter i{display:block;height:100%;background:rgb(var(--viz-2));transform-origin:left;transform:scaleX(var(--v))}\n:host([dir=rtl]) .meter i{transform-origin:right}\n.tl{list-style:none;margin:0;padding:0}.tl li{display:grid;grid-template-columns:88px 1fr;gap:12px;padding:10px 0;border-bottom:1px solid rgb(var(--border-default))}\n.alert{border-radius:12px;padding:16px;border:1px solid rgb(var(--danger-subtle-border));background:rgb(var(--danger-subtle))}\n.alert h3{color:rgb(var(--danger-text))}\n.sw{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:44px}\n.sw input{width:24px;height:24px;accent-color:rgb(var(--cta-fill))}\n.blk{border:1px dashed rgb(var(--border-strong));border-radius:12px;padding:24px;text-align:start}\n.dev{position:fixed;inset-inline-end:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));width:min(380px,calc(100% - 24px));max-height:70vh;overflow:auto;z-index:5;background:rgb(var(--bg-secondary));border:1px solid rgb(var(--border-strong));border-radius:16px;padding:16px}\n.dev pre{white-space:pre-wrap;font:12px ui-monospace,monospace;margin:8px 0 0}\n.orb{vertical-align:middle}\n.srow{display:grid;grid-template-columns:1fr 96px 72px 72px;gap:8px;align-items:center;width:100%;height:48px;padding:0 8px;border:0;border-bottom:1px solid rgb(var(--border-default));background:none;text-align:start;cursor:pointer;font:inherit;color:inherit}.srow:hover{background:rgb(var(--bg-tertiary))}\n#vp{height:480px;overflow:auto;border:1px solid rgb(var(--border-default));border-radius:8px;position:relative}#sp{position:relative}#rw{position:absolute;inset-inline:0;top:0}\n.fil{display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin-block:12px}.fil input[type=search]{min-height:44px;border-radius:8px;border:1px solid rgb(var(--border-strong));background:rgb(var(--bg-secondary));color:inherit;padding:0 12px;min-width:220px;font:inherit}\n@keyframes rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}\nmain>*{animation:rise 280ms cubic-bezier(.16,1,.3,1) both}main>*:nth-child(2){animation-delay:90ms}main>*:nth-child(3){animation-delay:180ms}\n@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}\n@media (forced-colors:active){.chip,.card{border:1px solid CanvasText}.meter i{background:Highlight}}\n@media (max-width:767px){main,header,nav[role=tablist]{padding-inline:16px}.tl li{grid-template-columns:1fr}.big{font-size:40px}}\n@media print{header .bar,nav,.dev,.btn{display:none}.vk{background:#fff}}\n";
const HTML="\n\n<header>\n <div><h1 id=\"ttl\"></h1><p class=\"sub\" id=\"sub\"></p></div>\n <div class=\"bar\" id=\"bar\"></div>\n</header>\n<nav role=\"tablist\" id=\"tabs\"></nav>\n<main id=\"main\" tabindex=\"-1\" aria-live=\"off\"></main>\n\n";
export function mountHomeRecord(root,DATA,opts){
root.innerHTML="<style>"+CSS+"</style><div class=\"vk\">"+HTML+"</div>";


/* ---------- seeded data ---------- */
const nowD=new Date();const NOW_Y=nowD.getFullYear()+nowD.getMonth()/12;const CY=nowD.getFullYear();
/* ---------- pure model ---------- */
const W={equip:.4,safety:.25,energy:.15,maint:.2};
function model(D){
 const eq=D.equip.map(e=>{const age=Math.max(0,NOW_Y-e.y),left=Math.max(0,e.y+e.life-NOW_Y),frac=Math.min(1,left/e.life),due=Math.max(CY+1,e.y+e.life);
  return {...e,age,left,frac,due,stat:frac<.1?'bad':frac<.3?'wn':'ok'}});
 const n=eq.length||1;
 const comp={equip:Math.round(100*eq.reduce((s,e)=>s+e.frac,0)/n),safety:D.safety??null,energy:D.energyScore??null,maint:Math.round(100*eq.filter(e=>e.last&&Date.now()-Date.parse(e.last)<400*864e5).length/n)};
 const used=Object.keys(W).filter(k=>comp[k]!==null),ws=used.reduce((s,k)=>s+W[k],0);
 const score=Math.round(used.reduce((s,k)=>s+W[k]*comp[k],0)/ws);
 const plan=eq.filter(e=>e.lo!==null&&e.due<=CY+10).sort((a,b)=>a.due-b.due);
 const byYear={};for(let y=CY+1;y<=CY+10;y++)byYear[y]={lo:0,hi:0};
 plan.forEach(e=>{byYear[e.due].lo+=e.lo;byYear[e.due].hi+=e.hi});
 const tot=plan.reduce((s,e)=>({lo:s.lo+e.lo,hi:s.hi+e.hi}),{lo:0,hi:0});
 const drops=eq.filter(e=>e.stat!=='ok').map(e=>({e,pts:Math.round(W.equip/ws*(100*(1-e.frac))/n)}));
 return {eq,comp,score,range:[Math.max(0,score-6),Math.min(100,score+6)],plan,byYear,tot,drops};
}
const M=model(DATA);
const SITES=DATA.sites;
/* ---------- i18n ---------- */
const I18N={en:{
 title:'Home record and 10-year plan',sub:'Rivera Home Services · Austin · Updated Sat 19 Dec, 10:42',skip:'Skip to content',
 tab:{record:'Record',health:'Health',capital:'Capital plan',maint:'Maintenance',telemetry:'Sensors and energy',passport:'Passport',twin:'System map',sites:'Portfolio'},
 s:{title:'Site portfolio',note:'1,200 sites across two locations. Open a site to see its record.',search:'Search by address or ID',all:'All locations',urg:'Urgent safety only',sort:'Sort',byScore:'Lowest health first',byBuilt:'Oldest first',n:n=>`${n} results`,none:'No sites match these filters. Clear a filter or try another address.',score:'Health',built:'Built',urgent:'Urgent'},
 lang:'Language',theme:'Theme',role:'Role',roles:{owner:'Owner',technician:'Technician',csr:'Office (CSR)'},light:'Light',dark:'Dark',auto:'System',
 eq:{furnace:'Furnace',ac:'AC condenser',wh:'Water heater',panel:'Electrical panel',tstat:'Smart thermostat',sump:'Sump pump'},
 age:'Age',left:'Years left',warr:'Warranty',last:'Last service',status:'Status',ok:'Good',wn:'Plan soon',bad:'Near end of life',expired:'ended',
 timeline:'Full history',kinds:{job:'Job',inspection:'Inspection',report:'Report'},more:'Show 10 more',shown:(a,b)=>`Showing ${a} of ${b}`,
 recTitle:'20-year-old home · 6 systems · 45 events',recNote:'Owners: 2. The newest owner sees the full history; the previous owner keeps their own invoices.',
 rival:'Installed by another company. Service history may be incomplete.',
 hs:'Home health score',est:'Estimated',meas:'Measured',range:r=>`Likely range ${r[0]}–${r[1]}`,
 formula:'How it is calculated',comps:{equip:'Equipment life left',safety:'Safety',energy:'Energy use vs. baseline',maint:'Recent maintenance'},
 whyDrop:'Why the score is lower',drop:{safety:'2 urgent safety alerts are open.'},pts:n=>`−${n} points`,
 capTitle:'10-year capital plan',capNote:'Replacement years use typical life. Costs are ranges, not quotes.',
 total:`Total ${new Date().getFullYear()+1}–${new Date().getFullYear()+10}`,year:'Year',cost:'Cost range',item:'Item',repair:'Repair',replace:'Replace',
 capAct:'Prepare customer preview',capDone:'Preview ready. Nothing is sent until the customer accepts.',
 chartSum:(a,b)=>`Estimated spending ${new Date().getFullYear()+1}–${new Date().getFullYear()+10}: ${a} to ${b}.`,showTable:'Show data table',hideTable:'Hide data table',
 energyImpact:'Energy effect',fin:'Financing options are shown in the customer preview.',
 pm:'Preventive maintenance',pmNote:'Suggested visits come from each system’s age and last service.',pmAct:'Offer maintenance plan',pmDone:'Offer prepared for customer approval.',
 next:'Next visit',tel:'Sensors and energy',telNote:'15 alerts in the last 30 days: 2 urgent, 5 warnings, 8 info.',
 conflict:'Sensors disagree',conflictT:(a,b)=>`${a} and ${b} differ by 13°F. Check placement before acting.`,
 kwh:'Monthly electricity (kWh)',base:'Baseline (dashed)',save:n=>`About ${n} kWh less than baseline this year (Estimated).`,consent:'Sensor data is used only with the owner’s consent.',
 safety:'Safety',coT:'Carbon monoxide reading is high',coB:'Open windows and leave the house. Then call 911. Do not wait for a technician.',gasT:'Possible gas smell reported',gasB:'Leave the house, avoid switches, and call your gas company or 911 from outside.',
 safeAct:'Mark as handled',safeDone:'Recorded. A technician follow-up is created.',
 pass:'Home Passport',passNote:'A shareable summary for a sale or an insurer. The owner decides what is shown.',
 share:{equip:'Equipment and ages',history:'Service history',plan:'Capital plan costs',address:'Full street address',people:'Owner names'},
 masked:'Hidden',passAct:'Copy Passport summary',passDone:'Copied. Hidden fields are not included.',passBlock:'Turn on at least one item to share.',
 twin:'System map',twinNote:'Simple view of what depends on what.',dep:{hvac:'Heating and cooling',water:'Water',power:'Power'},
 dependsOn:'depends on',
 disc:'Sarah may be wrong; check important items.',why:'Why am I seeing this?',whyT:'Built from install year, typical life and last service. No hidden inputs.',
 up:'Helpful',dn:'Not helpful',fb:'Thanks. Feedback saved on this page only.',
 denied:'You do not have access to costs.',deniedWho:'Ask an owner or admin to give you the “view pricing” permission.',
 st:{normal:'Normal',loading:'Loading',empty:'Empty',error:'Error',offline:'Offline',stale:'Stale'},
 stLoad:'Loading…',stEmpty:'No equipment recorded for this site. Add the first system to start its history.',stErr:'Could not load this section. The rest of the page still works. Try again.',stOff:'You are offline. Showing the last saved data.',stStale:'Data is from yesterday. Refresh to update.',retry:'Retry',
 sim:'Simulate section state',dev:'Inspector',selfcheck:'selfCheck()',contrast:'Contrast (WCAG)',
 events:'Analytics events (contract)',
 hours:'h'},
fa:{
 title:'رکورد خانه و برنامه‌ی ۱۰ ساله',sub:'Rivera Home Services · آستین · به‌روزرسانی شنبه ۱۹ دسامبر، ۱۰:۴۲',skip:'پرش به محتوا',
 tab:{record:'سابقه',health:'سلامت',capital:'برنامه‌ی سرمایه',maint:'نگهداری',telemetry:'سنسور و انرژی',passport:'Passport',twin:'نقشه‌ی سیستم‌ها',sites:'پورتفوی'},
 s:{title:'پورتفوی سایت‌ها',note:'۱٬۲۰۰ سایت در دو لوکیشن. برای دیدن رکورد، یک سایت را باز کنید.',search:'جستجو با آدرس یا شناسه',all:'همه‌ی لوکیشن‌ها',urg:'فقط ایمنی فوری',sort:'مرتب‌سازی',byScore:'کمترین سلامت اول',byBuilt:'قدیمی‌ترین اول',n:n=>`${n} نتیجه`,none:'سایتی با این فیلترها پیدا نشد. یک فیلتر را بردارید یا آدرس دیگری را جستجو کنید.',score:'سلامت',built:'سال ساخت',urgent:'فوری'},
 lang:'زبان',theme:'پوسته',role:'نقش',roles:{owner:'مالک',technician:'تکنسین',csr:'پشتیبان دفتر'},light:'روشن',dark:'تیره',auto:'سیستم',
 eq:{furnace:'کوره',ac:'کندانسور کولر',wh:'آب‌گرمکن',panel:'تابلو برق',tstat:'ترموستات هوشمند',sump:'پمپ زیرزمین'},
 age:'سن',left:'سال باقی‌مانده',warr:'گارانتی',last:'آخرین سرویس',status:'وضعیت',ok:'خوب',wn:'به‌زودی برنامه‌ریزی کنید',bad:'نزدیک پایان عمر',expired:'تمام شد',
 timeline:'تاریخچه‌ی کامل',kinds:{job:'کار',inspection:'بازرسی',report:'گزارش'},more:'۱۰ مورد بیشتر',shown:(a,b)=>`${a} از ${b} نمایش داده شد`,
 recTitle:'خانه‌ی ۲۰ ساله · ۶ سیستم · ۴۵ رویداد',recNote:'مالکان: ۲. مالک جدید کل تاریخچه را می‌بیند؛ مالک قبلی فقط فاکتورهای خودش را نگه می‌دارد.',
 rival:'نصب‌شده توسط شرکت دیگر. ممکن است سابقه‌ی سرویس کامل نباشد.',
 hs:'امتیاز سلامت خانه',est:'برآوردی',meas:'اندازه‌گیری‌شده',range:r=>`بازه‌ی محتمل ${r[0]} تا ${r[1]}`,
 formula:'نحوه‌ی محاسبه',comps:{equip:'عمر باقی‌مانده‌ی تجهیزات',safety:'ایمنی',energy:'مصرف انرژی نسبت به پایه',maint:'نگهداری اخیر'},
 whyDrop:'چرا امتیاز پایین‌تر است',drop:{safety:'۲ هشدار ایمنی فوری باز است.'},pts:n=>`−${n} امتیاز`,
 capTitle:'برنامه‌ی سرمایه‌ی ۱۰ ساله',capNote:'سال تعویض بر اساس عمر معمول است. هزینه‌ها بازه‌اند، نه قیمت قطعی.',
 total:'مجموع ۱۰ سال آینده',year:'سال',cost:'بازه‌ی هزینه',item:'مورد',repair:'تعمیر',replace:'تعویض',
 capAct:'آماده‌سازی پیش‌نمایش مشتری',capDone:'پیش‌نمایش آماده است. تا تأیید مشتری چیزی ارسال نمی‌شود.',
 chartSum:(a,b)=>`هزینه‌ی برآوردی ۱۰ سال آینده: از ${a} تا ${b}.`,showTable:'نمایش جدول داده',hideTable:'پنهان‌کردن جدول',
 energyImpact:'اثر بر انرژی',fin:'گزینه‌های تأمین مالی در پیش‌نمایش مشتری نشان داده می‌شود.',
 pm:'نگهداری پیشگیرانه',pmNote:'زمان‌های پیشنهادی از سن هر سیستم و آخرین سرویس می‌آیند.',pmAct:'پیشنهاد طرح نگهداری',pmDone:'پیشنهاد برای تأیید مشتری آماده شد.',
 next:'سرویس بعدی',tel:'سنسور و انرژی',telNote:'۱۵ هشدار در ۳۰ روز گذشته: ۲ فوری، ۵ هشدار، ۸ اطلاع.',
 conflict:'سنسورها ناهماهنگ‌اند',conflictT:(a,b)=>`${a} و ${b} حدود ۱۳ درجه‌ی فارنهایت اختلاف دارند. قبل از اقدام جای نصب را بررسی کنید.`,
 kwh:'برق ماهانه (کیلووات‌ساعت)',base:'مبنا (خط‌چین)',save:n=>`امسال حدود ${n} کیلووات‌ساعت کمتر از مبنا (برآوردی).`,consent:'داده‌ی سنسور فقط با رضایت مالک استفاده می‌شود.',
 safety:'ایمنی',coT:'عدد مونوکسید کربن بالاست',coB:'پنجره‌ها را باز کنید و از خانه خارج شوید. سپس با ۹۱۱ تماس بگیرید. منتظر تکنسین نمانید.',gasT:'گزارش احتمال بوی گاز',gasB:'از خانه خارج شوید، به کلیدها دست نزنید و از بیرون با شرکت گاز یا ۹۱۱ تماس بگیرید.',
 safeAct:'ثبت به‌عنوان رسیدگی‌شده',safeDone:'ثبت شد. پیگیری تکنسین ساخته شد.',
 pass:'Passport خانه',passNote:'خلاصه‌ی قابل‌اشتراک برای فروش یا بیمه. مالک تعیین می‌کند چه چیزی دیده شود.',
 share:{equip:'تجهیزات و سن آن‌ها',history:'سابقه‌ی سرویس',plan:'هزینه‌ی برنامه‌ی سرمایه',address:'آدرس کامل',people:'نام مالکان'},
 masked:'پنهان',passAct:'کپی خلاصه‌ی Passport',passDone:'کپی شد. موارد پنهان در آن نیست.',passBlock:'حداقل یک مورد را برای اشتراک روشن کنید.',
 twin:'نقشه‌ی سیستم‌ها',twinNote:'نمای ساده از اینکه چه چیزی به چه چیزی وابسته است.',dep:{hvac:'گرمایش و سرمایش',water:'آب',power:'برق'},
 dependsOn:'وابسته به',
 disc:'Sarah ممکن است اشتباه کند؛ موارد مهم را بررسی کنید.',why:'چرا این را می‌بینم؟',whyT:'از سال نصب، عمر معمول و آخرین سرویس ساخته شده. ورودی پنهانی نیست.',
 up:'مفید بود',dn:'مفید نبود',fb:'ممنون. بازخورد فقط روی همین صفحه ثبت شد.',
 denied:'به هزینه‌ها دسترسی ندارید.',deniedWho:'از مالک یا مدیر بخواهید مجوز «مشاهده‌ی قیمت» را بدهد.',
 st:{normal:'عادی',loading:'در حال بارگذاری',empty:'خالی',error:'خطا',offline:'آفلاین',stale:'قدیمی'},
 stLoad:'در حال بارگذاری…',stEmpty:'برای این سایت تجهیزی ثبت نشده. اولین سیستم را اضافه کنید تا تاریخچه شروع شود.',stErr:'این بخش بارگذاری نشد. بقیه‌ی صفحه سالم است. دوباره تلاش کنید.',stOff:'آفلاین هستید. آخرین داده‌ی ذخیره‌شده نمایش داده می‌شود.',stStale:'داده مربوط به دیروز است. برای به‌روزرسانی تازه‌سازی کنید.',retry:'تلاش دوباره',
 sim:'شبیه‌سازی وضعیت بخش',dev:'بازرس',selfcheck:'selfCheck()',contrast:'کنتراست (WCAG)',
 events:'رویدادهای تحلیلی (قرارداد)',
 hours:'ساعت'}};
Object.assign(I18N.en,{recNote:'The full service history for this home.',noSensor:'No sensors are connected yet. Readings and safety alerts will appear here.'});
Object.assign(I18N.fa,{recNote:'سابقه‌ی کامل سرویس این خانه.',noSensor:'هنوز حسگری وصل نیست. داده‌ها و هشدارهای ایمنی اینجا نمایش داده می‌شوند.'});
Object.assign(I18N.en.s,{note:'Open a home to see its record.'});Object.assign(I18N.fa.s,{note:'برای دیدن پرونده، یک خانه را باز کنید.'});
Object.assign(I18N.en,{sev:{high:'High',medium:'Medium',low:'Low'},noAlerts:'No open sensor alerts for this home.',noEnergy:'No energy readings recorded yet.',prevYear:'Dashed line: same month, previous year.',capOpen:'Open full capital plan'});
Object.assign(I18N.fa,{sev:{high:'شدید',medium:'متوسط',low:'کم'},noAlerts:'هشدار باز حسگر برای این خانه وجود ندارد.',noEnergy:'هنوز مصرف انرژی ثبت نشده است.',prevYear:'خط‌چین: همان ماه در سال قبل.',capOpen:'بازکردن برنامه‌ی کامل سرمایه'});
Object.assign(I18N.en,{clash:'Sensors disagree',clashText:'Readings point in opposite directions. Check on site before acting.'});
Object.assign(I18N.fa,{clash:'سنسورها ناهماهنگ‌اند',clashText:'داده‌ها جهت مخالف نشان می‌دهند. پیش از اقدام، در محل بررسی کنید.'});
/* ---------- state ---------- */
const S={lang:opts.lang,theme:opts.theme,tab:'record',role:opts.role,more:10,sim:{},dev:false,showTbl:false,done:{},share:{equip:true,history:true,plan:false,address:false,people:false},fb:'',q:'',loc:'all',urg:false,sort:'score'};
const TABS=['record','health','capital','maint','telemetry','passport','twin','sites'];
const EVENTS=[];
function track(n,p){EVENTS.push({n:'home_'+n,p:p||{}});if(EVENTS.length>20)EVENTS.shift()}
const t=()=>I18N[S.lang];
const loc=()=>S.lang==='fa'?'fa-IR':'en-US';
const money=n=>new Intl.NumberFormat(loc(),{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);
const num=n=>new Intl.NumberFormat(loc()).format(n);
const date=ms=>new Intl.DateTimeFormat(loc(),{dateStyle:'medium',timeZone:undefined}).format(ms);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const $=s=>root.querySelector(s);
const canCost=()=>S.role!=='technician';
/* ---------- orb ---------- */
function orb(state,px){const s={idle:[6,10,12,10,6],listening:[14,8,4,8,14],thinking:[4,7,10,13,16],speaking:[8,14,18,14,8],handoff:[16,13,10,7,4],emergency:[16,16,16,16,16],offline:[2,2,2,2,2]}[state];
 const col=state==='emergency'?'var(--danger-text)':'var(--cta-fill)';
 const bars=(px<=24?[1,2,3]:[0,1,2,3,4]).map((i,j)=>{const h=s[i],c=(i===2&&state!=='emergency'&&state!=='offline')?'var(--accent-fill,217 119 87)':null;
  return `<rect x="${6+j*(px<=24?7:5)+(px<=24?4:0)}" y="${20-h/2}" width="3" height="${h}" rx="1.5" fill="rgb(${c||col})"/>`}).join('');
 return `<svg class="orb" width="${px}" height="${px}" viewBox="0 0 40 40" role="img" aria-label="Sarah: ${state}"><circle cx="20" cy="20" r="18" fill="rgb(var(--bg-tertiary))" stroke="rgb(${state==='emergency'?'var(--danger-text)':'var(--border-strong)'})" stroke-width="${state==='emergency'?3:1}"/>${bars}${state==='offline'?'<path d="M10 30L30 10" stroke="rgb(var(--text-muted))" stroke-width="2"/>':''}</svg>`}
/* ---------- section state wrapper ---------- */
function wrap(id,render){const st=S.sim[id]||'normal',T=t();
 try{
 if(st==='loading')return `<div class="card" aria-busy="true"><p class="note">${T.stLoad}</p><div style="height:160px" class="meter"></div></div>`;
 if(st==='empty')return `<div class="card blk"><p>${T.stEmpty}</p></div>`;
 if(st==='error')return `<div class="card"><p role="alert">${T.stErr}</p><button class="btn" data-a="retry" data-id="${id}">${T.retry}</button></div>`;
 const bn=st==='offline'?`<p class="chip wn">${T.stOff}</p>`:st==='stale'?`<p class="chip in">${T.stStale}</p>`:'';
 return bn+render()}catch(e){return `<div class="card"><p role="alert">${T.stErr}</p></div>`}}
const disc=()=>`<p class="cap">${t().disc} <button class="btn g" data-a="why" style="min-height:44px">${t().why}</button> ${S.why?`<span class="note">${t().whyT}</span>`:''}</p>`;
const stChip=e=>`<span class="chip ${e.stat}">${e.stat==='ok'?'●':e.stat==='wn'?'▲':'■'} ${t()[e.stat]}</span>`;
/* ---------- views ---------- */
function vRecord(){const T=t();
 const rows=M.eq.map(e=>`<tr><th scope="row">${e.name}</th><td class="n">${num(+e.age.toFixed(0))}</td><td class="n">${num(+e.left.toFixed(0))}</td><td>${!e.warr?'—':e.warr>=CY?num(e.warr).replace(/[,٬]/g,''):T.expired}</td><td>${e.last?date(Date.parse(e.last)):'—'}</td><td>${stChip(e)}</td></tr>`).join('');
 const ev=DATA.ev.slice(0,S.more).map(x=>`<li><span class="note">${date(x.d)}</span><span><b>${T.kinds[x.k]}</b> · ${x.e}</span></li>`).join('');
 return `<section class="card"><h2>${DATA.title}</h2><p class="note">${T.recNote}</p><div class="wrap"><table><thead><tr><th></th><th class="n">${T.age}</th><th class="n">${T.left}</th><th>${T.warr}</th><th>${T.last}</th><th>${T.status}</th></tr></thead><tbody>${rows}</tbody></table></div></section>
 <section class="card"><h2>${T.timeline}</h2><ul class="tl">${ev}</ul><p class="cap" role="status">${T.shown(Math.min(S.more,DATA.ev.length),DATA.ev.length)}</p>${S.more<DATA.ev.length?`<button class="btn" data-a="more">${T.more}</button>`:''}</section>`}
function vHealth(){const T=t(),c=M.comp;
 const bars=Object.keys(W).map(k=>`<div style="margin-block:12px"><div style="display:flex;justify-content:space-between"><span>${T.comps[k]} <span class="cap">${Math.round(W[k]*100)}%</span></span><b>${c[k]===null?'—':num(c[k])}</b></div><div class="meter" role="img" aria-label="${T.comps[k]} ${c[k]??'—'}"><i style="--v:${(c[k]??0)/100}"></i></div></div>`).join('');
 const drops=M.drops.map(d=>`<li>${d.e.name} · ${T[d.e.stat]} <b>${T.pts(num(d.pts))}</b></li>`).join('');
 return `<section class="card"><div class="grid"><div><p class="note">${T.hs} <span class="chip in">${T.est}</span></p><div class="big">${num(M.score)}<span class="note"> / ${num(100)}</span></div><p class="note">${T.range(M.range.map(num))}</p></div>
 <div><h2>${T.whyDrop}</h2><ul style="margin:0;padding-inline-start:20px">${drops}</ul></div></div></section>
 <section class="card"><h2>${T.formula}</h2>${bars}${disc()}</section>`}
function chart(){const T=t(),ys=Object.keys(M.byYear),mx=Math.max(...ys.map(y=>M.byYear[y].hi),1);
 const w=640,h=220,bw=40,gap=22;
 const g=ys.map((y,i)=>{const b=M.byYear[y],x=30+i*(bw+gap),hh=v=>v/mx*150;
  const mid=(b.lo+b.hi)/2;return `<g>${b.hi?`<rect x="${x}" y="${180-hh(mid)}" width="${bw}" height="${hh(mid)}" rx="6" fill="rgb(var(--viz-2))"/><line x1="${x+bw/2}" x2="${x+bw/2}" y1="${180-hh(b.hi)}" y2="${180-hh(b.lo)}" stroke="rgb(var(--text-primary))" stroke-width="2"/><text x="${x+bw/2}" y="${172-hh(b.hi)}" text-anchor="middle" font-size="12" fill="rgb(var(--text-secondary))">${new Intl.NumberFormat(loc(),{notation:'compact',style:'currency',currency:'USD'}).format(mid)}</text>`:''}<text x="${x+bw/2}" y="202" text-anchor="middle" font-size="12" fill="rgb(var(--text-muted))">${num(+y).replace(/[,٬]/g,'')}</text></g>`}).join('');
 return `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${T.chartSum(money(M.tot.lo),money(M.tot.hi))}"><line x1="24" x2="${w-8}" y1="180" y2="180" stroke="rgb(var(--border-strong))"/>${g}</svg>`}
function vCapital(){const T=t();
 if(!canCost())return `<section class="card" role="alert"><h2>${T.denied}</h2><p class="note">${T.deniedWho}</p></section>`;
 const rows=M.plan.map(e=>`<tr><th scope="row">${e.name}</th><td class="n">${num(e.due).replace(/[,٬]/g,'')}</td><td class="n">${money(e.lo)} – ${money(e.hi)}</td><td>${T.repair} / ${T.replace}</td><td>—</td></tr>`).join('');
 return `<section class="card"><h2>${T.capTitle}</h2><p class="note">${T.capNote}</p><p><span class="chip in">${T.est}</span> <b>${T.total}: ${money(M.tot.lo)} – ${money(M.tot.hi)}</b></p>${chart()}
 <button class="btn g" data-a="tbl">${S.showTbl?T.hideTable:T.showTable}</button>
 ${S.showTbl?`<div class="wrap"><table><thead><tr><th>${T.item}</th><th class="n">${T.year}</th><th class="n">${T.cost}</th><th></th><th>${T.energyImpact}</th></tr></thead><tbody>${rows}</tbody></table></div>`:''}
 ${DATA.siteId?`<a class="btn p" style="display:inline-flex;align-items:center;text-decoration:none" href="/dashboard/homes/${DATA.siteId}/capital-plan">${T.capOpen}</a>`:''}${disc()}</section>`}
function vMaint(){const T=t();
 const rows=M.eq.map(e=>`<tr><th scope="row">${e.name}</th><td>${e.last?date(Date.parse(e.last)):'—'}</td><td>${e.last?date(Date.parse(e.last)+e.interval*30.44*864e5):'—'}</td></tr>`).join('');
 return `<section class="card"><h2>${T.pm}</h2><p class="note">${T.pmNote}</p><div class="wrap"><table><thead><tr><th></th><th>${T.last}</th><th>${T.next}</th></tr></thead><tbody>${rows}</tbody></table></div>
 ${disc()}</section>`}
function vTelemetry(){const T=t(),al=DATA.alerts,en=DATA.energy,list=en||[],w=640,mx=Math.max(1,...list.flatMap(m=>[m.kwh,m.prev||0])),x=i=>30+i*(570/Math.max(1,list.length-1)),y=v=>160-v/mx*140;
 const path=k=>{let on=false;return list.map((m,i)=>{if(m[k]==null){on=false;return ''}const c=(on?'L':'M')+x(i).toFixed(1)+' '+y(m[k]).toFixed(1);on=true;return c}).join('')};
 const month=m=>new Intl.DateTimeFormat(loc(),{month:'short',timeZone:'UTC'}).format(Date.parse(m+'-01'));
 const cards=al===null?`<p class="note" role="alert">${T.stErr}</p>`:al.length?`<div class="grid">${al.map(a=>`<div class="alert"><h3>${a.name} · ${T.sev[a.level]}</h3><p>${a.text}</p><p class="cap">${a.metric} · ${date(a.at)}</p></div>`).join('')}</div>`:`<p class="note">${T.noAlerts}</p>`;
 const graph=en===null?`<p class="note" role="alert">${T.stErr}</p>`:en.length?`<svg viewBox="0 0 ${w} 190" width="100%" role="img" aria-label="${T.kwh}: ${en.map(m=>month(m.m)+' '+num(m.kwh)).join(', ')}"><path d="${path('prev')}" fill="none" stroke="rgb(var(--viz-8))" stroke-width="2" stroke-dasharray="5 4"/><path d="${path('kwh')}" fill="none" stroke="rgb(var(--viz-2))" stroke-width="2.5"/>${en.map((m,i)=>`<circle cx="${x(i)}" cy="${y(m.kwh)}" r="3" fill="rgb(var(--viz-2))"/><text x="${x(i)}" y="182" text-anchor="middle" font-size="12" fill="rgb(var(--text-muted))">${month(m.m)}</text>`).join('')}</svg><p class="cap">${T.prevYear}</p>`:`<p class="note">${T.noEnergy}</p>`;
 return `<section class="card"><h2>${T.safety}</h2>${cards}${(DATA.conflicts||[]).map(c=>`<p><span class="chip wn">▲ ${T.clash}</span> <b>${c.name} · ${c.metric}</b>: ${T.clashText}</p>`).join('')}</section><section class="card"><h2>${T.kwh}</h2>${graph}<p class="cap">${T.consent}</p></section>`}
function vPassport(){const T=t(),keys=Object.keys(S.share),any=keys.some(k=>S.share[k]);
 const sw=keys.map(k=>`<label class="sw"><span>${T.share[k]} ${S.share[k]?'':`<span class="chip">${T.masked}</span>`}</span><input type="checkbox" data-k="${k}" ${S.share[k]?'checked':''}></label>`).join('');
 return `<section class="card"><h2>${T.pass}</h2><p class="note">${T.passNote}</p>${sw}<button class="btn p" data-a="pass" ${any?'':'disabled'}>${T.passAct}</button> <span class="note" role="status">${!any?T.passBlock:S.done.pass?T.passDone:''}</span></section>`}
function vTwin(){const T=t();
 const g={hvac:1,water:1,power:1};
 return `<section class="card"><h2>${T.twin}</h2><p class="note">${T.twinNote}</p><div class="grid">${Object.keys(g).map(k=>`<div class="card"><h3>${T.dep[k]}</h3><ul>${M.eq.filter(e=>e.sys===k).map(e=>`<li>${e.name}</li>`).join('')}</ul>${k!=='power'?`<p class="cap">${T.dependsOn}: ${T.dep.power}</p>`:''}</div>`).join('')}</div></section>`}
function vSites(){const T=t().s;return `<section class="card"><h2>${T.title}</h2><p class="note">${T.note}</p><div class="fil"><input type="search" id="q" aria-label="${T.search}" placeholder="${T.search}" value="${esc(S.q)}"><select id="loc" aria-label="${T.all}"><option value="all">${T.all}</option>${[...new Set(SITES.map(x=>x.loc))].filter(x=>x!=='—').map(c=>`<option ${S.loc===c?'selected':''}>${c}</option>`).join('')}</select><select id="so" aria-label="${T.sort}"><option value="score">${T.byScore}</option></select><label class="sw"><input type="checkbox" id="urg" ${S.urg?'checked':''}> ${T.urg}</label></div><p class="note" id="cnt" role="status"></p><div id="vp" tabindex="0" role="region" aria-label="${T.title}"><div id="sp"><div id="rw"></div></div></div></section>`}
function mountSites(){const T=t().s,H=48,q=$('#q'),vp=$('#vp'),sp=$('#sp'),rw=$('#rw'),cnt=$('#cnt');if(!q)return;let list=[],tm;
 function draw(){const a=Math.max(0,Math.floor(vp.scrollTop/H)-5),b=Math.min(list.length,a+Math.ceil(vp.clientHeight/H)+10);rw.style.transform=`translateY(${a*H}px)`;rw.innerHTML=list.slice(a,b).map(s=>{const c=s.score<40?'bad':s.score<65?'wn':'ok',g=c==='ok'?'●':c==='wn'?'▲':'■';return `<button class="srow" data-a="open" data-id="${s.id}"><span>${s.name}<span class="cap"> · ${s.loc}</span></span><span><span class="chip ${c}">${g} ${num(s.score)}</span></span><span class="note">${s.built?num(s.built).replace(/[,٬]/g,''):'—'}</span><span>${s.urgent?`<span class="chip bad">${T.urgent}</span>`:''}</span></button>`}).join('')}
 function calc(){const k=S.q.trim().toLowerCase();list=SITES.filter(s=>(S.loc==='all'||s.loc===S.loc)&&(!S.urg||s.urgent>0)&&(!k||s.name.toLowerCase().includes(k)||s.id.toLowerCase().includes(k)));list.sort(S.sort==='built'?(x,y)=>x.built-y.built:(x,y)=>x.score-y.score);sp.style.height=list.length*H+'px';cnt.textContent=list.length?T.n(num(list.length)):T.none;vp.scrollTop=0;draw();track('filter_applied',{n:list.length})}
 q.addEventListener('input',()=>{clearTimeout(tm);tm=setTimeout(()=>{S.q=q.value;calc()},250)});
 $('#loc').addEventListener('change',e=>{S.loc=e.target.value;calc()});$('#so').addEventListener('change',e=>{S.sort=e.target.value;calc()});$('#urg').addEventListener('change',e=>{S.urg=e.target.checked;calc()});
 vp.addEventListener('scroll',draw,{passive:true});calc()}
const V={sites:vSites,record:vRecord,health:vHealth,capital:vCapital,maint:vMaint,telemetry:vTelemetry,passport:vPassport,twin:vTwin};
/* ---------- render ---------- */
function bar(){const T=t();
 $('#bar').innerHTML=`<label class="note">${T.lang} <select data-s="lang"><option value="en" ${S.lang==='en'?'selected':''}>English</option><option value="fa" ${S.lang==='fa'?'selected':''}>فارسی</option></select></label>
 <label class="note">${T.theme} <select data-s="theme"><option value="auto" ${S.theme==='auto'?'selected':''}>${T.auto}</option><option value="light" ${S.theme==='light'?'selected':''}>${T.light}</option><option value="dark" ${S.theme==='dark'?'selected':''}>${T.dark}</option></select></label>
 `}
function render(focusSel){const T=t(),d=root.host;
 d.lang=S.lang;d.dir=S.lang==='fa'?'rtl':'ltr';
  $('#ttl').textContent=T.title;$('#sub').innerHTML=orb('idle',24)+' '+DATA.sub;
 bar();
 $('#tabs').innerHTML=TABS.map(k=>`<button role="tab" id="t-${k}" aria-selected="${S.tab===k}" tabindex="${S.tab===k?0:-1}" data-t="${k}">${T.tab[k]}</button>`).join('');
 $('#main').innerHTML=!M.eq.length&&!['sites','telemetry'].includes(S.tab)&&opts.status==='ok'?`<div class="card blk"><p>${T.stEmpty}</p></div>`:wrap(S.tab,V[S.tab]);
 if(S.tab==='sites'&&(S.sim.sites||'normal')==='normal')mountSites();
 if(focusSel){const el=root.querySelector(focusSel);if(el)el.focus()}}
function go(tab,focus){S.tab=tab;S.more=10;if(location.hash!=='#'+tab)history.replaceState(history.state,'','#'+tab);track('record_opened',{tab});render(focus?'#t-'+tab:null)}
/* ---------- events ---------- */
root.addEventListener('click',e=>{const b=e.target.closest('[data-t],[data-a]');if(!b)return;
 if(b.dataset.t)return go(b.dataset.t);
 const a=b.dataset.a;
 if(a==='open'){go('record');return opts.onOpen(b.dataset.id)}
 if(a==='more'){S.more+=10;return render()}
 if(a==='tbl'){S.showTbl=!S.showTbl;return render()}
 if(a==='cap'){S.done.cap=1;track('capital_plan_shared',{items:M.plan.length});return render()}
 if(a==='pm'){S.done.pm=1;track('pm_plan_accepted');return render()}
 if(a==='safe'){S.done.safe=1;track('safety_alert_actioned',{n:2});return render()}
 if(a==='why'){S.why=!S.why;track('health_explained_viewed');return render()}
 if(a==='retry')return opts.onRetry();
 if(a==='pass'){const T=t(),sh=S.share,L=[`Home Passport · ${DATA.plain}`];
  if(sh.equip)M.eq.forEach(x=>L.push(`- ${x.raw}: installed ${x.y}`));
  if(sh.history)L.push(`Service events: ${DATA.ev.length}`);
  if(sh.plan&&canCost())L.push(`Capital plan ${new Date().getFullYear()+1}–${new Date().getFullYear()+10} (Estimated): ${money(M.tot.lo)}–${money(M.tot.hi)}`);
  try{navigator.clipboard.writeText(L.join('\n')).catch(()=>{})}catch(x){}
  S.done.pass=1;track('passport_exported',{fields:Object.values(sh).filter(Boolean).length});render()}});
root.addEventListener('change',e=>{const k=e.target.dataset;
 if(k.k){S.share[k.k]=e.target.checked;S.done.pass=0;return render('[data-k="'+k.k+'"]')}
  if(k.s){S[k.s]=e.target.value;if(k.s==='lang')opts.onLang(S.lang);else opts.onTheme(S.theme);render('[data-s="'+k.s+'"]')}});
root.addEventListener('keydown',e=>{
 const tb=e.target.closest&&e.target.closest('[role=tab]');if(tb&&['ArrowRight','ArrowLeft','Home','End'].includes(e.key)){
  const rtl=S.lang==='fa',i=TABS.indexOf(S.tab);let n=i;
  if(e.key==='Home')n=0;else if(e.key==='End')n=TABS.length-1;else n=(i+((e.key==='ArrowRight')!==rtl?1:-1)+TABS.length)%TABS.length;
  e.preventDefault();go(TABS[n],true)}});
window.addEventListener('hashchange',()=>{const h=location.hash.slice(1);if(TABS.includes(h)&&h!==S.tab){S.tab=h;render()}},{signal:opts.signal});
{const h=location.hash.slice(1);if(TABS.includes(h))S.tab=h}
if(opts.status!=='ok')TABS.forEach(k=>{S.sim[k]=opts.status});
render();
}
