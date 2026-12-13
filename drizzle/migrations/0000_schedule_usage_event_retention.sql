CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

SELECT cron.schedule(
  'printops-daily-usage-retention',
  '29 3 * * *',
  $job$
    UPDATE public.usage_events
    SET ip_hash = NULL
    WHERE created_at < now() - interval '30 days'
      AND ip_hash IS NOT NULL;

    DELETE FROM public.usage_events
    WHERE created_at < now() - interval '365 days';
  $job$
);