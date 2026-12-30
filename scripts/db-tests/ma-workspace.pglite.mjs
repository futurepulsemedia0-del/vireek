/** RLS + rule tests for 20290420000000_ma_workspace.sql. Run: node scripts/db-tests/ma-workspace.pglite.mjs */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('t.uid', true), '')::uuid $$;
  CREATE FUNCTION public.get_account_owner_id() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT auth.uid() $$;
  CREATE FUNCTION public.can_manage_acquisitions() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('t.can', true), 'on') = 'on' $$;
  CREATE TABLE public.acquisitions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, name text);
  CREATE FUNCTION public.create_acquisition(p_name text, p_legal text, p_date date, p_scope text, f uuid, b uuid, l uuid, p_price bigint, p_cur text, p_notes text)
    RETURNS uuid LANGUAGE sql SECURITY DEFINER AS $$ INSERT INTO public.acquisitions (user_id, name) VALUES (auth.uid(), p_name) RETURNING id $$;
  GRANT USAGE ON SCHEMA auth, public TO authenticated;
`);
const sql = readFileSync(new URL('../../supabase/migrations/20290420000000_ma_workspace.sql', import.meta.url), 'utf8');
await db.exec(sql);
await db.exec(sql); // idempotent

const as = async (uid, can = 'on') => db.exec(`RESET ROLE; SET t.uid = '${uid}'; SET t.can = '${can}'; SET ROLE authenticated;`);
const rows = async (q) => (await db.query(q)).rows;
const rejects = (q) => assert.rejects(db.query(q), undefined, q);

await as(A);
await db.query(`INSERT INTO ma_targets (name) VALUES ('Alpha')`);
const [{ id }] = await rows(`SELECT id FROM ma_targets`);
assert.equal((await rows(`SELECT 1 FROM ma_dd_items`)).length, 43);
await db.query(`INSERT INTO ma_red_flags (target_id, body) VALUES ('${id}', 'flag')`);
await rejects(`INSERT INTO ma_targets (name) VALUES (' alpha ')`);
await rejects(`INSERT INTO ma_targets (name, stage) VALUES ('Z', 7)`);
await rejects(`UPDATE ma_targets SET stage = 7 WHERE id = '${id}'`);
await rejects(`UPDATE ma_targets SET user_id = '${B}' WHERE id = '${id}'`);
await rejects(`UPDATE ma_targets SET acquisition_id = gen_random_uuid() WHERE id = '${id}'`);

await as(B);
assert.equal((await rows(`SELECT 1 FROM ma_targets`)).length, 0);
assert.equal((await rows(`SELECT 1 FROM ma_dd_items`)).length, 0);
await rejects(`INSERT INTO ma_red_flags (target_id, body) VALUES ('${id}', 'cross-tenant')`);
await rejects(`SELECT ma_close_target('${id}', current_date)`);

await as(A, 'off');
assert.equal((await rows(`SELECT 1 FROM ma_targets`)).length, 0);
await rejects(`SELECT ma_close_target('${id}', current_date)`);

await as(A);
const [first] = await rows(`SELECT ma_close_target('${id}', current_date) AS v`);
const [second] = await rows(`SELECT ma_close_target('${id}', current_date) AS v`);
assert.equal(first.v, second.v);
assert.equal((await rows(`SELECT stage FROM ma_targets`))[0].stage, 7);
await db.exec('RESET ROLE');
assert.equal((await rows(`SELECT 1 FROM acquisitions`)).length, 1);
await db.query(`DELETE FROM acquisitions`); // FK SET NULL must not be blocked by the stage guard
await as(A);
await db.query(`DELETE FROM ma_targets WHERE id = '${id}'`);
assert.equal((await rows(`SELECT 1 FROM ma_red_flags`)).length, 0);
console.log('ma-workspace: all database checks passed');
