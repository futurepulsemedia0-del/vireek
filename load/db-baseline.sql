-- load/db-baseline.sql
-- READ-ONLY snapshot queries for docs/runbooks/db-scaling.md. Run against STAGING only, three times per k6 run
-- (before, at peak, after) and paste the outputs into the baseline table:
--   psql "$STAGING_DB_URL" -X -f load/db-baseline.sql > load/results/$(date -u +%F-%H%M)-<label>.txt
-- Needs a role that can read pg_stat_activity / pg_stat_statements (pg_monitor). No statement here writes data.
\pset pager off
\echo '== 1. connections by state (compare with max_connections and the pooler pool size)'
select state, count(*) from pg_stat_activity where datname = current_database() group by 1 order by 2 desc;
show max_connections;
\echo '== 2. sessions waiting (lock / IO / client) right now'
select wait_event_type, wait_event, count(*) from pg_stat_activity
 where datname = current_database() and state <> 'idle' and wait_event is not null group by 1, 2 order by 3 desc;
\echo '== 3. longest running statements (seconds)'
select pid, usename, application_name, state, round(extract(epoch from now() - query_start)::numeric, 1) as secs, left(query, 120) as query
  from pg_stat_activity where datname = current_database() and state <> 'idle' and pid <> pg_backend_pid()
 order by query_start limit 10;
\echo '== 4. cache hit ratio, deadlocks, temp spill (cumulative since stats reset)'
select round(100.0 * blks_hit / nullif(blks_hit + blks_read, 0), 2) as cache_hit_pct, deadlocks, temp_files, temp_bytes, xact_commit, xact_rollback, stats_reset
  from pg_stat_database where datname = current_database();
\echo '== 5. top statements by total time (needs perf.top_queries from migration 20280402000000_db_perf_foundations.sql)'
select queryid, calls, total_ms, mean_ms, rows, left(query, 100) as query from perf.top_queries limit 20;
\echo '== 6. replication lag: run on the PRIMARY (sent/replay lag) ...'
select application_name, state, replay_lag, write_lag, flush_lag from pg_stat_replication;
\echo '== 6b. ... and on a REPLICA (only returns a value there)'
select now() - pg_last_xact_replay_timestamp() as replica_replay_delay, pg_is_in_recovery() as is_replica;
\echo '== 7. growth tables flagged in docs/audit/05b (size)'
select relname, pg_size_pretty(pg_total_relation_size(oid)) as total, n_live_tup
  from pg_class c join pg_stat_user_tables s on s.relid = c.oid
 where relname in ('vehicle_position_log', 'vehicle_telemetry_pings', 'calls', 'jobs', 'voice_provider_outcomes') order by pg_total_relation_size(c.oid) desc;
-- Reset counters between runs ONLY on staging and only deliberately (it is a write to stats):
--   select pg_stat_statements_reset();  select pg_stat_reset();
