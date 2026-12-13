// scripts/notifications/instant-alerts-sql.test.mjs
//
// Applies the REAL notification migrations (20260831090000, 20260912000000) to an in-process Postgres (PGlite), then
// 20290403000001_instant_alerts.sql twice, and asserts: no duplicate triggers, emergency fires on INSERT and when a call
// BECOMES an emergency (once), missed-call/new-lead dedupe, profile opt-outs, claim_push_delivery() lease/attempt rules,
// push_delivery_due() (retries + orphan alerts, window, no duplicates), finalize_exhausted, purge retention, cascade, flag row,
// unique source_key. Only the tables those migrations need (profiles, calls, leads, ai_insights, feature_flags), auth.uid(),
// get_account_owner_id() and net.http_post() (records its calls) are stubbed, and notifications.acknowledged_at is added by hand
// (the real column comes from 20270402000000_notification_routing.sql). RLS and the service_role grants are NOT exercised here.
//
// Run: npm i --no-save @electric-sql/pglite && node scripts/notifications/instant-alerts-sql.test.mjs

import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const M=new URL('../../supabase/migrations/', import.meta.url).pathname;
function split(sql){ // $$-aware statement splitter, strips comments
  sql=sql.replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*--.*$/gm,'');
  const out=[];let cur='',i=0,dollar=null;
  while(i<sql.length){
    if(!dollar){ const m=/^\$[A-Za-z_]*\$/.exec(sql.slice(i)); if(m){dollar=m[0];cur+=m[0];i+=m[0].length;continue;}
      if(sql[i]==="'"){let j=i+1;while(j<sql.length&&!(sql[j]==="'"&&sql[j+1]!=="'")){if(sql[j]==="'")j++;j++;}cur+=sql.slice(i,j+1);i=j+1;continue;}
      if(sql[i]===';'){if(cur.trim())out.push(cur.trim());cur='';i++;continue;} }
    else if(sql.startsWith(dollar,i)){cur+=dollar;i+=dollar.length;dollar=null;continue;}
    cur+=sql[i++];
  }
  if(cur.trim())out.push(cur.trim());return out;
}
const db=new PGlite();
await db.exec(`
CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
CREATE SCHEMA net; CREATE TABLE public.net_calls(url text, headers jsonb, body jsonb); CREATE TABLE public.net_fail(x int);
CREATE FUNCTION net.http_post(url text, body jsonb DEFAULT '{}', headers jsonb DEFAULT '{}', timeout_milliseconds int DEFAULT 1000) RETURNS bigint LANGUAGE plpgsql AS $$ BEGIN IF EXISTS (SELECT 1 FROM public.net_fail) THEN RAISE EXCEPTION 'pg_net down'; END IF; INSERT INTO public.net_calls VALUES (url, headers, body); RETURN 1; END $$;
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TABLE profiles(id uuid PRIMARY KEY, notify_emergency_call boolean DEFAULT true, notify_new_lead boolean DEFAULT true, notify_missed_call boolean DEFAULT true);
CREATE TABLE calls(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, is_emergency boolean NOT NULL DEFAULT false, status text, caller_name text, caller_phone text);
CREATE TABLE leads(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, name text, service_interested text);
CREATE TABLE ai_insights(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, title text, insight_type text, description text);
CREATE FUNCTION public.get_account_owner_id() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
CREATE TABLE feature_flags(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text UNIQUE, name text, description text, enabled boolean, rollout_pct int);
`);
let failed=[];
for (const f of ['20260831090000_notifications_and_audit_log.sql','20260912000000_push_notifications.sql']) {
  let ok=0; for (const st of split(readFileSync(M+f,'utf8'))) { try{await db.exec(st);ok++;}catch(e){failed.push([f.slice(0,14),st.split('\n')[0].slice(0,80),String(e.message).slice(0,90)]);} }
  console.log(f,'statements ok:',ok);
}
console.log('real-migration statements that failed under stubs:',failed.length); failed.slice(0,8).forEach(x=>console.log(' ',x.join(' | ')));
const hasReal=(await db.query(`select count(*)::int c from pg_proc where proname in ('notify_on_emergency_call','notify_on_new_lead','notify_on_missed_call')`)).rows[0].c;
assert.equal(hasReal,3,'real functions loaded');
const cols=(await db.query(`select column_name from information_schema.columns where table_name='notifications'`)).rows.map(r=>r.column_name);
console.log('real notifications columns:',cols.join(','));
await db.exec(readFileSync(M+'20290403000001_instant_alerts.sql','utf8'));
await db.exec(readFileSync(M+'20290403000001_instant_alerts.sql','utf8'));
const trg=(await db.query(`select tgname, tgrelid::regclass::text rel from pg_trigger where not tgisinternal and tgname like 'trigger_notify_%' order by 1`)).rows;
console.log(trg.map(t=>t.tgname+'@'+t.rel).join('\n'));
assert.equal(trg.filter(t=>t.tgname.startsWith('trigger_notify_emergency_call')).length,2);
await db.exec(`TRUNCATE notifications, calls, leads, profiles CASCADE`);
const U='11111111-1111-1111-1111-111111111111';
await db.exec(`INSERT INTO profiles(id) VALUES ('${U}')`);
const count = async (w='true') => (await db.query(`SELECT count(*)::int c FROM notifications WHERE ${w}`)).rows[0].c;
// emergency on insert
await db.exec(`INSERT INTO calls(id,user_id,is_emergency,caller_name,caller_phone) VALUES ('aaaaaaaa-0000-0000-0000-000000000001','${U}',true,'Jane','+49')`);
assert.equal(await count("type='emergency_call'"),1);
// non-emergency insert then flip -> notifies once; flipping again/false->true twice no dup
await db.exec(`INSERT INTO calls(id,user_id,is_emergency) VALUES ('aaaaaaaa-0000-0000-0000-000000000002','${U}',false)`);
assert.equal(await count("type='emergency_call'"),1);
await db.exec(`UPDATE calls SET is_emergency=true WHERE id='aaaaaaaa-0000-0000-0000-000000000002'`);
assert.equal(await count("type='emergency_call'"),2);
await db.exec(`UPDATE calls SET is_emergency=false WHERE id='aaaaaaaa-0000-0000-0000-000000000002'; UPDATE calls SET is_emergency=true WHERE id='aaaaaaaa-0000-0000-0000-000000000002'`);
assert.equal(await count("type='emergency_call'"),2,'flip back and forth must not duplicate');
// insert-as-emergency does not double fire via update trigger
await db.exec(`UPDATE calls SET caller_name='X' WHERE id='aaaaaaaa-0000-0000-0000-000000000001'`);
assert.equal(await count("type='emergency_call'"),2);
// missed: transitions dedupe
await db.exec(`INSERT INTO calls(id,user_id,status) VALUES ('aaaaaaaa-0000-0000-0000-000000000003','${U}','ringing')`);
await db.exec(`UPDATE calls SET status='missed' WHERE id='aaaaaaaa-0000-0000-0000-000000000003'`);
await db.exec(`UPDATE calls SET status='answered' WHERE id='aaaaaaaa-0000-0000-0000-000000000003'; UPDATE calls SET status='missed' WHERE id='aaaaaaaa-0000-0000-0000-000000000003'`);
assert.equal(await count("type='missed_call'"),1);
// opt-out respected
await db.exec(`UPDATE profiles SET notify_missed_call=false`);
await db.exec(`INSERT INTO calls(id,user_id,status) VALUES ('aaaaaaaa-0000-0000-0000-000000000004','${U}','missed')`);
assert.equal(await count("type='missed_call'"),1);
// new lead
await db.exec(`INSERT INTO leads(id,user_id,name,service_interested) VALUES ('bbbbbbbb-0000-0000-0000-000000000001','${U}','Bob','AC')`);
const lead=(await db.query(`SELECT title,message,source_key FROM notifications WHERE type='new_lead'`)).rows;
assert.equal(lead.length,1); assert.equal(lead[0].title,'New lead: Bob'); assert.equal(lead[0].message,'AC just came in from Bob.'); assert.equal(lead[0].source_key,'lead:bbbbbbbb-0000-0000-0000-000000000001:new');
const em=(await db.query(`SELECT title,message,action_url FROM notifications WHERE type='emergency_call' ORDER BY created_at LIMIT 1`)).rows[0];
assert.equal(em.message,'Jane just called in with an emergency (+49).'); assert.equal(em.action_url,'/dashboard/calls');
// claim semantics
const N=(await db.query(`SELECT id FROM notifications WHERE type='new_lead'`)).rows[0].id;
const T='cccccccc-0000-0000-0000-000000000001';
const claim=async()=> (await db.query(`SELECT public.claim_push_delivery('${N}','${U}','native','${T}',5,120) a`)).rows[0].a;
assert.equal(await claim(),1);
assert.equal(await claim(),null,'lease held: second concurrent claim refused');
await db.exec(`UPDATE push_delivery_attempts SET status='retry', next_retry_at=now()+interval '1 minute'`);
assert.equal(await claim(),null,'not due yet');
await db.exec(`UPDATE push_delivery_attempts SET next_retry_at=now()-interval '1 second'`);
assert.equal(await claim(),2,'due retry claims attempt 2');
await db.exec(`UPDATE push_delivery_attempts SET status='sent', next_retry_at=null`);
assert.equal(await claim(),null,'sent is final');
await db.exec(`UPDATE push_delivery_attempts SET status='sending', attempts=5, next_retry_at=now()-interval '1 second'`);
assert.equal(await claim(),null,'attempts exhausted');
assert.equal((await db.query(`SELECT public.push_delivery_finalize_exhausted(5) n`)).rows[0].n,1);
assert.equal((await db.query(`SELECT status FROM push_delivery_attempts`)).rows[0].status,'failed');
await assert.rejects(db.query(`SELECT public.claim_push_delivery('${N}','${U}','sms','${T}')`),/invalid channel/);
// due: ledger rows + orphans
await db.exec(`UPDATE push_delivery_attempts SET status='retry', attempts=2, next_retry_at=now()-interval '1 second'`);
let due=(await db.query(`SELECT notification_id FROM push_delivery_due(25)`)).rows.map(r=>r.notification_id);
assert.ok(due.includes(N));
await db.exec(`UPDATE notifications SET created_at=now()-interval '5 minutes'`); // all undispatched alerts now orphans
due=(await db.query(`SELECT notification_id FROM push_delivery_due(100)`)).rows.map(r=>r.notification_id);
assert.equal(new Set(due).size,due.length,'no duplicate ids'); assert.ok(due.length>=4);
await db.exec(`UPDATE notifications SET push_dispatched_at=now()`);
await db.exec(`DELETE FROM push_delivery_attempts`);
assert.equal((await db.query(`SELECT * FROM push_delivery_due(100)`)).rows.length,0,'dispatched => not orphan');
await db.exec(`UPDATE notifications SET push_dispatched_at=NULL, created_at=now()-interval '2 hours'`);
assert.equal((await db.query(`SELECT * FROM push_delivery_due(100)`)).rows.length,0,'outside window => ignored');
// cascade
await db.exec(`SELECT public.claim_push_delivery('${N}','${U}','web','${T}')`);
await db.exec(`DELETE FROM notifications WHERE id='${N}'`);
assert.equal((await db.query(`SELECT count(*)::int c FROM push_delivery_attempts`)).rows[0].c,0);
assert.equal((await db.query(`SELECT enabled FROM feature_flags WHERE key='instant_alert_ring'`)).rows[0].enabled,false);
// unique index
await assert.rejects(db.exec(`INSERT INTO notifications(user_id,type,title,message,source_key) VALUES ('${U}','x','t','m','dup'),('${U}','x','t','m','dup')`),/duplicate key|unique/);
console.log('SQL: ALL PASSED');
// purge
await db.exec(`INSERT INTO notifications(id,user_id,type,title,message) VALUES ('dddddddd-0000-0000-0000-000000000001','${U}','x','t','m')`);
await db.exec(`INSERT INTO push_delivery_attempts(notification_id,channel,target_id,user_id,status,created_at) VALUES
 ('dddddddd-0000-0000-0000-000000000001','web','cccccccc-0000-0000-0000-000000000002','${U}','sent',now()-interval '40 days'),
 ('dddddddd-0000-0000-0000-000000000001','web','cccccccc-0000-0000-0000-000000000003','${U}','retry',now()-interval '40 days'),
 ('dddddddd-0000-0000-0000-000000000001','web','cccccccc-0000-0000-0000-000000000004','${U}','sent',now())`);
