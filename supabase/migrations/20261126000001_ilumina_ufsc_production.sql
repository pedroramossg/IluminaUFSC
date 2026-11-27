-- ============================================================================
-- Ilumina UFSC — Migration de Produção (PostgreSQL / Supabase)
-- Schema completo, idempotente, com RLS 100% habilitado, triggers anti-escalação,
-- RPCs atômicos SECURITY DEFINER, Storage privado e Realtime.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Validação institucional @ufsc.br e classificação de acesso Espaço Mulheres
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_valid_ufsc_email(email text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_trimmed text;
  v_parts text[];
  v_local text;
  v_domain text;
BEGIN
  IF email IS NULL THEN
    RETURN false;
  END IF;

  v_trimmed := lower(trim(email));
  IF char_length(v_trimmed) < 5 OR char_length(v_trimmed) > 120 THEN
    RETURN false;
  END IF;

  IF v_trimmed ~ '[<>\s]' THEN
    RETURN false;
  END IF;

  v_parts := string_to_array(v_trimmed, '@');
  IF array_length(v_parts, 1) <> 2 THEN
    RETURN false;
  END IF;

  v_local := v_parts[1];
  v_domain := v_parts[2];

  IF char_length(v_local) = 0 OR char_length(v_domain) = 0 THEN
    RETURN false;
  END IF;

  IF left(v_domain, 1) = '.' OR position('..' IN v_domain) > 0 THEN
    RETURN false;
  END IF;

  RETURN v_domain = ANY (ARRAY[
    'ufsc.br',
    'grad.ufsc.br',
    'posgrad.ufsc.br',
    'contato.ufsc.br',
    'ctc.ufsc.br',
    'cse.ufsc.br',
    'cfh.ufsc.br',
    'cce.ufsc.br',
    'ccj.ufsc.br',
    'ccs.ufsc.br',
    'ccb.ufsc.br',
    'cca.ufsc.br',
    'cfm.ufsc.br',
    'cds.ufsc.br',
    'ced.ufsc.br',
    'hu.ufsc.br'
  ]);
END;
$$;

CREATE OR REPLACE FUNCTION public.compute_initial_women_status(email text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_local text;
  v_segments text[];
  v_first_seg text;
  v_norm text;
BEGIN
  IF NOT public.is_valid_ufsc_email(email) THEN
    RETURN 'none';
  END IF;

  v_local := split_part(lower(trim(email)), '@', 1);
  v_segments := regexp_split_to_array(v_local, '[._+\-]+');
  v_first_seg := v_segments[1];

  IF v_first_seg IS NULL OR v_first_seg = '' OR v_first_seg ~ '^[0-9]' THEN
    RETURN 'pending';
  END IF;

  v_norm := translate(
    lower(v_first_seg),
    'áàâãäéèêëíìîïóòôõöúùûüçñ',
    'aaaaaeeeeiiiiooooouuuucn'
  );
  v_norm := regexp_replace(v_norm, '[^a-z]', '', 'g');

  IF char_length(v_norm) < 2 THEN
    RETURN 'pending';
  END IF;

  -- Rejeita sobrenomes comuns como primeiro segmento (ex.: silva.joao@ ou p.silva@)
  IF v_norm = ANY (ARRAY[
    'silva','souza','sousa','costa','pereira','oliveira','ferreira','almeida',
    'lima','rocha','moura','teixeira','moreira','vieira','batista','nogueira',
    'barbosa','cunha','braga','faria','mota','maia','paiva','rosa','garcia',
    'santos','ramos','becker','duarte','carvalho','ribeiro','martins','gomes',
    'mendes','nunes','cardoso','machado','correa','correia','pinto','dias',
    'castro','campos','melo','mello','araujo','fernandes','rodrigues','alves'
  ]) THEN
    RETURN 'pending';
  END IF;

  -- Lista explícita de nomes masculinos -> acesso bloqueado ('none')
  IF v_norm = ANY (ARRAY[
    'alex','alexandre','andre','angelo','antonio','arthur','artur','augusto',
    'benjamin','bernardo','breno','bruno','caio','carlos','caua','cesar','christian',
    'cristiano','daniel','danilo','davi','david','diego','diogo','douglas',
    'eduardo','elias','emanuel','emerson','enrico','enzo','eric','erick','estevao',
    'evandro','everton','fabio','fabricio','felipe','fernando','filipe','flavio',
    'francisco','frederico','gabriel','gael','gilberto','giovani','giovanni',
    'guilherme','gustavo','hector','heitor','henrique','hugo','ian','igor',
    'isaac','ismael','ivan','janderson','jefferson','joao','joaquim','jonas',
    'jonathan','jorge','jose','joshua','juan','juliano','julio','kaio','kaua',
    'kevin','kleber','leandro','leonardo','levi','lorenzo','luan','luca','lucas',
    'luciano','luis','luiz','maicon','manoel','manuel','marcelo','marcio','marco',
    'marcos','mateus','matheus','mauricio','max','miguel','moises','murilo',
    'nathan','nelson','nicholas','nicolas','nikolas','noah','otavio','pablo',
    'patrick','paulo','pedro','rafael','raoni','raul','renan','renato','ricardo',
    'roberto','rodrigo','roger','rogerio','romulo','ronaldo','ruan','ryan',
    'samuel','sandro','saulo','sergio','silvio','tales','thales','theo','thiago',
    'thomas','tiago','tomas','valter','vagner','vinicio','vinicius','vitor',
    'victor','wagner','wallace','wesley','william','yago','yan','yuri'
  ]) THEN
    RETURN 'none';
  END IF;

  -- Lista explícita de nomes femininos -> verificado ('verified') sem heurística endsWith('a')
  IF v_norm = ANY (ARRAY[
    'adriana','agatha','alessandra','alice','aline','amanda','ana','analu',
    'andrea','andreia','andressa','angelica','anna','antonia','ariane','aurora',
    'ayla','barbara','beatriz','beatryz','bela','bella','bia','bianca','brenda',
    'bruna','camila','carina','carla','carol','carolina','caroline','catarina',
    'cecilia','celina','chloe','cibele','clara','clarice','claudia','cristiana',
    'cristiane','cristina','dafne','daiane','daniela','daniele','danielle',
    'dayane','debora','denise','diana','duda','eduarda','elaine','elena',
    'eliana','eliane','elisa','elisangela','eloa','eloah','eloisa','emily',
    'erica','estela','ester','esther','eunice','evelin','evelyn','fabiana',
    'fabiane','fabiola','fernanda','flavia','franciele','gabi','gabriela',
    'gabrielle','gaia','giovana','giovanna','gislaine','giselle','giulia',
    'graziela','helen','helena','heloisa','ines','ingrid','iris','isabel',
    'isabela','isabella','isadora','isis','ivete','ivone','izabela','jaqueline',
    'jessica','jhenifer','joana','joyce','julia','juliana','juliane','kamilly',
    'karen','karina','karine','katerine','katia','keila','kellen','kelly',
    'keyla','lais','lara','larissa','laura','lavinia','leticia','lidia','ligia',
    'lilian','livia','lorena','lourdes','luana','lucia','luciana','luciane',
    'luisa','luiza','luna','mabel','maite','malu','manu','manuela','marcela',
    'marcia','mari','maria','mariana','mariane','marina','marisa','marlene',
    'marta','maya','mayara','melissa','michele','michelle','milena','mirella',
    'mirelle','miriam','monica','nadia','naiara','naomi','natalia','natasha',
    'nati','nayara','nicole','nicoly','nina','noemi','paloma','paola','patricia',
    'paula','poliana','priscila','rafaela','raiane','raissa','raquel','rayane',
    'rayssa','rebeca','rebecca','regina','renata','roberta','rosana','rosangela',
    'rute','sabrina','salete','samara','sandra','sara','sarah','sheila','silvia',
    'simone','sofia','solange','sophia','stefany','stella','stephany','suelen',
    'suellen','taila','taina','talita','tamires','tatiana','tatiane','thais',
    'thaiz','thalita','thamires','thayna','valentina','valeria','vanessa',
    'veronica','victoria','vitoria','viviane','yara','yasmin','yasmim','zoe'
  ]) THEN
    RETURN 'verified';
  END IF;

  RETURN 'pending';
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Tabela profiles + Triggers de Integridade + View pública sem PII
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 2 AND 100 AND full_name !~ '[<>]'),
  ufsc_email text UNIQUE NOT NULL CHECK (public.is_valid_ufsc_email(ufsc_email)),
  affiliation text NOT NULL CHECK (char_length(trim(affiliation)) BETWEEN 2 AND 100 AND affiliation !~ '[<>]'),
  women_space_status text NOT NULL DEFAULT 'pending'
    CHECK (women_space_status IN ('none','pending','verified','revoked')),
  lgpd_terms_version text NOT NULL CHECK (char_length(trim(lgpd_terms_version)) BETWEEN 1 AND 30),
  lgpd_accepted_at timestamptz NOT NULL,
  selected_buildings text[] NOT NULL DEFAULT ARRAY['bu','ru','cce'],
  time_slot text NOT NULL DEFAULT '21h–23h',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.enforce_profile_insert_security()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_email text;
BEGIN
  IF NOT public.is_valid_ufsc_email(NEW.ufsc_email) THEN
    RAISE EXCEPTION 'E-mail institucional UFSC inválido.';
  END IF;

  NEW.ufsc_email := lower(trim(NEW.ufsc_email));

  IF auth.role() = 'authenticated' OR current_user = 'authenticated' THEN
    v_jwt_email := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
    IF v_jwt_email = '' OR NEW.ufsc_email IS DISTINCT FROM v_jwt_email THEN
      RAISE EXCEPTION 'E-mail institucional deve corresponder à conta autenticada.';
    END IF;
  END IF;

  -- Autoridade de servidor: calcula women_space_status sempre no banco na criação
  NEW.women_space_status := public.compute_initial_women_status(NEW.ufsc_email);
  NEW.created_at := COALESCE(NEW.created_at, now());
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_women_status_self_escalation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.ufsc_email := lower(trim(NEW.ufsc_email));

  IF (auth.role() = 'authenticated' AND current_user = 'authenticated')
     OR (auth.role() = 'authenticated' AND coalesce(current_setting('app.internal_profile_update', true), '') <> 'on') THEN
    IF NEW.women_space_status IS DISTINCT FROM OLD.women_space_status THEN
      RAISE EXCEPTION 'Alteração direta de women_space_status não é permitida.';
    END IF;
    IF NEW.ufsc_email IS DISTINCT FROM OLD.ufsc_email THEN
      RAISE EXCEPTION 'Alteração de ufsc_email não é permitida.';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_profile_insert_security() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_women_status_self_escalation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_insert_security ON public.profiles;
CREATE TRIGGER trg_profiles_insert_security
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_insert_security();

DROP TRIGGER IF EXISTS trg_profiles_prevent_escalation ON public.profiles;
CREATE TRIGGER trg_profiles_prevent_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_women_status_self_escalation();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id AND public.is_valid_ufsc_email(ufsc_email));

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS profiles_delete_own ON public.profiles;
CREATE POLICY profiles_delete_own ON public.profiles
  FOR DELETE
  TO authenticated
  USING (auth.uid() = id);

