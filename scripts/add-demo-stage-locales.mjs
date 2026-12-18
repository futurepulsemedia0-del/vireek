// One-off: adds the "stage" group to src/locales/*/demo.json (needed by LiveDemoStage). Safe to re-run; delete afterwards.
// Run from the project root:  node scripts/add-demo-stage-locales.mjs
import fs from 'node:fs';
const S = {
en:["Choose how to talk to Sarah","Voice","Call","Type","What lands on your phone","Example","See what you'd get on your phone","New emergency job","Urgent","Water heater leak, active flooding","Booked","Today, 4:30 PM","Caller","Dana R.","Summary texted to you","Burst tank, caller shut the valve, wants a same-day visit.","An illustrative example. Your real jobs come from your own calls and calendar."],
de:["Wählen Sie, wie Sie mit Sarah sprechen","Sprache","Anruf","Tippen","Das landet auf Ihrem Handy","Beispiel","Ansehen, was Sie aufs Handy bekommen","Neuer Notfalleinsatz","Dringend","Warmwasserspeicher leckt, akute Überschwemmung","Gebucht","Heute, 16:30 Uhr","Anrufer","Dana R.","Zusammenfassung per SMS an Sie","Tank geplatzt, Anrufer hat das Ventil geschlossen, möchte einen Termin noch heute.","Ein anschauliches Beispiel. Ihre echten Aufträge stammen aus Ihren eigenen Anrufen und Ihrem Kalender."],
es:["Elige cómo hablar con Sarah","Voz","Llamada","Escribir","Lo que llega a tu teléfono","Ejemplo","Mira lo que recibirías en tu teléfono","Nuevo trabajo de emergencia","Urgente","Fuga en el calentador de agua, inundación activa","Reservado","Hoy, 4:30 p. m.","Quien llama","Dana R.","Resumen enviado por SMS","Tanque roto, quien llamó cerró la llave y quiere una visita hoy mismo.","Un ejemplo ilustrativo. Tus trabajos reales salen de tus propias llamadas y tu calendario."],
fr:["Choisissez comment parler à Sarah","Voix","Appel","Écrire","Ce que vous recevez sur votre téléphone","Exemple","Voir ce que vous recevriez sur votre téléphone","Nouvelle urgence","Urgent","Fuite du chauffe-eau, inondation en cours","Réservé","Aujourd'hui, 16 h 30","Appelant","Dana R.","Résumé envoyé par SMS","Cuve percée, l'appelant a fermé la vanne et veut une visite le jour même.","Un exemple illustratif. Vos vraies interventions proviennent de vos propres appels et de votre agenda."],
ja:["Sarahとの話し方を選ぶ","音声","通話","入力","スマホに届く内容","例","スマホに届く内容を見る","緊急の新規案件","緊急","給湯器の水漏れ、浸水中","予約済み","本日 16:30","発信者","Dana R.","SMSで届く要約","タンクが破裂。発信者はバルブを閉め済みで、当日の訪問を希望。","これはイメージ例です。実際の案件は、お客様ご自身の通話とカレンダーから生まれます。"],
zh:["选择与 Sarah 交流的方式","语音","电话","输入","你的手机会收到什么","示例","查看你手机上会收到的内容","新的紧急工单","紧急","热水器漏水，正在积水","已预约","今天 16:30","来电者","Dana R.","短信发给你的摘要","水箱破裂，来电者已关闭阀门，希望当天上门。","这是示意示例。你的真实工单来自你自己的来电和日历。"],
ar:["اختر طريقة التحدث مع Sarah","صوت","اتصال","كتابة","ما يصل إلى هاتفك","مثال","شاهد ما ستتلقاه على هاتفك","مهمة طارئة جديدة","عاجل","تسرب من سخان المياه وفيضان نشط","تم الحجز","اليوم، 4:30 م","المتصل","Dana R.","ملخص يصلك برسالة نصية","خزان متشقق، أغلق المتصل الصمام ويريد زيارة في اليوم نفسه.","مثال توضيحي. مهامك الحقيقية تأتي من مكالماتك وتقويمك."],
fa:["نحوهٔ صحبت با Sarah را انتخاب کنید","صدا","تماس","تایپ","آنچه به گوشی شما می‌رسد","نمونه","ببینید چه چیزی به گوشی‌تان می‌رسد","کار اضطراری جدید","فوری","نشتی آبگرمکن، آب‌گرفتگی در جریان","رزرو شد","امروز، ۴:۳۰ بعدازظهر","تماس‌گیرنده","Dana R.","خلاصه‌ای که پیامک می‌شود","مخزن ترکیده، تماس‌گیرنده شیر را بسته و ویزیت همان روز را می‌خواهد.","یک نمونهٔ توضیحی. کارهای واقعی شما از تماس‌ها و تقویم خودتان می‌آیند."],
hi:["चुनें कि Sarah से कैसे बात करनी है","आवाज़","कॉल","टाइप","आपके फ़ोन पर क्या पहुँचता है","उदाहरण","देखें आपके फ़ोन पर क्या आएगा","नया आपातकालीन काम","तुरंत","वॉटर हीटर लीक, पानी भर रहा है","बुक हुआ","आज, शाम 4:30","कॉल करने वाले","Dana R.","आपको SMS से भेजा गया सारांश","टंकी फट गई, कॉल करने वाले ने वाल्व बंद कर दिया है और उसी दिन विज़िट चाहते हैं।","यह एक उदाहरण है। आपके असली काम आपके अपने कॉल और कैलेंडर से आते हैं।"],
};
const K=["tabsLabel","tabs.voice","tabs.call","tabs.type","owner.heading","owner.example","owner.toggle","owner.notifTitle","owner.urgent","owner.issue","owner.bookedLabel","owner.bookedValue","owner.callerLabel","owner.callerValue","owner.summaryLabel","owner.summary","owner.note"];
const block=(v)=>{const o={tabsLabel:v[0],tabs:{voice:v[1],call:v[2],type:v[3]},owner:{}};K.slice(4).forEach((k,i)=>o.owner[k.split('.')[1]]=v[4+i]);
 return JSON.stringify({stage:o},null,2).split('\n').slice(1,-1).join('\n')+',\n';};
for(const [l,v] of Object.entries(S)){
  const p=`src/locales/${l}/demo.json`; let s=fs.readFileSync(p,'utf8');
  if (/^\s*"stage": \{/m.test(s)) { console.log(`${l}: already has stage, skipped`); continue; }
  const m=s.match(/^(\s*)"phone": \{/m); if(!m) throw new Error(l);
  s=s.replace(/^(\s*)"phone": \{/m,(x)=>block(v)+x);
  fs.writeFileSync(p,s); JSON.parse(s);
  console.log(`${l}: stage block added`);
}
