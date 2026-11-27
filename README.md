<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="src/assets/ufsc-logo-white.webp" />
    <source media="(prefers-color-scheme: light)" srcset="src/assets/ufsc-logo.webp" />
    <img src="src/assets/ufsc-logo-white.webp" alt="Universidade Federal de Santa Catarina (UFSC)" width="88" />
  </picture>
  <h1>Ilumina UFSC — Campus Trindade</h1>
  <p>
    <strong>Conectando pessoas para trajetos mais seguros no Campus Trindade — UFSC.</strong><br />
    Navegação noturna inteligente por corredores iluminados, monitoramento comunitário de postes via QR Code e grupos de caminhada verificados.
  </p>
  <p>
    <a href="https://ilumina-ufsc.vercel.app"><strong>Acessar aplicação em produção →</strong></a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/React-19-2563EB?style=flat-square&logo=react&logoColor=white" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.7" />
    <img src="https://img.shields.io/badge/Vite-6.2-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 6.2" />
    <img src="https://img.shields.io/badge/TailwindCSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/Supabase-Auth%20%26%20RLS-3ECF8E?style=flat-square&logo=supabase&logoColor=white" alt="Supabase" />
    <img src="https://img.shields.io/badge/Vercel-Production-000000?style=flat-square&logo=vercel&logoColor=white" alt="Vercel" />
    <img src="https://img.shields.io/badge/PWA-iOS%20%26%20Android-10B981?style=flat-square" alt="PWA Ready" />
  </p>
</div>

---

## Índice Rápido