-- View pública apenas para usuários autenticados, ocultando ufsc_email e metadados LGPD
CREATE OR REPLACE VIEW public.campus_peer_profiles AS
SELECT
  id,
  full_name,
  affiliation,
  women_space_status
FROM public.profiles;

REVOKE ALL ON public.campus_peer_profiles FROM PUBLIC, anon;
GRANT SELECT ON public.campus_peer_profiles TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Tabela women_vouches & RPC vouch_for_woman_account
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.women_vouches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (voucher_id, target_id),
  CHECK (voucher_id <> target_id)
);

CREATE INDEX IF NOT EXISTS idx_women_vouches_target_id
  ON public.women_vouches (target_id);

ALTER TABLE public.women_vouches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS women_vouches_select_involved ON public.women_vouches;
CREATE POLICY women_vouches_select_involved ON public.women_vouches
  FOR SELECT
  TO authenticated
  USING (auth.uid() = voucher_id OR auth.uid() = target_id);

CREATE OR REPLACE FUNCTION public.vouch_for_woman_account(p_target_email text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_voucher_id uuid;
  v_voucher_status text;
  v_target public.profiles%ROWTYPE;
  v_vouch_count int;
  v_verified boolean := false;
BEGIN
  v_voucher_id := auth.uid();
  IF v_voucher_id IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para validar colegas.';
  END IF;

  SELECT women_space_status INTO v_voucher_status
  FROM public.profiles
  WHERE id = v_voucher_id;

  IF v_voucher_status IS DISTINCT FROM 'verified' THEN
    RAISE EXCEPTION 'Apenas contas verificadas no Espaço Mulheres podem validar outras colegas.';
  END IF;

  IF NOT public.is_valid_ufsc_email(p_target_email) THEN
    RAISE EXCEPTION 'Informe um e-mail institucional @ufsc.br válido.';
  END IF;

  SELECT * INTO v_target
  FROM public.profiles
  WHERE lower(ufsc_email) = lower(trim(p_target_email))
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conta institucional não encontrada no Ilumina UFSC.';
  END IF;

  IF v_target.id = v_voucher_id THEN
    RAISE EXCEPTION 'Não é possível validar a própria conta.';
  END IF;

  IF v_target.women_space_status <> 'pending' THEN
    RAISE EXCEPTION 'Esta conta não está pendente de validação para o Espaço Mulheres.';
  END IF;

  INSERT INTO public.women_vouches (voucher_id, target_id)
  VALUES (v_voucher_id, v_target.id)
  ON CONFLICT (voucher_id, target_id) DO NOTHING;

  SELECT count(DISTINCT voucher_id)::int INTO v_vouch_count
  FROM public.women_vouches
  WHERE target_id = v_target.id;

  IF v_vouch_count >= 2 THEN
    PERFORM set_config('app.internal_profile_update', 'on', true);
    UPDATE public.profiles
    SET women_space_status = 'verified',
        updated_at = now()
    WHERE id = v_target.id
      AND women_space_status = 'pending';
    PERFORM set_config('app.internal_profile_update', 'off', true);
    v_verified := true;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'verified', v_verified,
    'vouch_count', v_vouch_count,
    'target_id', v_target.id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.vouch_for_woman_account(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vouch_for_woman_account(text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Postes de Iluminação (lamp_posts & lamp_post_events) + Seed 12 postes
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.lamp_posts (
  id text PRIMARY KEY,
  name text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  status text NOT NULL CHECK (status IN ('aceso','oscilando','queimado')),
  burn_reason text CHECK (burn_reason IN ('depredacao_festa','falha_eletrica')),
  connected_edge_ids text[] NOT NULL DEFAULT '{}',
  last_updated timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.lamp_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lamp_posts_select_all ON public.lamp_posts;
CREATE POLICY lamp_posts_select_all ON public.lamp_posts
  FOR SELECT
  TO anon, authenticated
  USING (true);

INSERT INTO public.lamp_posts (id, name, lat, lng, status, burn_reason, connected_edge_ids, last_updated)
VALUES
  ('POSTE-BU-01', 'Poste BU Entrada Oeste', -27.600201, -48.52044, 'aceso', NULL, ARRAY['edge-bu-reitoria'], '2026-11-16T10:00:00Z'),
  ('POSTE-RU-03', 'Poste RU Alameda das Palmeiras', -27.602027, -48.520576, 'aceso', NULL, ARRAY['edge-reitoria-ru'], '2026-11-16T10:00:00Z'),
  ('POSTE-CCE-02', 'Poste CCE Passarela Central', -27.599571, -48.520658, 'aceso', NULL, ARRAY['edge-cce-bu'], '2026-11-16T10:00:00Z'),
  ('POSTE-BOSQUE-04', 'Poste Bosque Trilha Iluminada', -27.602743, -48.521368, 'aceso', NULL, ARRAY['edge-bosque-reitoria'], '2026-11-16T10:00:00Z'),
  ('POSTE-CCJ-01', 'Poste CCJ Acesso Reitoria', -27.599613, -48.5205, 'aceso', NULL, ARRAY['edge-ccj-reitoria'], '2026-11-16T10:00:00Z'),
  ('POSTE-VITOR-02', 'Poste Des. Vítor Lima Passagem', -27.599986, -48.519691, 'aceso', NULL, ARRAY['edge-cse-eps'], '2026-11-16T10:00:00Z'),
  ('POSTE-CSE-01', 'Poste CSE Travessa Jurídica', -27.598804, -48.521841, 'aceso', NULL, ARRAY['edge-ccj-cse'], '2026-11-16T10:00:00Z'),
  ('POSTE-CFH-02', 'Poste CFH Acesso Centro de Eventos', -27.60191, -48.52191, 'aceso', NULL, ARRAY['edge-cultura-cfh'], '2026-11-16T10:00:00Z'),
  ('POSTE-EQA-01', 'Poste Túnel EQA Acesso Norte', -27.59985, -48.51855, 'queimado', 'depredacao_festa', ARRAY['edge-eps-eqa-tunel'], '2026-11-18T22:15:00Z'),
  ('POSTE-CDS-01', 'Poste CDS Pista Central', -27.60365, -48.52055, 'oscilando', NULL, ARRAY['edge-cds-bu'], '2026-11-18T21:40:00Z'),
  ('POSTE-DCE-01', 'Poste Travessa CFH ↔ DCE', -27.6022, -48.5229, 'aceso', NULL, ARRAY['edge-cfh-dce'], '2026-11-18T20:00:00Z'),
  ('POSTE-ELASE-01', 'Poste Saída Sul Elase', -27.6043, -48.5194, 'oscilando', NULL, ARRAY['edge-cfm-elase'], '2026-11-18T21:55:00Z')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.lamp_post_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id text NOT NULL REFERENCES public.lamp_posts(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reported_status text NOT NULL CHECK (reported_status IN ('aceso','oscilando','queimado')),
  applied_status text NOT NULL CHECK (applied_status IN ('aceso','oscilando','queimado')),
  burn_reason text CHECK (burn_reason IN ('depredacao_festa','falha_eletrica')),
  reporter_lat double precision,
  reporter_lng double precision,
  distance_meters double precision,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lamp_post_events_user_recent
  ON public.lamp_post_events (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lamp_post_events_post_recent
  ON public.lamp_post_events (post_id, created_at DESC);

ALTER TABLE public.lamp_post_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lamp_post_events_select_own ON public.lamp_post_events;
CREATE POLICY lamp_post_events_select_own ON public.lamp_post_events
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.report_lamp_post_status(
  p_post_id text,
  p_status text,
  p_burn_reason text DEFAULT NULL,
  p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_recent_count int;
  v_post public.lamp_posts%ROWTYPE;
  v_burn_reason text;
  v_distance_meters double precision := NULL;
  v_dlat double precision;
  v_dlng double precision;
  v_a double precision;
  v_has_corroboration boolean := false;
  v_applied_status text;
  v_quorum_pending boolean := false;
  v_now timestamptz := now();
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para atualizar postes.';
  END IF;

  IF p_status NOT IN ('aceso','oscilando','queimado') THEN
    RAISE EXCEPTION 'Status de poste inválido.';
  END IF;

  IF p_burn_reason IS NOT NULL AND p_burn_reason NOT IN ('depredacao_festa','falha_eletrica') THEN
    RAISE EXCEPTION 'Motivo de falha inválido.';
  END IF;

  IF (p_lat IS NOT NULL AND (p_lat < -90 OR p_lat > 90))
     OR (p_lng IS NOT NULL AND (p_lng < -180 OR p_lng > 180)) THEN
    RAISE EXCEPTION 'Coordenadas geográficas inválidas.';
  END IF;

  SELECT count(*)::int INTO v_recent_count
  FROM public.lamp_post_events
  WHERE user_id = v_user_id
    AND created_at >= v_now - interval '1 hour';

  IF v_recent_count >= 5 THEN
    RAISE EXCEPTION 'Limite de atualizações por hora atingido. Tente novamente em instantes.';
  END IF;

  SELECT * INTO v_post
  FROM public.lamp_posts
  WHERE id = p_post_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Poste não encontrado.';
  END IF;

  IF p_lat IS NOT NULL AND p_lng IS NOT NULL THEN
    v_dlat := radians(p_lat - v_post.lat);
    v_dlng := radians(p_lng - v_post.lng);
    v_a := power(sin(v_dlat / 2.0), 2)
         + cos(radians(v_post.lat)) * cos(radians(p_lat)) * power(sin(v_dlng / 2.0), 2);
    v_distance_meters := 2.0 * 6371000.0 * asin(least(1.0, sqrt(greatest(0.0, v_a))));
  END IF;

  v_burn_reason := CASE WHEN p_status = 'queimado' THEN p_burn_reason ELSE NULL END;
  v_applied_status := p_status;

  -- Proteção anti-sabotagem: evita marcar poste aceso como queimado sem proximidade (<=150m) ou quórum
  IF v_post.status = 'aceso' AND p_status = 'queimado' THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.lamp_post_events e
      WHERE e.post_id = p_post_id
        AND e.user_id IS DISTINCT FROM v_user_id
        AND e.reported_status IN ('queimado', 'oscilando')
        AND e.created_at >= v_now - interval '6 hours'
    ) INTO v_has_corroboration;

    IF NOT v_has_corroboration AND (v_distance_meters IS NULL OR v_distance_meters > 150.0) THEN
      v_applied_status := 'oscilando';
      v_quorum_pending := true;
    END IF;
  END IF;

  UPDATE public.lamp_posts
  SET status = v_applied_status,
      burn_reason = CASE WHEN v_applied_status = 'queimado' THEN v_burn_reason ELSE NULL END,
      last_updated = v_now
  WHERE id = p_post_id;

  INSERT INTO public.lamp_post_events (
    post_id,
    user_id,
    reported_status,
    applied_status,
    burn_reason,
    reporter_lat,
    reporter_lng,
    distance_meters,
    created_at
  ) VALUES (
    p_post_id,
    v_user_id,
    p_status,
    v_applied_status,
    v_burn_reason,
    p_lat,
    p_lng,
    v_distance_meters,
    v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'post_id', p_post_id,
    'applied_status', v_applied_status,
    'quorum_pending', v_quorum_pending,
    'last_updated', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.report_lamp_post_status(text, text, text, double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_lamp_post_status(text, text, text, double precision, double precision) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Avaliações de Trechos (edge_ratings) + View Agregada
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.edge_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edge_id text NOT NULL CHECK (char_length(trim(edge_id)) BETWEEN 1 AND 100),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (edge_id, user_id)
);

ALTER TABLE public.edge_ratings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS edge_ratings_select_own ON public.edge_ratings;
CREATE POLICY edge_ratings_select_own ON public.edge_ratings
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS edge_ratings_insert_own ON public.edge_ratings;
CREATE POLICY edge_ratings_insert_own ON public.edge_ratings
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS edge_ratings_update_own ON public.edge_ratings;
CREATE POLICY edge_ratings_update_own ON public.edge_ratings
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS edge_ratings_delete_own ON public.edge_ratings;
CREATE POLICY edge_ratings_delete_own ON public.edge_ratings
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

CREATE OR REPLACE VIEW public.edge_rating_summaries AS
SELECT
  edge_id,
  round(avg(rating)::numeric, 2)::double precision AS average_rating,
  count(*)::int AS count
FROM public.edge_ratings
GROUP BY edge_id;

REVOKE ALL ON public.edge_rating_summaries FROM PUBLIC;
GRANT SELECT ON public.edge_rating_summaries TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. Denúncias e Relatos (incident_reports) + Rate Limit + View Pública
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.incident_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (category IN ('iluminacao','assedio','suspeito','manutencao','outro')),
  location_name text NOT NULL CHECK (char_length(trim(location_name)) BETWEEN 2 AND 120 AND location_name !~ '[<>]'),
  location_node_id text,
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 10 AND 500 AND description !~ '[<>]'),
  is_confidential boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','em_analise','resolvido')),
  photo_storage_path text CHECK (photo_storage_path IS NULL OR (char_length(photo_storage_path) <= 240 AND photo_storage_path !~ '[<>]')),
  reported_abuse_count int NOT NULL DEFAULT 0 CHECK (reported_abuse_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_incident_reports_user_recent
  ON public.incident_reports (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_incident_reports_created_at
  ON public.incident_reports (created_at DESC);

CREATE OR REPLACE FUNCTION public.check_incident_report_rate_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_recent_count int;
BEGIN
  v_uid := COALESCE(NEW.user_id, auth.uid());

  IF auth.role() = 'authenticated' OR current_user = 'authenticated' THEN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'Autenticação obrigatória para registrar denúncias.';
    END IF;
    NEW.user_id := auth.uid();
    NEW.status := 'pendente';
    NEW.reported_abuse_count := 0;
    v_uid := auth.uid();
  END IF;

  IF v_uid IS NOT NULL THEN
    IF NEW.photo_storage_path IS NOT NULL AND NEW.photo_storage_path NOT LIKE (v_uid::text || '/%') THEN
      RAISE EXCEPTION 'Caminho de evidência não pertence ao usuário autenticado.';
    END IF;

    SELECT count(*)::int INTO v_recent_count
    FROM public.incident_reports
    WHERE user_id = v_uid
      AND created_at >= now() - interval '1 hour';

    IF v_recent_count >= 5 THEN
      RAISE EXCEPTION 'Limite de denúncias por hora atingido. Em emergência ligue 190 ou (48) 3721-9555.';
    END IF;
  END IF;

  NEW.created_at := COALESCE(NEW.created_at, now());
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_incident_report_tampering()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF (auth.role() = 'authenticated' AND current_user = 'authenticated')
     OR (auth.role() = 'authenticated' AND coalesce(current_setting('app.internal_report_update', true), '') <> 'on') THEN
    IF NEW.reported_abuse_count IS DISTINCT FROM OLD.reported_abuse_count THEN
      RAISE EXCEPTION 'Alteração direta de reported_abuse_count não é permitida.';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Alteração direta de status da denúncia não é permitida.';
    END IF;
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Alteração de autor da denúncia não é permitida.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.check_incident_report_rate_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_incident_report_tampering() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_incident_reports_rate_limit ON public.incident_reports;
CREATE TRIGGER trg_incident_reports_rate_limit
  BEFORE INSERT ON public.incident_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.check_incident_report_rate_limit();

DROP TRIGGER IF EXISTS trg_incident_reports_prevent_tampering ON public.incident_reports;
CREATE TRIGGER trg_incident_reports_prevent_tampering
  BEFORE UPDATE ON public.incident_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_incident_report_tampering();

ALTER TABLE public.incident_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS incident_reports_select_safe ON public.incident_reports;
CREATE POLICY incident_reports_select_safe ON public.incident_reports
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = user_id
    OR (NOT is_confidential AND reported_abuse_count < 3)
  );

DROP POLICY IF EXISTS incident_reports_insert_own ON public.incident_reports;
CREATE POLICY incident_reports_insert_own ON public.incident_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS incident_reports_update_own ON public.incident_reports;
CREATE POLICY incident_reports_update_own ON public.incident_reports
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS incident_reports_delete_own ON public.incident_reports;
CREATE POLICY incident_reports_delete_own ON public.incident_reports
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- View pública para comunidade autenticada: anonimiza author_id quando is_confidential=true
-- e oculta denúncias moderadas (reported_abuse_count >= 3)
CREATE OR REPLACE VIEW public.public_incident_reports AS
SELECT
  id,
  CASE WHEN is_confidential THEN NULL ELSE user_id END AS author_id,
  category,
  location_name,
  location_node_id,
  description,
  is_confidential,
  status,
  photo_storage_path,
  reported_abuse_count,
  created_at
FROM public.incident_reports
WHERE reported_abuse_count < 3;

REVOKE ALL ON public.public_incident_reports FROM PUBLIC, anon;
GRANT SELECT ON public.public_incident_reports TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. Bloqueios de Usuário (user_blocks) — necessário nas políticas de grupos
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.user_blocks (
  blocker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_blocks_select_own ON public.user_blocks;
CREATE POLICY user_blocks_select_own ON public.user_blocks
  FOR SELECT
  TO authenticated
  USING (auth.uid() = blocker_id);

DROP POLICY IF EXISTS user_blocks_insert_own ON public.user_blocks;
CREATE POLICY user_blocks_insert_own ON public.user_blocks
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = blocker_id);

DROP POLICY IF EXISTS user_blocks_delete_own ON public.user_blocks;
CREATE POLICY user_blocks_delete_own ON public.user_blocks
  FOR DELETE
  TO authenticated
  USING (auth.uid() = blocker_id);

-- ----------------------------------------------------------------------------
-- 8. Grupos de Caminhada (walking_groups & group_members) + RPCs
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.walking_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 60 AND title !~ '[<>]'),
  group_title text NOT NULL CHECK (char_length(trim(group_title)) BETWEEN 3 AND 60 AND group_title !~ '[<>]'),
  origin_id text NOT NULL CHECK (char_length(trim(origin_id)) BETWEEN 1 AND 60),
  destination_id text NOT NULL CHECK (char_length(trim(destination_id)) BETWEEN 1 AND 60),
  departure_time text NOT NULL CHECK (departure_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  meeting_point text CHECK (meeting_point IS NULL OR (char_length(meeting_point) <= 100 AND meeting_point !~ '[<>]')),
  women_only boolean NOT NULL DEFAULT false,
  max_seats int NOT NULL DEFAULT 6 CHECK (max_seats BETWEEN 2 AND 12),
  invite_token text UNIQUE NOT NULL DEFAULT encode(gen_random_bytes(12), 'hex'),
  current_status text NOT NULL DEFAULT 'aguardando' CHECK (current_status IN ('aguardando','a_caminho','concluido')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.group_members (
  group_id uuid NOT NULL REFERENCES public.walking_groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_group_members_user_id
  ON public.group_members (user_id);

CREATE OR REPLACE FUNCTION public.add_creator_to_group_members()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.group_members (group_id, user_id)
  VALUES (NEW.id, NEW.creator_id)
  ON CONFLICT (group_id, user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.add_creator_to_group_members() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_walking_groups_add_creator ON public.walking_groups;
CREATE TRIGGER trg_walking_groups_add_creator
  AFTER INSERT ON public.walking_groups
  FOR EACH ROW
  EXECUTE FUNCTION public.add_creator_to_group_members();

ALTER TABLE public.walking_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS walking_groups_select_authorized ON public.walking_groups;
CREATE POLICY walking_groups_select_authorized ON public.walking_groups
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks b
      WHERE (b.blocker_id = walking_groups.creator_id AND b.blocked_id = auth.uid())
         OR (b.blocker_id = auth.uid() AND b.blocked_id = walking_groups.creator_id)
    )
    AND (
      women_only = false
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid() AND p.women_space_status = 'verified'
      )
    )
  );

DROP POLICY IF EXISTS walking_groups_insert_creator ON public.walking_groups;
CREATE POLICY walking_groups_insert_creator ON public.walking_groups
  FOR INSERT
  TO authenticated
  WITH CHECK (
    creator_id = auth.uid()
    AND (
      women_only = false
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid() AND p.women_space_status = 'verified'
      )
    )
  );

DROP POLICY IF EXISTS walking_groups_update_creator ON public.walking_groups;
CREATE POLICY walking_groups_update_creator ON public.walking_groups
  FOR UPDATE
  TO authenticated
  USING (creator_id = auth.uid())
  WITH CHECK (
    creator_id = auth.uid()
    AND (
      women_only = false
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid() AND p.women_space_status = 'verified'
      )
    )
  );

DROP POLICY IF EXISTS walking_groups_delete_creator ON public.walking_groups;
CREATE POLICY walking_groups_delete_creator ON public.walking_groups
  FOR DELETE
  TO authenticated
  USING (creator_id = auth.uid());

DROP POLICY IF EXISTS group_members_select_visible_group ON public.group_members;
CREATE POLICY group_members_select_visible_group ON public.group_members
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.walking_groups g
      WHERE g.id = group_members.group_id
        AND NOT EXISTS (
          SELECT 1 FROM public.user_blocks b
          WHERE (b.blocker_id = g.creator_id AND b.blocked_id = auth.uid())
             OR (b.blocker_id = auth.uid() AND b.blocked_id = g.creator_id)
        )
        AND (
          g.women_only = false
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.women_space_status = 'verified'
          )
        )
    )
  );

-- Apenas o criador pode inserir diretamente sua própria entrada; demais entram via join_walking_group
DROP POLICY IF EXISTS group_members_insert_creator_self ON public.group_members;
CREATE POLICY group_members_insert_creator_self ON public.group_members
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.walking_groups g
      WHERE g.id = group_members.group_id
        AND g.creator_id = auth.uid()
    )
  );

