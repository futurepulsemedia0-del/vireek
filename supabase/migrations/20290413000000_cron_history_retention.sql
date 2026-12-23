-- Keep 3 days of pg_cron run history so it cannot fill the database.
select cron.schedule(
  'vireek-cron-history-cleanup',
  '15 3 * * *',
  $$delete from cron.job_run_details where start_time < now() - interval '3 days'$$
);
