CREATE TABLE public.user_filament_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  profiles jsonb NOT NULL DEFAULT '{}'::jsonb,
  custom_filaments jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_filament_settings TO authenticated;
GRANT ALL ON public.user_filament_settings TO service_role;

ALTER TABLE public.user_filament_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage their own filament settings"
ON public.user_filament_settings
FOR ALL
TO authenticated
USING ((select auth.uid()) = user_id)
WITH CHECK ((select auth.uid()) = user_id);

CREATE INDEX user_filament_settings_user_id_idx ON public.user_filament_settings (user_id);

CREATE TRIGGER update_user_filament_settings_updated_at
BEFORE UPDATE ON public.user_filament_settings
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();