CREATE OR REPLACE FUNCTION public.join_walking_group(p_group_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_group public.walking_groups%ROWTYPE;
  v_women_status text;
  v_is_blocked boolean;
  v_already_member boolean;
  v_count int;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para entrar em um grupo.';
  END IF;

  SELECT * INTO v_group
  FROM public.walking_groups
  WHERE id = p_group_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Grupo de caminhada não encontrado.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_blocks b
    WHERE (b.blocker_id = v_group.creator_id AND b.blocked_id = v_uid)
       OR (b.blocker_id = v_uid AND b.blocked_id = v_group.creator_id)
  ) INTO v_is_blocked;

  IF v_is_blocked THEN
    RAISE EXCEPTION 'Não é possível ingressar neste grupo.';
  END IF;

  IF v_group.women_only THEN
    SELECT women_space_status INTO v_women_status
    FROM public.profiles
    WHERE id = v_uid;

    IF v_women_status IS DISTINCT FROM 'verified' THEN
      RAISE EXCEPTION 'Este grupo é exclusivo para contas verificadas no Espaço Mulheres.';
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = p_group_id AND user_id = v_uid
  ) INTO v_already_member;

  SELECT count(*)::int INTO v_count
  FROM public.group_members
  WHERE group_id = p_group_id;

  IF v_already_member THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_member', true,
      'group_id', p_group_id,
      'member_count', v_count
    );
  END IF;

  IF v_count >= v_group.max_seats THEN
    RAISE EXCEPTION 'Grupo sem vagas disponíveis no momento.';
  END IF;

  INSERT INTO public.group_members (group_id, user_id)
  VALUES (p_group_id, v_uid)
  ON CONFLICT (group_id, user_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'already_member', false,
    'group_id', p_group_id,
    'member_count', v_count + 1
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_walking_group(p_group_id uuid)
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
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  DELETE FROM public.group_members
  WHERE group_id = p_group_id
    AND user_id = v_uid;

  RETURN jsonb_build_object(
    'success', true,
    'group_id', p_group_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_group_member(p_group_id uuid, p_member_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_creator_id uuid;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  SELECT creator_id INTO v_creator_id
  FROM public.walking_groups
  WHERE id = p_group_id;

  IF v_creator_id IS NULL THEN
    RAISE EXCEPTION 'Grupo não encontrado.';
  END IF;

  IF v_creator_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Apenas quem criou o grupo pode remover participantes.';
  END IF;

  IF p_member_id = v_uid THEN
    RAISE EXCEPTION 'Use a opção de sair do grupo para remover sua própria participação.';
  END IF;

  DELETE FROM public.group_members
  WHERE group_id = p_group_id
    AND user_id = p_member_id;

  RETURN jsonb_build_object(
    'success', true,
    'group_id', p_group_id,
    'removed_user_id', p_member_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_walking_group(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_walking_group(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.leave_walking_group(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_walking_group(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.remove_group_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_group_member(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 9. Mensagens de Chat do Grupo (group_messages) + Reações Atômicas
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.group_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.walking_groups(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  sender_name text NOT NULL CHECK (char_length(trim(sender_name)) BETWEEN 1 AND 100 AND sender_name !~ '[<>]'),
  text text NOT NULL CHECK (char_length(trim(text)) BETWEEN 1 AND 240 AND text !~ '[<>]'),
  is_system boolean NOT NULL DEFAULT false,
  reactions jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_group_messages_group_created
  ON public.group_messages (group_id, created_at ASC);

ALTER TABLE public.group_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS group_messages_select_member ON public.group_messages;
CREATE POLICY group_messages_select_member ON public.group_messages
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.walking_groups g
      JOIN public.group_members gm ON gm.group_id = g.id
      WHERE g.id = group_messages.group_id
        AND gm.user_id = auth.uid()
        AND NOT EXISTS (
          SELECT 1 FROM public.user_blocks b
          WHERE b.blocker_id = g.creator_id AND b.blocked_id = auth.uid()
        )
        AND (
          g.women_only = false
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.women_space_status = 'verified'
          )
        )
    )
  );

DROP POLICY IF EXISTS group_messages_insert_member ON public.group_messages;
CREATE POLICY group_messages_insert_member ON public.group_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.walking_groups g
      JOIN public.group_members gm ON gm.group_id = g.id
      WHERE g.id = group_messages.group_id
        AND gm.user_id = auth.uid()
        AND NOT EXISTS (
          SELECT 1 FROM public.user_blocks b
          WHERE b.blocker_id = g.creator_id AND b.blocked_id = auth.uid()
        )
        AND (
          g.women_only = false
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.women_space_status = 'verified'
          )
        )
    )
  );

CREATE OR REPLACE FUNCTION public.toggle_message_reaction(p_message_id uuid, p_emoji text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_emoji text;
  v_msg public.group_messages%ROWTYPE;
  v_authorized boolean;
  v_users jsonb;
  v_next_users jsonb;
  v_next_reactions jsonb;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  v_emoji := trim(coalesce(p_emoji, ''));
  IF char_length(v_emoji) < 1 OR char_length(v_emoji) > 16 OR v_emoji ~ '[<>]' THEN
    RAISE EXCEPTION 'Reação inválida.';
  END IF;

  SELECT * INTO v_msg
  FROM public.group_messages
  WHERE id = p_message_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mensagem não encontrada.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.walking_groups g
    JOIN public.group_members gm ON gm.group_id = g.id
    WHERE g.id = v_msg.group_id
      AND gm.user_id = v_uid
      AND NOT EXISTS (
        SELECT 1 FROM public.user_blocks b
        WHERE b.blocker_id = g.creator_id AND b.blocked_id = v_uid
      )
      AND (
        g.women_only = false
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = v_uid AND p.women_space_status = 'verified'
        )
      )
  ) INTO v_authorized;

  IF NOT v_authorized THEN
    RAISE EXCEPTION 'Sem permissão para reagir nesta conversa.';
  END IF;

  v_users := COALESCE(v_msg.reactions -> v_emoji, '[]'::jsonb);

  IF v_users @> to_jsonb(v_uid::text) THEN
    SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb) INTO v_next_users
    FROM jsonb_array_elements_text(v_users) AS elem
    WHERE elem <> v_uid::text;
  ELSE
    v_next_users := v_users || jsonb_build_array(v_uid::text);
  END IF;

  IF jsonb_array_length(v_next_users) = 0 THEN
    v_next_reactions := COALESCE(v_msg.reactions, '{}'::jsonb) - v_emoji;
  ELSE
    v_next_reactions := jsonb_set(COALESCE(v_msg.reactions, '{}'::jsonb), ARRAY[v_emoji], v_next_users, true);
  END IF;

  UPDATE public.group_messages
  SET reactions = v_next_reactions
  WHERE id = p_message_id;

  RETURN jsonb_build_object(
    'success', true,
    'message_id', p_message_id,
    'reactions', v_next_reactions
  );
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_message_reaction(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_message_reaction(uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 10. Moderação e Segurança (moderation_reports) + RPC report_safety_abuse
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.moderation_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_group_id uuid REFERENCES public.walking_groups(id) ON DELETE CASCADE,
  target_report_id uuid REFERENCES public.incident_reports(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('women_space_intrusion','harassment','spam','doxxing')),
  details text CHECK (details IS NULL OR (char_length(details) <= 500 AND details !~ '[<>]')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (target_user_id IS NOT NULL OR target_group_id IS NOT NULL OR target_report_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_moderation_reports_target_user
  ON public.moderation_reports (target_user_id, reason);

CREATE INDEX IF NOT EXISTS idx_moderation_reports_target_report
  ON public.moderation_reports (target_report_id);

ALTER TABLE public.moderation_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS moderation_reports_select_own ON public.moderation_reports;
CREATE POLICY moderation_reports_select_own ON public.moderation_reports
  FOR SELECT
  TO authenticated
  USING (auth.uid() = reporter_id);

CREATE OR REPLACE FUNCTION public.report_safety_abuse(
  p_reason text,
  p_target_user_id uuid DEFAULT NULL,
  p_target_group_id uuid DEFAULT NULL,
  p_target_report_id uuid DEFAULT NULL,
  p_details text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reporter_id uuid;
  v_duplicate boolean := false;
  v_intrusion_count int := 0;
  v_revoked boolean := false;
BEGIN
  v_reporter_id := auth.uid();
  IF v_reporter_id IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para enviar denúncia de segurança.';
  END IF;

  IF p_reason NOT IN ('women_space_intrusion','harassment','spam','doxxing') THEN
    RAISE EXCEPTION 'Motivo de denúncia inválido.';
  END IF;

  IF p_target_user_id IS NULL AND p_target_group_id IS NULL AND p_target_report_id IS NULL THEN
    RAISE EXCEPTION 'Informe um usuário, grupo ou relato alvo para moderação.';
  END IF;

  IF p_target_user_id IS NOT NULL AND p_target_user_id = v_reporter_id THEN
    RAISE EXCEPTION 'Não é possível denunciar a própria conta.';
  END IF;

  IF p_details IS NOT NULL AND (char_length(p_details) > 500 OR p_details ~ '[<>]') THEN
    RAISE EXCEPTION 'Detalhes contêm caracteres inválidos ou excedem 500 caracteres.';
  END IF;

  -- Evita inflar contagem com múltiplos envios idênticos do mesmo denunciante
  SELECT EXISTS (
    SELECT 1
    FROM public.moderation_reports m
    WHERE m.reporter_id = v_reporter_id
      AND m.reason = p_reason
      AND m.target_user_id IS NOT DISTINCT FROM p_target_user_id
      AND m.target_group_id IS NOT DISTINCT FROM p_target_group_id
      AND m.target_report_id IS NOT DISTINCT FROM p_target_report_id
  ) INTO v_duplicate;

  IF v_duplicate THEN
    RETURN jsonb_build_object(
      'success', true,
      'duplicate', true,
      'revoked', false
    );
  END IF;

  INSERT INTO public.moderation_reports (
    reporter_id,
    target_user_id,
    target_group_id,
    target_report_id,
    reason,
    details
  ) VALUES (
    v_reporter_id,
    p_target_user_id,
    p_target_group_id,
    p_target_report_id,
    p_reason,
    p_details
  );

  IF p_target_report_id IS NOT NULL THEN
    PERFORM set_config('app.internal_report_update', 'on', true);
    UPDATE public.incident_reports
    SET reported_abuse_count = (
      SELECT count(DISTINCT reporter_id)::int
      FROM public.moderation_reports
      WHERE target_report_id = p_target_report_id
    )
    WHERE id = p_target_report_id;
    PERFORM set_config('app.internal_report_update', 'off', true);
  END IF;

  IF p_reason = 'women_space_intrusion' AND p_target_user_id IS NOT NULL THEN
    SELECT count(DISTINCT reporter_id)::int INTO v_intrusion_count
    FROM public.moderation_reports
    WHERE target_user_id = p_target_user_id
      AND reason = 'women_space_intrusion';

    IF v_intrusion_count >= 2 THEN
      PERFORM set_config('app.internal_profile_update', 'on', true);
      UPDATE public.profiles
      SET women_space_status = 'revoked',
          updated_at = now()
      WHERE id = p_target_user_id;
      PERFORM set_config('app.internal_profile_update', 'off', true);

      DELETE FROM public.group_members gm
      USING public.walking_groups wg
      WHERE gm.group_id = wg.id
        AND gm.user_id = p_target_user_id
        AND wg.women_only = true;

      v_revoked := true;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'revoked', v_revoked
  );
END;
$$;

REVOKE ALL ON FUNCTION public.report_safety_abuse(text, uuid, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_safety_abuse(text, uuid, uuid, uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 11. Exclusão de Dados LGPD (delete_my_account_data)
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
  DELETE FROM public.profiles WHERE id = v_uid;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_user_id', v_uid
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_account_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account_data() TO authenticated;

-- ----------------------------------------------------------------------------
-- 12. Storage Bucket Privado `report-evidence` + Políticas RLS
-- ----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'report-evidence',
  'report-evidence',
  false,
  5242880,
  ARRAY['image/webp','image/jpeg','image/png']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS report_evidence_insert_own ON storage.objects;
CREATE POLICY report_evidence_insert_own ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'report-evidence'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS report_evidence_update_own ON storage.objects;
CREATE POLICY report_evidence_update_own ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'report-evidence'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'report-evidence'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS report_evidence_delete_own ON storage.objects;
CREATE POLICY report_evidence_delete_own ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'report-evidence'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS report_evidence_select_authenticated ON storage.objects;
CREATE POLICY report_evidence_select_authenticated ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'report-evidence'
    AND auth.role() = 'authenticated'
  );

-- ----------------------------------------------------------------------------
-- 13. Publicação Supabase Realtime (idempotente por tabela)
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.lamp_posts;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.incident_reports;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.walking_groups;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.group_members;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.group_messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

