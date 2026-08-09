ALTER TABLE public.usage_events ADD COLUMN IF NOT EXISTS ip_hash text;

COMMENT ON COLUMN public.usage_events.ip_hash IS 'Internal only: salted SHA-256 hash of the caller IP, written server-side and used solely for counting recent AI chat requests (rate limiting). Never surface this in admin UI or exports.';

CREATE INDEX IF NOT EXISTS usage_events_rate_limit_user_idx
  ON public.usage_events (event_name, user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS usage_events_rate_limit_ip_idx
  ON public.usage_events (event_name, ip_hash, created_at DESC);