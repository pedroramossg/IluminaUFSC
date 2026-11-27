-- ============================================================================
-- Ilumina UFSC — Migration Fase 3: Web Push Subscriptions & Scheduled Departures
-- 100% idempotente, com RLS estrito por auth.uid() e limpeza LGPD atualizada.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Assinaturas Web Push (public.push_subscriptions)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, endpoint)
);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS push_subscriptions_select_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_select_own ON public.push_subscriptions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS push_subscriptions_insert_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_insert_own ON public.push_subscriptions
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS push_subscriptions_update_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_update_own ON public.push_subscriptions
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS push_subscriptions_delete_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_delete_own ON public.push_subscriptions
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 2. Horários Programados de Saída (public.scheduled_departures)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.scheduled_departures (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  departure_time text NOT NULL CHECK (departure_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.scheduled_departures ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS scheduled_departures_select_own ON public.scheduled_departures;
CREATE POLICY scheduled_departures_select_own ON public.scheduled_departures
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS scheduled_departures_insert_own ON public.scheduled_departures;
CREATE POLICY scheduled_departures_insert_own ON public.scheduled_departures
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS scheduled_departures_update_own ON public.scheduled_departures;
CREATE POLICY scheduled_departures_update_own ON public.scheduled_departures
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS scheduled_departures_delete_own ON public.scheduled_departures;
CREATE POLICY scheduled_departures_delete_own ON public.scheduled_departures
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 3. Exclusão de Dados LGPD atualizada (delete_my_account_data)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.delete_my_account_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para excluir conta.';
  END IF;

  -- Anonimiza eventos de postes e remove coordenadas do autor
  UPDATE public.lamp_post_events
  SET user_id = NULL,
      reporter_lat = NULL,
      reporter_lng = NULL
  WHERE user_id = v_uid;

  DELETE FROM public.group_messages WHERE sender_id = v_uid;
  DELETE FROM public.walking_groups WHERE creator_id = v_uid;
  DELETE FROM public.group_members WHERE user_id = v_uid;
  DELETE FROM public.incident_reports WHERE user_id = v_uid;
  DELETE FROM public.edge_ratings WHERE user_id = v_uid;
  DELETE FROM public.women_vouches WHERE voucher_id = v_uid OR target_id = v_uid;
  DELETE FROM public.user_blocks WHERE blocker_id = v_uid OR blocked_id = v_uid;
  DELETE FROM public.moderation_reports WHERE reporter_id = v_uid OR target_user_id = v_uid;
  DELETE FROM public.push_subscriptions WHERE user_id = v_uid;
  DELETE FROM public.scheduled_departures WHERE user_id = v_uid;
  DELETE FROM public.profiles WHERE id = v_uid;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_user_id', v_uid
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_account_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account_data() TO authenticated;