- [Visão Geral](#visão-geral)
- [Funcionalidades Principais](#funcionalidades-principais)
- [Fluxo do Usuário](#fluxo-do-usuário)
- [Arquitetura & Stack Técnica](#arquitetura--stack-técnica)
- [Estrutura de Pastas](#estrutura-de-pastas)
- [Segurança, Privacidade & LGPD](#segurança-privacidade--lgpd)
- [Como Rodar Localmente](#como-rodar-localmente)
- [Deploy em Produção (Vercel + Supabase)](#deploy-em-produção-vercel--supabase)
- [Instalar como PWA no Celular](#instalar-como-pwa-no-celular)
- [Aviso de Emergência & Uso Acadêmico](#aviso-de-emergência--uso-acadêmico)

---

## Visão Geral

Estudantes, docentes e técnicos da **UFSC — Campus Trindade (Florianópolis)** enfrentam trechos com iluminação irregular, postes depredados após eventos e sensação de isolamento nos deslocamentos noturnos entre centros de ensino, **Biblioteca Universitária (BU)**, **Restaurante Universitário (RU)**, **Centro de Cultura e Eventos** e **Centro de Desportos (CDS)**.

O **Ilumina UFSC** reúne em um **PWA mobile-first** (iOS e Android):

1. **Roteamento iluminado em grafo real** pelos passeios do campus, evitando automaticamente setores escuros ou com ocorrências ativas.
2. **Monitoramento colaborativo de postes via QR Code**, com atualização otimista e recálculo instantâneo de rotas.
3. **Grupos de caminhada verificados** exclusivos para contas **`@ufsc.br`**, incluindo **Espaço Mulheres** protegido no cliente e no servidor.
4. **Canal de denúncias com sanitização de evidências** e acionamento direto da **Segurança UFSC** e da **Polícia Militar**.

---

## Funcionalidades Principais

| Módulo | O que entrega em produção |
| --- | --- |
| **Roteamento Multi-Fator** | Algoritmo Dijkstra (`src/engine/routing.ts`) sobre **19 pontos** e **12 postes monitorados** da Trindade (`src/data/ufscTrindade.ts`). Pondera distância real em metros (waypoints OSM), postes `queimado` (+100) ou `oscilando` (+25), denúncias ativas (+35) e avaliações comunitárias (1–5 estrelas), comparando **Mais Iluminada** vs **Mais Rápida**. |
| **Mapa, GPS & Tiles Resilientes** | Mapa Leaflet 1.9 com OpenStreetMap, Esri World Imagery (satélite) e provedor customizável opcional (`VITE_MAP_TILE_URL` em `src/utils/mapTiles.ts`) com fallback automático. O modo noturno aplica filtro CSS apenas no `.leaflet-tile-pane` (sem chaves pagas nem marcas d'água), preserva fallback vetorial SVG offline e usa geolocalização opt-in (`useCampusGeolocation.ts`) via Haversine para detectar o prédio mais próximo. |
| **Scanner QR & Postes** | Leitura de QR Code pela câmera (`jsqr` em `QrCameraScanner`) ou seleção/digitação manual validada com Zod (`POSTE-BU-01`, `POSTE-EQA-01`, etc.) para reportar status **Aceso**, **Oscilando**, **Queimado** ou **Depredado pós-festa**, recalculando os desvios na hora. |
| **Grupos de Caminhada & Espaço Mulheres** | Criação e entrada em grupos por trajeto e horário de saída, compartilhamento no WhatsApp, check-in **"Cheguei bem ✓"**, chat em tempo real (Supabase Realtime / `BroadcastChannel`), moderação/bloqueio e **Grupo Feminino** restrito a contas verificadas. |
| **Denúncias & Emergência Real (`tel:`)** | Diálogo explícito de confirmação com links reais `tel:+554837219555` (Segurança UFSC) e `tel:190` (Polícia Militar), compartilhamento de localização no Google Maps, upload de foto até 5 MB com remoção de EXIF e feed filtrável. |
| **PWA Nativo iOS & Android** | Portão e guia interativo de instalação (`PwaInstallGateScreen` e `PwaInstallGuideSheet`), manifesto com ícones PNG (`192`, `512`, `maskable` e `apple-touch-icon-180.png`), Service Worker same-origin (`public/sw.js`) e notificações Web Push opt-in via VAPID. |

---

## Fluxo do Usuário

```mermaid
flowchart LR
  A["1. Intro Focus Flight"] --> B["2. Prédios, Horário e Tema"]
  B --> C["3. Prévia da Rota"]
  C --> D["4. E-mail @ufsc.br + LGPD + OTP 6 dígitos (sem CPF)"]
  D --> E["5. Boas-vindas por Horário"]
  E --> F["6. App Principal (PWA)"]
```

1. **Intro Focus Flight (`FocusFlightIntro.tsx`):** narrativa progressiva em 5 beats apresentando a proposta do app, com atalho direto **"Já tenho conta UFSC"** para quem já possui cadastro.
2. **Prédios, Horário e Tema (`OnboardingFlow.tsx`):** seleção dos centros frequentados na Trindade (BU, RU, CTC/EPS, CCE, CSE, CCJ, CFH, CFM, Túnel EQA, CDS, DCE, Elase, etc.), faixa horária de retorno (`17h–19h`, `19h–21h`, `21h–23h`) e alternância imediata entre **Modo Claro** e **Modo Escuro**.
3. **Prévia da Rota (`OnboardingStepPreview.tsx`):** *Aha! Preview* antes do login mostrando o corredor calculado, porcentagem de iluminação animada, tempo/extensão da caminhada e estudantes verificados no mesmo horário.
4. **E-mail `@ufsc.br` + LGPD + OTP 6 dígitos (`InteractiveCrewSignUp.tsx` & `VerificationCodeOtp.tsx`):** formulário institucional sem coleta de CPF, aceite explícito e versionado dos Termos de Uso e Política de Privacidade (LGPD) e validação por código **OTP de 6 dígitos** enviado ao e-mail `@ufsc.br`.
5. **Boas-vindas por Horário (`WelcomeBackOverlay.tsx`):** tela contextual de boas-vindas adaptada ao período do dia (**Bom dia** / **Boa tarde** / **Boa noite**) e ao tema escolhido.
6. **App Principal (`App.tsx`):** navegação fluida em 4 abas (**Explorar**, **Mapa**, **Postes**, **Denúncias**) e folha de **Perfil** (`ProfileSheet.tsx`) com preferências, Círculo de Confiança, exclusão de conta LGPD e guia PWA.

---

## Arquitetura & Stack Técnica

| Camada | Tecnologia / Padrão | Papel na arquitetura |
| --- | --- | --- |
| **Frontend Core** | **React 19 + TypeScript 5.7 + Vite 6.2** | Tipagem estrita (`strict`, `noUnusedLocals`), code splitting com `React.lazy` por aba/modal e pré-compressão automática `.gz` e `.br` no build (`vite.config.ts`). |
| **UI, Design System & Motion** | **Tailwind CSS v4 + Motion (`motion/react`) + CSS Modules** | Superfícies claro (`#EAEFF6`) e escuro Opal Slate (`#0A0A0A`), gestos táteis, transições com `layoutId` e respeito integral a `prefers-reduced-motion`. |
| **Backend & Tempo Real** | **Supabase (Auth, Postgres RLS, Realtime, Storage, Edge Functions)** | Verificação `@ufsc.br` via OTP de 6 dígitos, persistência sincronizada com estado local reativo, moderação/RPCs transacionais e exclusão de conta LGPD. |
| **Mapas & Sensores** | **Leaflet 1.9 + `jsqr` + Geolocation API** | Tiles OSM/Esri com fallback vetorial offline, leitura de QR Code via câmera e localização opt-in somente após ação do usuário. |
| **Validação & Qualidade** | **Zod + Vitest + Testing Library** | Schemas fail-fast de entrada/persistência (`src/security/schemas.ts`) e suíte automatizada em `src/__tests__/`. |
| **Hospedagem & Borda** | **Vercel + PWA (`public/sw.js` + `manifest.webmanifest`)** | Cabeçalhos de segurança e cache imutável em `vercel.json` e `public/_headers`, além de Service Worker com detecção de atualização. |

---

## Estrutura de Pastas

```text
├── index.html                                         # CSP, metadados iOS/PWA e entrada Vite
├── vercel.json                                        # Headers de segurança (CSP, HSTS, COOP) e cache Vercel
├── public/
│   ├── _headers                                       # Espelho de headers de segurança e cache para CDN
│   ├── manifest.webmanifest                           # Manifesto instalável do PWA (standalone)
│   ├── sw.js                                          # Service Worker same-origin (app shell + Web Push)
│   └── icons/                                         # Ícones PNG (192, 512, maskable, apple-touch-icon-180) e SVG
├── supabase/
│   ├── functions/
│   │   └── delete-account/index.ts                    # Edge Function para exclusão definitiva LGPD (auth.users + storage)
│   └── migrations/
│       ├── 20261126000001_ilumina_ufsc_production.sql # Schema completo, RLS estrito, RPCs e triggers de segurança
│       └── 20261126000002_phase3_push_and_departures.sql # Tabelas push_subscriptions, scheduled_departures e delete_my_account_data()
└── src/
    ├── App.tsx                                        # Shell principal, gates PWA/Onboarding, abas e atualização SW
    ├── data/ufscTrindade.ts                           # Grafo do Campus Trindade (19 pontos, 12 postes, walkways OSM)
    ├── engine/routing.ts                              # Motor Dijkstra iluminado multi-fator
    ├── hooks/
    │   ├── useCampusStore.ts                          # Store reativa do campus, grupos, postes e Realtime
    │   ├── campusStore/campusSync.ts                  # Helpers puros de sync, chat e atualização imutável
    │   └── ...                                        # useCampusGeolocation, useHaptics, usePwaStandalone, useDebounce
    ├── security/
    │   ├── schemas.ts                                 # Validação Zod (@ufsc.br allowlist, XSS, grupos, denúncias, QR)
    │   ├── genderGuard.ts                             # Classificação estrita por e-mail + status servidor para Espaço Mulheres
    │   ├── fileValidation.ts                          # Verificação por Magic Bytes (JPEG/PNG/WebP) + stripping de EXIF
    │   └── storage.ts                                 # Persistência local protegida contra prototype pollution
    ├── services/
    │   ├── supabaseClient.ts                          # Singleton Supabase com validação HTTPS estrita
    │   ├── ufscOtpAuth.ts                             # Envio/verificação OTP 6 dígitos (Supabase Auth + sandbox dev/test)
    │   ├── campusBackend.ts                           # Sincronização de perfil, postes, grupos, chat, vouch e LGPD
    │   └── pushNotifications.ts                       # Gerenciamento opt-in de Web Push (VAPID)
    ├── utils/
    │   ├── externalMaps.ts                            # Links seguros Google Maps, Apple Maps e convites WhatsApp
    │   ├── nativePwaGestures.ts                       # Bloqueio de zoom fora do mapa e callout iOS PWA
    │   ├── mapTiles.ts / network.ts                   # Tiles configuráveis + allowlist SSRF Zero-Trust
    │   └── errorMonitor.ts / perfMonitor.ts / envFlags.ts
    ├── components/
    │   ├── onboarding/
    │   │   ├── OnboardingFlow.tsx                     # Orquestrador e máquina de estados das 5 etapas do wizard
    │   │   ├── onboardingConstants.ts                 # Constantes UFSC, StepSlide, useCountUp e status do Espaço Mulheres
    │   │   ├── OnboardingStepPreview.tsx              # Passo 3 (Aha! Preview: corredor, iluminação animada e pares)
    │   │   ├── FocusFlightIntro.tsx                   # Introdução narrativa em 5 beats
    │   │   ├── crew/InteractiveCrewSignUp.tsx         # Cadastro @ufsc.br + webmail.ufsc.br + LGPD (sem CPF)
    │   │   ├── VerificationCodeOtp.tsx                # Tela animada de código OTP de 6 dígitos
    │   │   ├── WelcomeBackOverlay.tsx                 # Boas-vindas adaptada ao período do dia e tema
    │   │   ├── PwaInstallGateScreen.tsx               # Portão de instalação standalone PWA
    │   │   └── PwaInstallGuideSheet.tsx               # Passo a passo interativo iOS / Android / Desktop
    │   ├── explore/                                   # Aba Explorar, rotas seguras próximas e horários do campus
    │   ├── map/
    │   │   ├── MapTab.tsx / RouteControlsOverlay.tsx  # Aba Mapa + barra flutuante de origem/destino e filtros
    │   │   ├── CampusMap.tsx                          # Ciclo de vida Leaflet, tiles/fallback e overlays
    │   │   ├── campusMapProjection.ts                 # Projeção SVG/GeoJSON, metadados visuais e estilos do grafo
    │   │   ├── CampusMapMarkers.tsx                   # Marcadores do mapa e camada vetorial fallback SVG
    │   │   ├── RouteSheet.tsx                         # Comparação de rotas e painel inferior do mapa
    │   │   ├── CreateWalkingGroupForm.tsx             # Formulário isolado de criação de grupo de caminhada
    │   │   └── CompanionChatView.tsx                  # Chat em grupo e moderação dentro do painel
    │   ├── lights/                                    # Aba Postes, scanner QR via câmera (jsqr) e reporte rápido
    │   ├── reports/                                   # Aba Denúncias, upload sanitizado e modal de emergência tel:
    │   ├── profile/                                   # Folha de Perfil, preferências, Círculo de Confiança e exclusão LGPD
    │   └── ui/                                        # Primitivos Apple HIG (BottomSheet, ArcBottomSheet, FloatingTabBar, ErrorBoundary, Skeleton)
    └── __tests__/                                     # Suíte Vitest + Testing Library (rotas, onboarding, fluxos, segurança)
```

---

## Segurança, Privacidade & LGPD

- **Minimização de dados (sem CPF) & OTP 6 dígitos:** nenhum CPF é solicitado ou armazenado. O acesso exige nome, vínculo e e-mail institucional validado contra uma *allowlist* estrita de domínios **`@ufsc.br`** (`src/security/schemas.ts`), aceite versionado dos termos LGPD (`lgpdAcceptedAt` / `lgpdTermsVersion`) e verificação por código **OTP de 6 dígitos** (`src/services/ufscOtpAuth.ts`).
- **Supabase RLS estrito e regras no servidor:** todas as tabelas públicas possuem **Row-Level Security (RLS)** habilitado por `auth.uid()`, triggers que impedem auto-escalação de privilégios (`prevent_women_status_self_escalation`, `prevent_incident_report_tampering`), *rate limiting* para denúncias e RPCs `SECURITY DEFINER` para operações críticas de grupos, moderação e postes.
- **Espaço Mulheres & Círculo de Confiança (`src/security/genderGuard.ts`):**
  - A elegibilidade inicial prioriza a autoridade do servidor (`women_space_status`) e, quando analisada pelo cliente/banco, utiliza listas curadas apenas sobre o primeiro nome extraído do e-mail `@ufsc.br` — **rejeitando iniciais (`p.silva@`), matrículas numéricas (`21104523@`), sobrenomes comuns no início (`silva.joao@`), nomes masculinos e heurísticas frágeis por terminação `-a`**.
  - Contas com classificação `pending` podem ser validadas comunitariamente pelo **Círculo de Confiança** no Perfil, onde contas já verificadas confirmam colegas via RPC `vouch_for_woman_account` (`public.women_vouches`).
- **Exclusão LGPD completa (`supabase/functions/delete-account/index.ts`):** ao solicitar exclusão da conta no Perfil, o cliente autenticado aciona a Edge Function `delete-account`, que executa `delete_my_account_data()` no Postgres, remove eventuais evidências no bucket privado `report-evidence` e apaga o usuário definitivamente em `auth.users` com `service_role`.
- **Telemetria Zero-PII (`src/utils/errorMonitor.ts`):** erros globais (`window.error` e `unhandledrejection`) passam por `sanitizeErrorText`, removendo e-mails, CPFs, tokens Bearer/JWT e query strings antes de armazenar no buffer em memória ou enviar ao endpoint opcional `VITE_ERROR_REPORTING_ENDPOINT`.
- **Hardening de cliente, mídia e rede:**
  - **Zod fail-fast** contra XSS e payloads malformados em todos os formulários e no parse do `localStorage`.
  - **Storage seguro (`src/security/storage.ts`):** sanitização contra *prototype pollution* (`__proto__`, `constructor`, `prototype`).
  - **Validação de imagens (`src/security/fileValidation.ts`):** inspeção de **Magic Bytes** (JPEG, PNG, WebP até 5 MB) e re-encodificação em canvas para remoção de metadados **EXIF/GPS**.
  - **Rede & Borda:** allowlist SSRF em `src/utils/network.ts` + cabeçalhos `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin` e `Permissions-Policy` em `vercel.json` e `public/_headers`.

---

## Como Rodar Localmente

### Pré-requisitos

- **Node.js 20+** (recomendado 22+) e `npm`

### Passos

```bash
# 1. Instalar dependências
npm install

# 2. (Opcional) Copiar variáveis de ambiente de exemplo
cp .env.example .env.local

# 3. Iniciar servidor de desenvolvimento (http://localhost:5173)
npm run dev
```

### Verificação, Testes e Build

```bash
# Checagem estrita de tipos TypeScript
npx tsc --noEmit

# Executar suíte de testes unitários e de integração (Vitest + Testing Library)
npm test

# Gerar build de produção em dist/ (com arquivos .gz e .br)
npm run build

# Pré-visualizar o build de produção localmente (inclui Service Worker PWA)
npm run preview
```

### Modo Offline / Sandbox (`.env.example`)

Por padrão, o arquivo `.env.example` traz as variáveis do Supabase vazias e `VITE_ENABLE_DEMO_MODE=false`. Sem `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` configuradas:

- Em ambiente de **desenvolvimento (`npm run dev`) ou testes (`npm test`)** — controlados por `src/utils/envFlags.ts` — o app opera em **modo sandbox local**, permitindo usar o botão **"Preencher demo UFSC"** (`mariana.silva@grad.ufsc.br`) com código OTP local de 6 dígitos **`573914`**.
- Em **builds de produção (`npm run build`)**, o modo demo/sandbox é automaticamente bloqueado (`IS_DEMO_ALLOWED === false`, salvo se `VITE_ENABLE_DEMO_MODE=true` for definido explicitamente), exigindo backend Supabase válido em HTTPS.

---

## Deploy em Produção (Vercel + Supabase)

1. **Aplicar as migrations no Supabase** (em ordem):
   - `supabase/migrations/20261126000001_ilumina_ufsc_production.sql`
   - `supabase/migrations/20261126000002_phase3_push_and_departures.sql`
2. **Configurar SMTP, tamanho e template OTP de 6 dígitos no Supabase Auth:**
   - Configure um provedor SMTP confiável (ex.: Brevo ou Resend) em *Project Settings → Authentication → SMTP* para evitar limites do mailer padrão.
   - Em *Authentication → Sign In / Providers → Email*, ajuste **Email OTP Length** para **`6`**.
   - Em *Authentication → Emails*, edite os templates **Confirm sign up** e **Magic link or OTP** (aba *Source*) para exibir `{{ .Token }}` em destaque no corpo do e-mail.
   - Em *Authentication → URL Configuration*, defina **Site URL** com a URL de produção (`https://ilumina-ufsc.vercel.app`).
3. **Publicar a Edge Function LGPD (`delete-account`):**
   - Faça o deploy de `supabase/functions/delete-account/index.ts` (`supabase functions deploy delete-account`), garantindo que `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` estejam configuradas no ambiente da função.
4. **Configurar as variáveis de ambiente na Vercel:**
   - **Obrigatórias:**
     - `VITE_SUPABASE_URL` — URL HTTPS pública do projeto Supabase
     - `VITE_SUPABASE_ANON_KEY` — chave `anon` pública do Supabase
     - `VITE_ENABLE_DEMO_MODE=false` — mantém botões e OTP sandbox desativados em produção
   - **Opcionais (sem nunca expor segredos em `VITE_*`):**
     - `VITE_APP_NAME` (`"Ilumina UFSC"`), `VITE_CAMPUS` (`"UFSC Trindade"`)
     - `VITE_MAP_TILE_PROVIDER` / `VITE_MAP_TILE_URL` — tile server HTTPS dedicado com `{z}/{x}/{y}` (caso use MapTiler ou similar)
     - `VITE_VAPID_PUBLIC_KEY` — chave pública VAPID para assinaturas Web Push
     - `VITE_ERROR_REPORTING_ENDPOINT` — endpoint HTTPS para envio do beacon zero-PII de erros
5. **Deploy:** conecte o repositório na Vercel (`Framework Preset: Vite`, build `npm run build`, saída `dist`). Os cabeçalhos de segurança (CSP, HSTS, `Permissions-Policy`, `Cache-Control` para `/sw.js` e `/assets/*`) são aplicados automaticamente via `vercel.json` e `public/_headers`.

---

## Instalar como PWA no Celular

O aplicativo detecta automaticamente quando está rodando no navegador comum e exibe o guia visual de instalação (`PwaInstallGateScreen` / `PwaInstallGuideSheet`), também acessível dentro do app em **Perfil → Instalar app no celular (PWA)**:

- **iPhone / iPad (Safari):** toque em **Compartilhar** (`↗`) na barra do Safari → **Adicionar à Tela de Início** → **Adicionar** e abra o aplicativo pelo ícone criado na tela inicial.
- **Android (Chrome):** toque em **Instalar agora com 1 toque** (quando exibido) ou no menu **`⋮` → Instalar aplicativo**.

---

## Aviso de Emergência & Uso Acadêmico

Projeto acadêmico voltado à segurança e mobilidade noturna na **UFSC — Campus Trindade**. Os dados de rotas e reportes comunitários auxiliam no planejamento de trajetos, mas não substituem a atenção situacional nem os canais oficiais de atendimento.

> **Em situações reais de emergência no campus:** acione imediatamente a **Segurança Institucional UFSC `(48) 3721-9555`** ou a **Polícia Militar `190`**.
