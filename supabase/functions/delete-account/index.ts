import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Método não permitido.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')?.trim();
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse({ error: 'Configuração de servidor incompleta.' }, 500);
  }

  const authHeader = req.headers.get('Authorization')?.trim();
  if (!authHeader || !/^Bearer\s+\S+$/i.test(authHeader)) {
    return jsonResponse({ error: 'Token de autenticação ausente ou inválido.' }, 401);
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: { Authorization: authHeader },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser();

  if (userError || !user) {
    return jsonResponse({ error: 'Sessão inválida ou expirada.' }, 401);
  }

  const { error: rpcError } = await userClient.rpc('delete_my_account_data');
  if (rpcError) {
    return jsonResponse({ error: 'Não foi possível apagar os dados da conta.' }, 500);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  // Remove eventuais imagens enviadas pelo usuário no bucket privado antes de remover auth.users
  try {
    const { data: files } = await adminClient.storage
      .from('report-evidence')
      .list(user.id, { limit: 100 });
    if (files && files.length > 0) {
      const paths = files.map((file) => `${user.id}/${file.name}`);
      await adminClient.storage.from('report-evidence').remove(paths);
    }
  } catch {
    // Falha não-bloqueante na limpeza de storage; prioridade é remover credencial auth.users
  }

  const { error: deleteUserError } = await adminClient.auth.admin.deleteUser(user.id);
  if (deleteUserError) {
    return jsonResponse(
      { error: 'Dados apagados, mas falha ao remover conta de autenticação.' },
      500
    );
  }

  return jsonResponse({ success: true }, 200);
});