assert.equal((await db.query(`SELECT public.push_delivery_purge(30,5000) n`)).rows[0].n,1,'only old finished rows purged');
assert.equal((await db.query(`SELECT count(*)::int c FROM push_delivery_attempts`)).rows[0].c,2);
console.log('SQL purge: PASSED');

// ---- 20290403000002_push_dispatch_guard_and_ring_cancel.sql
await db.exec(`ALTER TABLE notifications ADD COLUMN IF NOT EXISTS acknowledged_at timestamptz`);
const cancelSql = readFileSync(M + '20290403000002_push_dispatch_guard_and_ring_cancel.sql', 'utf8');
await db.exec(cancelSql); await db.exec(cancelSql); // idempotent
assert.equal((await db.query(`select count(*)::int c from pg_trigger where tgname='trigger_emergency_ring_cancel'`)).rows[0].c, 1);
await db.exec(`SELECT set_config('app.settings.edge_function_base_url','http://edge.test/functions/v1',false), set_config('app.settings.push_dispatch_secret','s3cret',false)`);
const cancels = async () => (await db.query(`select url, headers, body from net_calls where body->>'cancel'='true'`)).rows;
const mk = async (type) => (await db.query(`INSERT INTO notifications(user_id,type,title,message) VALUES ('${U}','${type}','t','m') RETURNING id`)).rows[0].id;
await db.exec(`DELETE FROM net_calls`);
const e1 = await mk('emergency_call');
assert.equal((await cancels()).length, 0, 'insert does not cancel');
await db.exec(`UPDATE notifications SET acknowledged_at=now() WHERE id='${e1}'`);
let c = await cancels();
assert.equal(c.length, 1); assert.equal(c[0].body.notification_id, e1); assert.equal(c[0].url, 'http://edge.test/functions/v1/send-push-notification'); assert.equal(c[0].headers['x-push-dispatch-secret'], 's3cret');
await db.exec(`UPDATE notifications SET acknowledged_at=now()+interval '1 second' WHERE id='${e1}'`);
assert.equal((await cancels()).length, 1, 'a second update of an already acknowledged row does not cancel again');
const j1 = await mk('job_summary'); await db.exec(`UPDATE notifications SET acknowledged_at=now() WHERE id='${j1}'`);
assert.equal((await cancels()).length, 1, 'only emergency_call cancels');
await db.exec(`UPDATE notifications SET is_read=true WHERE id='${await mk('emergency_call')}'`);
assert.equal((await cancels()).length, 1, 'marking read is not an acknowledgement');
await db.exec(`SELECT set_config('app.settings.push_dispatch_secret','',false)`);
const e2 = await mk('emergency_call'); await db.exec(`UPDATE notifications SET acknowledged_at=now() WHERE id='${e2}'`);
assert.equal((await cancels()).length, 1, 'no settings -> no call, no error');
await db.exec(`SELECT set_config('app.settings.push_dispatch_secret','s3cret',false)`);
await db.exec(`INSERT INTO net_fail VALUES (1)`);
const e3 = await mk('emergency_call'); // INSERT must survive a failing pg_net (guarded dispatch_push_notification)
assert.equal((await db.query(`select count(*)::int c from notifications where id='${e3}' and push_dispatched_at is null`)).rows[0].c, 1, 'row exists, undispatched -> sweep will send it');
await db.exec(`UPDATE notifications SET acknowledged_at=now() WHERE id='${e3}'`);
assert.ok((await db.query(`select acknowledged_at from notifications where id='${e3}'`)).rows[0].acknowledged_at, 'acknowledge succeeds even when pg_net raises');
// the whole chain: a call inserted as an emergency while pg_net is down still gets saved and still produces its notification
await db.exec(`INSERT INTO calls(id,user_id,is_emergency,caller_name) VALUES ('aaaaaaaa-0000-0000-0000-0000000000e1','${U}',true,'Jane')`);
assert.equal((await db.query(`select count(*)::int c from calls where id='aaaaaaaa-0000-0000-0000-0000000000e1'`)).rows[0].c, 1, 'call row saved');
assert.equal((await db.query(`select count(*)::int c from notifications where source_key='call:aaaaaaaa-0000-0000-0000-0000000000e1:emergency'`)).rows[0].c, 1, 'its emergency notification saved');
// and the ORIGINAL unguarded function really did break this (documents why the guard exists)
await db.exec(`CREATE OR REPLACE FUNCTION public.dispatch_push_notification_unguarded() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM net.http_post(url := 'x', headers := '{}'::jsonb, body := '{}'::jsonb); RETURN NEW; END $$`);
await db.exec(`CREATE TRIGGER t_unguarded AFTER INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION public.dispatch_push_notification_unguarded()`);
await assert.rejects(db.query(`INSERT INTO notifications(user_id,type,title,message) VALUES ('${U}','x','t','m')`), /pg_net down/);
await db.exec(`DROP TRIGGER t_unguarded ON notifications`);
console.log('SQL cancel trigger: PASSED');
