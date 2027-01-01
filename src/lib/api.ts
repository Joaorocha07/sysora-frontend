import { demoMode, demoRequest } from './demo';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3333/api';

// ============ Tipos ============
export type Role = 'ADMIN' | 'EMPLOYEE';
export type AppointmentStatus = 'SCHEDULED' | 'CONFIRMED' | 'COMPLETED' | 'CANCELED' | 'NO_SHOW';
export type Source = 'BOT' | 'STAFF';
export type MessageSender = 'CLIENT' | 'BOT' | 'STAFF';

// avatarUrl: foto do Google (nula para quem só entra com e-mail e senha).
export type AuthUser = { id: string; name: string; email: string; isSuperAdmin: boolean; avatarUrl: string | null };
export type AuthCompany = { id: string; name: string; slug: string };
// available = false: funcionário de empresa com o plano vencido (não pode entrar nela).
export type CompanyChoice = AuthCompany & { role: Role; available?: boolean };
export type MembershipStatus = 'ACTIVE' | 'PENDING' | 'REJECTED';
// Equipe do usuário no perfil (pedidos aprovados, pendentes e recusados).
export type MyMembership = {
  membershipId: string; company: { id: string; name: string; active: boolean }; role: Role; status: MembershipStatus;
  active: boolean; planActive: boolean; requestedAt: string; decidedAt: string | null;
};
export type PlanId = 'INICIAL' | 'AVANCADO';
export type SubscriptionStatus = 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'CANCELED';
// Mensal = assinatura no cartão ou Pix de 1 mês; anual = pagamento único de 12 meses com desconto.
export type BillingCycle = 'MONTHLY' | 'YEARLY';
export type Subscription = {
  accountId: string; plan: PlanId; planName: string; priceCents: number; status: SubscriptionStatus;
  billingCycle?: BillingCycle; yearlyPriceCents?: number;
  trialEndsAt: string | null; paidUntil: string | null; active: boolean; maxCompanies: number; maxEmployees: number;
  // IA no atendimento (texto livre e áudio) e descrições com IA: plano Avançado pago.
  ai: boolean;
  // Sora: qualquer plano pago (o teste grátis não tem IA), com limite mensal por plano.
  sora?: boolean; soraBudgetUsd?: number;
  // Cortesia (teste, parceiro): plano liberado sem cobrança, fora da receita do painel master.
  complimentary?: boolean;
};
export type PlanInfo = { id: PlanId; name: string; priceCents: number; yearlyPriceCents: number; maxCompanies: number; maxEmployees: number; ai?: boolean; soraBudgetUsd?: number; features: string[] };
export type Session = {
  accessToken: string; user: AuthUser; company: AuthCompany | null; role: Role | null; subscription: Subscription | null;
  // Aviso do backend (ex.: levado para outra empresa porque o plano da atual venceu).
  notice?: string;
};
export type LoginResponse = Session | { status: 'select-company'; preAuthToken: string; companies: CompanyChoice[] };
// Login com Google de um e-mail sem conta: o token conclui o cadastro sem senha.
export type GoogleLoginResponse = LoginResponse | { status: 'signup-required'; signupToken: string; email: string; name: string; avatarUrl: string | null };

export type Member = {
  membershipId: string; id: string; name: string; email: string; phone: string | null; avatarUrl: string | null; role: Role; active: boolean; createdAt: string;
  // Sócio: administrador com menos poder (data de entrada e % do lucro). owner = admin principal.
  partner?: { since: string; sharePct: number } | null;
  owner?: boolean;
  // Telas liberadas (nulo = todas do perfil). Chaves em lib/screens.ts.
  screens?: string[] | null;
};
// Convite pessoal: perfil já configurado; a pessoa completa o cadastro pelo link.
export type TeamInvite = {
  id: string; code: string; label: string | null; role: Role;
  partner: { since: string; sharePct: number } | null; screens: string[] | null;
  expiresAt: string; createdAt: string;
};
export type TeamInviteInput = { label?: string | null; role: Role; partner?: { since: string; sharePct: number } | null; screens?: string[] | null };
// O que a pessoa logada pode ver.
export type MyAccess = { owner: boolean; partner: boolean; screens: string[] | null };

export type Client = {
  id: string; name: string; phone: string; email: string | null; birthday: string | null; notes: string | null;
  whatsappId: string | null; source: Source; lastMessageAt: string | null; unreadCount: number; createdAt: string;
  // Respondeu "PARAR": não recebe lembretes automáticos pelo WhatsApp.
  whatsappOptOutAt?: string | null;
  _count?: { appointments: number };
  // Etiquetas (lista e ficha) e etapa do funil (nula = primeira etapa).
  tags?: TagRef[];
  stageId?: string | null;
  // Na conversa: ids das etiquetas.
  tagIds?: string[];
  archivedAt?: string | null;
};

// Etiqueta de cliente. color: nome de uma das cores de lib/tags.ts.
export type TagColor = 'graphite' | 'stone' | 'sand' | 'clay' | 'moss' | 'sage' | 'mist' | 'plum';
export type TagRef = { id: string; name: string; color: TagColor };
export type Tag = TagRef & { createdAt: string; _count?: { clients: number } };

// SERVICE: tem duração e ocupa horário. PRODUCT: pronta entrega, sem duração (0).
export type ServiceKind = 'SERVICE' | 'PRODUCT';
export type Service = {
  id: string; kind: ServiceKind; name: string; description: string | null; durationMinutes: number; priceCents: number;
  active: boolean; position: number; _count?: { appointments: number };
  // Produto que é conta de acesso (códigos por e-mail): o bot entrega o código dela.
  accessEmail?: string | null;
  // Custo mensal da conta em centavos (só produto). 0 = sem custo.
  costCents?: number;
  // Grupo do produto (ex.: "ChatGPT"): contas diferentes do mesmo produto
  // contam como a mesma assinatura (trocar de conta = renovação).
  productGroupId?: string | null;
  group?: { id: string; name: string } | null;
  // Vencimento mensal do custo da conta (conta a pagar no Financeiro).
  bill?: { id: string; dueDate: string } | null;
};
// Grupo de produto cadastrado pela empresa (escolhido num select no produto).
export type ProductGroup = { id: string; name: string; _count?: { services: number } };

// Lucro por conta de acesso (produto): pessoas em dia, receita, custo e lucro.
// O custo só é cobrado quando a conta tem ao menos uma pessoa logada.
export type AccountReport = {
  id: string; name: string; accessEmail: string | null; active: boolean;
  priceCents: number; unitCostCents: number;
  activeClients: number; revenueCents: number; costCents: number; profitCents: number;
  // Vencimento do custo no mês atual (dueOn) e o pagamento dele. Nulo: sem vencimento cadastrado.
  bill: { id: string; dueDate: string; month: string; dueOn: string | null; payment: { date: string; amountCents: number } | null } | null;
};
export type AccountsReport = {
  accounts: AccountReport[];
  totals: { accounts: number; activeAccounts: number; activeClients: number; revenueCents: number; costCents: number; profitCents: number };
};

export type AppointmentItem = { id: string; serviceId: string | null; kind: ServiceKind; name: string; durationMinutes: number; priceCents: number };
export type Appointment = {
  id: string; clientId: string; staffId: string | null; date: string; startTime: string; endTime: string;
  status: AppointmentStatus; source: Source; notes: string | null; totalCents: number;
  reminderSentAt: string | null; hourReminderSentAt: string | null; confirmedAt: string | null; createdAt: string;
  items: AppointmentItem[];
  client: { id: string; name: string; phone: string; whatsappId: string | null };
  staff: { id: string; name: string } | null;
};
export type ClientDetail = Client & { appointments: Appointment[] };

export type Message = { id: string; text: string; sender: MessageSender; staffName: string | null; createdAt: string };
export type BotState = { paused: boolean; pausedUntil: string | null; waitingForStaff: boolean };
export type Conversation = {
  id: string; name: string; phone: string; whatsappId: string | null; lastMessageAt: string; unreadCount: number;
  lastMessage: { text: string; sender: MessageSender; createdAt: string } | null; withStaff: boolean;
  tagIds?: string[]; stageId?: string | null; archivedAt?: string | null;
};

export type Settings = {
  openingTime: string; closingTime: string; workDays: number[]; slotMinutes: number; slotCapacity: number;
  lunchEnabled: boolean; lunchStart: string; lunchEnd: string;
  whatsappConnected: boolean; whatsappPhone: string | null;
  // "Receber código" (códigos por e-mail): liberado pelo admin master.
  emailCodesEnabled?: boolean;
  // Assinaturas dos clientes (menu Assinaturas, no lugar da Agenda): liberado pelo admin master.
  clientSubscriptionsEnabled?: boolean;
  // Aviso de assinatura vencida, separado do bot (funciona com ele desligado).
  subscriptionNoticesEnabled?: boolean;
  botEnabled: boolean; autoCreateClient: boolean; askName: boolean; botAiEnabled: boolean; transcribeAudio: boolean;
  greetingMessage: string; handoffMessage: string; confirmationMessage: string;
  reminderEnabled: boolean; reminderTime: string; reminderMessage: string;
  hourReminderEnabled: boolean; hourReminderMinutes: number; hourReminderMessage: string;
  pauseOnStaffReply: boolean; humanTimeoutMinutes: number; humanEndMessage: string;
};
// address: endereço de atendimento (vai na confirmação e no comprovante do agendamento pelo link).
export type CompanyProfile = { id: string; name: string; slug: string; document: string | null; phone: string | null; email: string | null; address?: string | null; inviteCode: string };

// Número conectado pela API oficial do WhatsApp (Cloud API da Meta).
export type WhatsAppTemplateStatus = 'APPROVED' | 'PENDING' | 'REJECTED' | 'PAUSED' | 'DISABLED' | 'MISSING' | string;
export type WhatsAppCloudInfo = {
  phone: string | null; verifiedName: string | null; wabaId: string; phoneNumberId: string; coexistence: boolean;
  // Conexão manual: a empresa usa o próprio app da Meta.
  manual: boolean; appId: string | null; webhook: WhatsAppWebhookSetup | null; lastWebhookAt: string | null;
  // Situação na Meta (nulo = não foi possível consultar).
  health: { paymentConfigured: boolean | null; nameStatus: string | null; qualityRating: string | null; businessVerification: string | null };
  templates: { name: string; label: string; status: WhatsAppTemplateStatus }[];
  lastError: string | null; lastErrorAt: string | null; connectedAt: string; managerUrl: string;
};
export type WhatsAppStatus = {
  status: 'disconnected' | 'connecting' | 'qr' | 'connected'; qr: string | null; phone: string | null; error: string | null;
  // Código de 8 dígitos para conectar pelo número (alternativa ao QR Code).
  pairingCode?: string | null;
  // cloud = API oficial; qr = QR Code (WhatsApp Web); null = nada conectado.
  provider: 'cloud' | 'qr' | null; cloud: WhatsAppCloudInfo | null;
};
export type WhatsAppCloudConfig = { enabled: boolean; appId: string | null; configId: string | null; graphVersion: string };
export type WhatsAppOnboardInput = { code: string; wabaId: string; phoneNumberId: string; businessId?: string | null; coexistence: boolean };
export type WhatsAppWebhookSetup = { url: string; verifyToken: string; fields: string[] };
type UsageCount = { total: number; billable: number };
export type WhatsAppUsage = {
  month: string; freeLimit: number; freeUsed: number;
  service: UsageCount; utility: UsageCount; marketing: UsageCount; authentication: UsageCount;
  estimatedCents: number; prices: Record<'service' | 'utility' | 'marketing' | 'authentication', number>;
};

// Fluxo do chatbot (aba "Fluxo do bot"): árvore de menus a partir das boas-vindas.
// 'link': agenda pela página do link pessoal (/agendar/[token]) em vez da conversa.
export type FlowAction = 'agendar' | 'link' | 'meus' | 'servicos' | 'equipe' | 'codigo' | 'trocar';
export type FlowNodeType = 'menu' | 'message' | 'action' | 'end';
export type FlowNode = {
  id: string; label: string; type: FlowNodeType; messages: string[]; together: boolean;
  prompt?: string; options?: FlowNode[]; action?: FlowAction; next?: 'menu' | 'parent';
};
// A empresa guarda até `max` fluxos; um fica em uso no WhatsApp (active).
export type BotFlowSummary = { id: string; name: string; active: boolean; updatedAt: string };
export type BotFlow = BotFlowSummary & { flow: FlowNode };
export type BotFlowList = { flows: BotFlowSummary[]; max: number };
// Modelos do botão "+": do zero, o padrão ou o de agendamento pelo link.
export type FlowTemplate = 'vazio' | 'padrao' | 'link';
// used/limit: gasto do mês e teto do plano, em milionésimos de dólar (mostrados em %).
export type SoraUsage = { used: number; limit: number; enabled: boolean; allowed: boolean };
// IA do atendimento (entende texto livre e áudios no WhatsApp).
export type BotAiStatus = { used: number; limit: number; available: boolean; transcription: boolean; allowed: boolean };
export type BotAiUnderstood = {
  optionId: string | null; intent: string; answer: string | null;
  services: string[]; date: string | null; time: string | null; usage: BotAiStatus;
};
// Sora com conversas salvas (menu Sora e painel do Fluxo do bot).
export type SoraCatalogChange = {
  op: 'create' | 'update' | 'delete'; id: string | null; kind: ServiceKind; name: string; description: string | null;
  priceCents: number | null; durationMinutes: number | null; active: boolean | null;
};
export type SoraClientChange = {
  op: 'create' | 'update' | 'delete'; id: string | null; name: string; phone: string | null; email: string | null; notes: string | null;
};
export type SoraConversation = { id: string; title: string; source: 'chat' | 'fluxo'; createdAt: string; updatedAt: string; _count?: { messages: number } };
export type SoraStoredMessage = {
  id: string; role: 'user' | 'assistant'; text: string; createdAt: string;
  payload: { flow?: FlowNode | null; catalog?: SoraCatalogChange[] | null; clients?: SoraClientChange[] | null; catalogAppliedAt?: string } | null;
};
export type SoraSendResult = {
  conversation: SoraConversation; messages: SoraStoredMessage[]; flow: FlowNode | null; catalog: SoraCatalogChange[] | null;
  clients?: SoraClientChange[] | null; usage: { used: number; limit: number };
};

export type Dashboard = {
  clients: number; newClientsMonth: number; todayCount: number; monthAppointments: number; monthCompleted: number;
  // monthRevenueCents: serviços + produtos do mês (atendimentos concluídos e assinaturas vendidas); monthSales: nº de vendas.
  monthRevenueCents: number; monthSales?: number; botAppointmentsMonth: number; unreadMessages: number; servicesCount: number; pendingUsers: number; hoursReviewed: boolean;
  whatsapp: { whatsappConnected: boolean; whatsappPhone: string | null; botEnabled: boolean };
  today: Appointment[]; upcoming: Appointment[]; week: { date: string; count: number }[];
};

export type AdminCompany = {
  id: string; name: string; slug: string; document: string | null; phone: string | null; email: string | null;
  subscription: Subscription; active: boolean; selfSignup: boolean; inviteCode: string; createdAt: string; whatsappConnected: boolean; whatsappPhone: string | null;
  emailCodesEnabled?: boolean;
  clientSubscriptionsEnabled?: boolean;
  users: number; admins: { id: string; name: string; email: string; avatarUrl: string | null }[]; clients: number; appointments: number; services: number;
};
// Pessoa cadastrada na Sysora (painel master > Usuários).
export type AdminUser = {
  id: string; name: string; email: string; phone: string | null; avatarUrl: string | null;
  isSuperAdmin: boolean; active: boolean; google: boolean; lastLoginAt: string | null; createdAt: string;
  companies: { id: string; name: string; companyActive: boolean; role: Role; status: 'PENDING' | 'ACTIVE'; active: boolean }[];
};
export type AdminStats = {
  companies: number; accounts: number; payingAccounts: number; trialAccounts: number; mrrCents: number; complimentaryAccounts?: number;
  users: number; clients: number; appointmentsThisMonth: number; whatsappConnected: number;
};
export type AccountOverview = {
  subscription: Subscription; plans: PlanInfo[]; canCreateCompany: boolean;
  companies: { id: string; name: string; active: boolean; users: number; whatsappConnected: boolean; whatsappPhone: string | null }[];
};

// ============ Cliente HTTP ============
export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function errorMessage(err: unknown, fallback = 'Algo deu errado. Tente novamente.') {
  if (!(err instanceof ApiError)) return err instanceof TypeError ? 'Não foi possível conectar ao servidor.' : fallback;
  // Erro de validação: mostra a primeira mensagem de campo, que é mais útil que "Dados inválidos".
  const fields = (err.details as { fieldErrors?: Record<string, string[]> } | undefined)?.fieldErrors;
  const first = fields && Object.values(fields).flat()[0];
  return first || err.message;
}

let accessToken: string | null = null;
export const setAccessToken = (token: string | null) => { accessToken = token; };

async function parseError(res: Response): Promise<ApiError> {
  let body: { error?: { code?: string; message?: string; details?: unknown } } | null = null;
  try { body = await res.json(); } catch { /* corpo vazio */ }
  return new ApiError(res.status, body?.error?.code || 'UNKNOWN', body?.error?.message || 'Ocorreu um erro inesperado. Tente novamente.', body?.error?.details);
}

// Várias requisições com token vencido ao mesmo tempo compartilham um único refresh.
let refreshPromise: Promise<Session> | null = null;
let onSessionChange: ((session: Session | null) => void) | null = null;
// Assinatura vencida (HTTP 402): o app recarrega a sessão para mostrar o aviso.
let onSubscriptionBlocked: (() => void) | null = null;
export const subscribeSubscriptionBlocked = (fn: typeof onSubscriptionBlocked) => { onSubscriptionBlocked = fn; };
export const subscribeSession = (fn: typeof onSessionChange) => { onSessionChange = fn; };

// Aviso para a tela de login quando a sessão é encerrada pelo backend (ex.:
// funcionário de empresa com o plano vencido). Fica no sessionStorage para
// sobreviver ao redirecionamento.
const LOGIN_NOTICE_KEY = 'sysora:login-notice';
export function takeLoginNotice(): string | null {
  try {
    const notice = sessionStorage.getItem(LOGIN_NOTICE_KEY);
    sessionStorage.removeItem(LOGIN_NOTICE_KEY);
    return notice;
  } catch {
    return null;
  }
}
function saveLoginNotice(message: string) {
  try { sessionStorage.setItem(LOGIN_NOTICE_KEY, message); } catch { /* sem storage: só não mostra o aviso */ }
}

// Aviso dentro do app (ex.: levado para outra empresa). Se ninguém estiver
// ouvindo ainda (app carregando), fica guardado até o AppShell assinar.
let onNotice: ((message: string) => void) | null = null;
let pendingNotice: string | null = null;
export const subscribeNotice = (fn: typeof onNotice) => {
  onNotice = fn;
  if (fn && pendingNotice) { fn(pendingNotice); pendingNotice = null; }
};
function emitNotice(message: string) {
  if (onNotice) onNotice(message);
  else pendingNotice = message;
}

// Banco em manutenção (backend responde 503 DATABASE_NOT_READY, ver
// lib/schemaGuard.ts no backend): mostra o aviso (MaintenanceBanner) e não
// derruba a sessão de ninguém. Some sozinho na primeira resposta normal.
const MAINTENANCE_CODE = 'DATABASE_NOT_READY';
let maintenance = false;
const maintenanceListeners = new Set<(on: boolean) => void>();
export const isMaintenance = () => maintenance;
export function subscribeMaintenance(fn: (on: boolean) => void) {
  maintenanceListeners.add(fn);
  return () => { maintenanceListeners.delete(fn); };
}
function setMaintenance(on: boolean) {
  if (maintenance === on) return;
  maintenance = on;
  maintenanceListeners.forEach((fn) => fn(on));
}
const isMaintenanceError = (err: unknown) => err instanceof ApiError && err.code === MAINTENANCE_CODE;

// Toda renovação passa por aqui: o refresh token é trocado a cada uso, então duas
// renovações juntas (voltar para a aba + telas recebendo 401) mandariam o mesmo
// token duas vezes e a segunda derrubaria a sessão.
function sharedRefresh(): Promise<Session> {
  const current = refreshPromise ?? send<Session>('POST', '/auth/refresh').then(keep).finally(() => { refreshPromise = null; });
  refreshPromise = current;
  return current;
}

function silentRefresh(): Promise<Session | null> {
  return sharedRefresh()
    .then((session) => { onSessionChange?.(session); return session; })
    .catch((err) => {
      // Sem conexão ou servidor acordando (Render): mantém a sessão; só sai quando o backend recusa.
      if (!(err instanceof ApiError) || isMaintenanceError(err)) return null;
      setAccessToken(null); onSessionChange?.(null); return null;
    });
}

async function request<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  // Modo demonstração: responde com dados fictícios, sem backend.
  if (demoMode()) {
    try {
      return await demoRequest<T>(path, init);
    } catch (err) {
      const demo = err as { demo?: boolean; status: number; message: string };
      if (demo?.demo) throw new ApiError(demo.status, 'DEMO', demo.message);
      throw err;
    }
  }

  const headers = new Headers(init.headers);
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers, credentials: 'include' });
  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    if (await silentRefresh()) return request<T>(path, init, false);
  }
  if (res.status === 402) onSubscriptionBlocked?.();
  if (!res.ok) {
    const error = await parseError(res);
    if (error.code === MAINTENANCE_CODE) setMaintenance(true);
    // Funcionário de empresa com o plano vencido:
    // - no login e na troca de empresa, o erro só aparece na tela;
    // - no refresh, não há outra empresa disponível: encerra a sessão e leva o aviso para o login;
    // - numa tela qualquer (venceu com o sistema aberto), renova a sessão: o backend
    //   leva para outra empresa com o plano em dia, se houver (ver refreshSession).
    if (error.code === 'COMPANY_SUBSCRIPTION_INACTIVE') {
      if (path === '/auth/refresh') {
        saveLoginNotice(error.message);
        setAccessToken(null);
        onSessionChange?.(null);
      } else if (!path.startsWith('/auth/')) {
        void silentRefresh();
      }
    }
    throw error;
  }
  setMaintenance(false);
  if (res.status === 204) return undefined as T;
  const data = (await res.json()) as T;
  const notice = (data as { notice?: unknown } | null)?.notice;
  if (path === '/auth/refresh' && typeof notice === 'string') emitNotice(notice);
  return data;
}

const get = <T>(path: string) => request<T>(path);
const send = <T>(method: string, path: string, body?: unknown) => request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const qs = (params: Record<string, string | undefined | null>) => {
  const entries = Object.entries(params).filter((e): e is [string, string] => Boolean(e[1]));
  return entries.length ? `?${new URLSearchParams(entries)}` : '';
};

function keep(session: Session): Session {
  setAccessToken(session.accessToken);
  return session;
}

// ============ Endpoints ============
// Cadastro com e-mail e senha, ou com o googleToken do login com Google.
type Credentials = { email: string; password: string } | { googleToken: string };
// acceptTerms: aceite dos Termos de Uso e da Política de Privacidade (LGPD), obrigatório no backend.
export type RegisterCompanyInput = { plan: PlanId; companyName: string; name: string; phone?: string | null; acceptTerms: true } & Credentials;
export type RegisterEmployeeInput = { inviteCode: string; name: string; phone?: string | null; acceptTerms: true } & Credentials;
// personal: código de convite pessoal (entra direto com o perfil, sem aprovação).
export type InviteLookup = { name: string; subscriptionActive: boolean; personal: { profile: string; label: string | null } | null };

export const authApi = {
  signupConfig: () => get<{ companySignup: boolean }>('/auth/signup-config'),
  register: async (input: RegisterCompanyInput) => keep(await send<Session>('POST', '/auth/register', input)),
  registerEmployee: (input: RegisterEmployeeInput) => send<{ message: string; joined?: boolean }>('POST', '/auth/register-employee', input),
  lookupInvite: (code: string) => get<InviteLookup>(`/auth/invite/${encodeURIComponent(code)}`),
  async login(email: string, password: string): Promise<LoginResponse> {
    const result = await send<LoginResponse>('POST', '/auth/login', { email, password });
    return 'accessToken' in result ? keep(result) : result;
  },
  // intent 'join': veio do cadastro de funcionário (convite); conta existente também conclui o pedido.
  async google(accessToken: string, intent?: 'login' | 'join'): Promise<GoogleLoginResponse> {
    const result = await send<GoogleLoginResponse>('POST', '/auth/google', { accessToken, intent });
    return 'accessToken' in result ? keep(result) : result;
  },
  loginCompany: async (preAuthToken: string, companyId: string) => keep(await send<Session>('POST', '/auth/login/company', { preAuthToken, companyId })),
  refresh: () => sharedRefresh(),
  switchCompany: async (companyId: string | null) => keep(await send<Session>('POST', '/auth/switch-company', { companyId })),
  companies: () => get<{ companies: CompanyChoice[] }>('/auth/companies').then((r) => r.companies),
  memberships: () => get<{ memberships: MyMembership[] }>('/auth/memberships').then((r) => r.memberships),
  logout: async () => { try { await send('POST', '/auth/logout'); } finally { setAccessToken(null); } },
  forgotPassword: (email: string) => send<{ message: string }>('POST', '/auth/forgot-password', { email }),
  resetPassword: (token: string, password: string) => send<{ message: string }>('POST', '/auth/reset-password', { token, password }),
  changePassword: (currentPassword: string, newPassword: string) => send<{ message: string }>('POST', '/auth/change-password', { currentPassword, newPassword }),
};

export type CompanyInput = { name: string; document?: string | null; phone?: string | null; email?: string | null };
export type AccountInput = { plan?: PlanId; status?: SubscriptionStatus; trialEndsAt?: string | null; paidUntil?: string | null; complimentary?: boolean };
// Configurações da plataforma, editadas pelo admin master.
// usdBrlRate: cotação do dólar (R$ por US$ 1) para o gasto da IA em reais (página Gastos).
export type PlatformSettings = { publicSignupEnabled: boolean; aiCreditCents: number; usdBrlRate: number };
// Gastos com IA (Sora), estimados pelos tokens de cada chamada.
export type AiUsageSummary = {
  configured: boolean; model: string; soraBudgetUsd: Record<PlanId, number>;
  creditUsd: number; spentUsd: number; remainingUsd: number; calls: number;
  month: { spentUsd: number; calls: number; inputTokens: number; outputTokens: number };
  byCompany: { companyId: string | null; name: string; calls: number; spentUsd: number }[];
  recent: { id: string; company: string; feature: string; model: string; inputTokens: number; outputTokens: number; costUsd: number; createdAt: string }[];
};
// Gastos da Sysora (painel master): cadastrados em reais + IA convertida pela cotação.
export type ExpenseCategory = 'infraestrutura' | 'ferramentas' | 'marketing' | 'impostos' | 'pessoal' | 'outros';
// date: dia do gasto (único) ou início (mensal). endDate: último mês do mensal (nulo = continua).
export type Expense = {
  id: string; description: string; category: ExpenseCategory; amountCents: number;
  date: string; recurring: boolean; endDate: string | null; notes: string | null;
};
export type ExpenseInput = Omit<Expense, 'id'>;
export type ExpensesSummary = {
  month: string; rate: number; revenueCents: number; expenses: Expense[];
  ai: { usd: number; brlCents: number; byFeature: { feature: string; calls: number; usd: number; brlCents: number }[] };
  totals: { manualCents: number; aiCents: number; totalCents: number };
  history: { month: string; manualCents: number; aiCents: number }[];
};
export const adminApi = {
  stats: () => get<AdminStats>('/admin/stats'),
  settings: () => get<{ settings: PlatformSettings }>('/admin/settings').then((r) => r.settings),
  updateSettings: (input: Partial<PlatformSettings>) =>
    send<{ settings: PlatformSettings }>('PATCH', '/admin/settings', input).then((r) => r.settings),
  aiUsage: () => get<AiUsageSummary>('/admin/ai-usage'),
  expenses: (month: string) => get<ExpensesSummary>(`/admin/expenses?month=${month}`),
  createExpense: (input: ExpenseInput) => send<{ expense: Expense }>('POST', '/admin/expenses', input).then((r) => r.expense),
  updateExpense: (id: string, input: Partial<ExpenseInput>) => send<{ expense: Expense }>('PATCH', `/admin/expenses/${id}`, input).then((r) => r.expense),
  deleteExpense: (id: string) => send('DELETE', `/admin/expenses/${id}`),
  users: () => get<{ users: AdminUser[] }>('/admin/users').then((r) => r.users),
  companies: () => get<{ companies: AdminCompany[] }>('/admin/companies').then((r) => r.companies),
  createCompany: (input: CompanyInput & { plan: PlanId; trial: boolean; admin: { name: string; email: string; password: string } }) =>
    send<{ adminAlreadyExisted: boolean }>('POST', '/admin/companies', input),
  updateCompany: (id: string, input: Partial<CompanyInput> & { active?: boolean; emailCodesEnabled?: boolean; clientSubscriptionsEnabled?: boolean }) =>
    send('PATCH', `/admin/companies/${id}`, input),
  // confirmName: nome da empresa digitado (trava do backend contra exclusão por engano).
  deleteCompany: (id: string, confirmName: string) => send('DELETE', `/admin/companies/${id}`, { confirmName }),
  updateAccount: (accountId: string, input: AccountInput) =>
    send<{ subscription: Subscription }>('PATCH', `/admin/accounts/${accountId}`, input).then((r) => r.subscription),
  registerPayment: (accountId: string) =>
    send<{ subscription: Subscription }>('POST', `/admin/accounts/${accountId}/payment`).then((r) => r.subscription),
  surveys: () => get<SurveySummary>('/admin/surveys'),
  privacy: () => get<AdminPrivacy>('/admin/privacy/requests'),
  resolvePrivacy: (id: string, response: string) => send('POST', `/admin/privacy/requests/${id}/resolve`, { response }),
  whatsapp: () => get<WhatsAppPlatformSetup>('/admin/whatsapp'),
  whatsappCheck: () => send<WhatsAppPlatformCheck>('POST', '/admin/whatsapp/check'),
  whatsappWebhook: () => send<WhatsAppPlatformCheck>('POST', '/admin/whatsapp/webhook'),
};

// App da Meta da Sysora (painel master → WhatsApp oficial).
export type WhatsAppPlatformSetup = {
  enabled: boolean;
  config: { appId: string | null; appSecretSet: boolean; configId: string | null; verifyTokenSet: boolean; publicApiUrl: string | null; graphVersion: string };
  webhook: { url: string; verifyToken: string | null; fields: string[] };
  companies: { official: number; qr: number };
};
export type WhatsAppPlatformCheck = {
  app: { ok: boolean; name: string | null; error: string | null };
  webhook: { configured: boolean; callbackUrl: string | null; urlMatches: boolean; missingFields: string[]; error?: string } | null;
};

export const accountApi = {
  get: () => get<AccountOverview>('/account'),
  createCompany: (name: string) => send<{ company: AuthCompany }>('POST', '/account/companies', { name }).then((r) => r.company),
  changePlan: (plan: PlanId) => send<{ subscription: Subscription }>('PATCH', '/account/plan', { plan }).then((r) => r.subscription),
};

export type MpSubscriptionStatus = {
  mpStatus: 'authorized' | 'paused' | 'cancelled' | null;
  nextPaymentDate: string | null;
  lastFourDigits: string | null;
};

export type PixData = {
  paymentId: string;
  qrCode: string;
  qrCodeBase64: string;
};

export const subscriptionsApi = {
  // installments, paymentMethodId e issuerId: só no anual (pagamento único parcelável).
  checkout: (body: { cardTokenId: string; payerEmail: string; plan: PlanId; cycle: BillingCycle; installments?: number; paymentMethodId?: string; issuerId?: string }) =>
    send<{ subscription: Subscription; pending: boolean }>('POST', '/subscriptions/checkout', body),
  cancel: () =>
    send<{ subscription: Subscription }>('POST', '/subscriptions/cancel').then((r) => r.subscription),
  status: () => get<MpSubscriptionStatus>('/subscriptions/status'),
  generatePix: (body: { plan: PlanId; cycle: BillingCycle; payerEmail: string }) =>
    send<PixData>('POST', '/subscriptions/pix', body),
  pixStatus: (paymentId: string) =>
    get<{ paid: boolean }>(`/subscriptions/pix/${paymentId}/status`),
};

export type MemberInput = {
  name: string; email: string; phone?: string | null; password: string; role: Role;
  partner?: { since: string; sharePct: number } | null; screens?: string[] | null;
};
export const usersApi = {
  list: () => get<{ users: Member[] }>('/users').then((r) => r.users),
  create: (input: MemberInput) => send<{ user: Member }>('POST', '/users', input).then((r) => r.user),
  update: (membershipId: string, input: Partial<Omit<MemberInput, 'email'>> & { active?: boolean }) =>
    send<{ user: Member }>('PATCH', `/users/${membershipId}`, input).then((r) => r.user),
  remove: (membershipId: string) => send('DELETE', `/users/${membershipId}`),
  pending: () => get<{ users: Member[] }>('/users/pending').then((r) => r.users),
  approve: (membershipId: string, role: Role, screens?: string[] | null) =>
    send<{ user: Member }>('POST', `/users/${membershipId}/approve`, { role, screens }).then((r) => r.user),
  access: () => get<MyAccess>('/users/me/access'),
  invites: () => get<{ invites: TeamInvite[] }>('/users/invites').then((r) => r.invites),
  createInvite: (input: TeamInviteInput) => send<{ invite: TeamInvite }>('POST', '/users/invites', input).then((r) => r.invite),
  cancelInvite: (id: string) => send('DELETE', `/users/invites/${id}`),
  reject: (membershipId: string) => send('POST', `/users/${membershipId}/reject`),
};

// Caixa de e-mail de onde o bot tira os códigos (aba Códigos por e-mail).
export type EmailInbox = {
  id: string; label: string; email: string; senders: string; active: boolean; lastError: string | null; createdAt: string; clientIds: string[];
};
export type FoundEmailCode = { code: string | null; link: string | null; subject: string; from: string; receivedAt: string };
export type EmailInboxInput = { label: string; email: string; appPassword: string; senders?: string };
export const emailCodesApi = {
  list: () => send<{ inboxes: EmailInbox[]; defaultSenders: string; windowMinutes: number }>('GET', '/email-codes'),
  create: (input: EmailInboxInput) => send<{ inbox: EmailInbox }>('POST', '/email-codes', input).then((r) => r.inbox),
  update: (id: string, input: Partial<Omit<EmailInboxInput, 'email'>> & { active?: boolean }) =>
    send<{ inbox: EmailInbox }>('PATCH', `/email-codes/${id}`, input).then((r) => r.inbox),
  remove: (id: string) => send('DELETE', `/email-codes/${id}`),
  test: (id: string) => send<{ found: FoundEmailCode | null }>('POST', `/email-codes/${id}/test`).then((r) => r.found),
  setInboxClients: (id: string, ids: string[]) => send<{ inbox: EmailInbox }>('PUT', `/email-codes/${id}/clients`, { ids }).then((r) => r.inbox),
  setClientInboxes: (clientId: string, ids: string[]) => send('PUT', `/email-codes/clients/${clientId}`, { ids }),
};

// Assinatura de um cliente (produto vendido por mês). Cada registro é um
// período pago: data da compra e vencimento (AAAA-MM-DD). Na lista, o período
// atual de cada cliente e quantos ele já pagou (periods).
export type ClientSubscription = {
  id: string; clientId: string; serviceId: string | null; name: string; priceCents: number;
  // Conta vendida: a compra e as renovações da mesma conta têm o mesmo lineId
  // (nulo nos registros antigos).
  lineId: string | null;
  startDate: string; dueDate: string; source: Source; notes: string | null; canceledAt: string | null; createdAt: string;
  client: { id: string; name: string; phone: string };
  service: { id: string; name: string; accessEmail: string | null; productGroupId?: string | null; group?: { id: string; name: string } | null } | null;
  periods?: number;
};
export type ClientSubscriptionInput = {
  clientId: string; serviceId?: string | null; name?: string; priceCents?: number; startDate: string; dueDate?: string; months?: number; notes?: string | null;
  // Venda de várias contas de uma vez (mesmas datas), cada uma com seu valor.
  items?: { serviceId?: string | null; name?: string; priceCents?: number }[];
};
export const clientSubscriptionsApi = {
  list: () => get<{ subscriptions: ClientSubscription[] }>('/client-subscriptions').then((r) => r.subscriptions),
  ofClient: (clientId: string) => get<{ subscriptions: ClientSubscription[] }>(`/client-subscriptions/client/${clientId}`).then((r) => r.subscriptions),
  // Pagamentos (compras e renovações) com data da compra a partir de `from` (painel).
  periodsSince: (from: string) => get<{ subscriptions: ClientSubscription[] }>(`/client-subscriptions/periods?from=${from}`).then((r) => r.subscriptions),
  create: (input: ClientSubscriptionInput) => send<{ subscriptions: ClientSubscription[] }>('POST', '/client-subscriptions', input).then((r) => r.subscriptions),
  // Renova a venda inteira (várias contas) de uma vez; serviceId troca a conta.
  renewBatch: (input: { items: { id: string; serviceId?: string; priceCents?: number }[]; months?: number; notes?: string | null }) =>
    send<{ subscriptions: ClientSubscription[] }>('POST', '/client-subscriptions/renew-batch', input).then((r) => r.subscriptions),
  renew: (id: string, input: { startDate?: string; months?: number; priceCents?: number; notes?: string | null }) =>
    send<{ subscription: ClientSubscription }>('POST', `/client-subscriptions/${id}/renew`, input).then((r) => r.subscription),
  update: (id: string, input: Partial<Pick<ClientSubscriptionInput, 'serviceId' | 'name' | 'priceCents' | 'startDate' | 'dueDate' | 'notes'>>) =>
    send<{ subscription: ClientSubscription }>('PATCH', `/client-subscriptions/${id}`, input).then((r) => r.subscription),
  cancel: (id: string) => send<{ subscription: ClientSubscription }>('POST', `/client-subscriptions/${id}/cancel`).then((r) => r.subscription),
  remove: (id: string) => send('DELETE', `/client-subscriptions/${id}`),
};

// Financeiro (empresas com assinaturas liberadas, ex.: Hype; só admin).
export type FinanceIncome = {
  id: string; kind: 'subscription' | 'appointment'; date: string; description: string;
  client: { id: string; name: string } | null; cents: number; source: Source | null;
};
export type CompanyExpense = {
  id: string; description: string; amountCents: number; date: string; category: string | null; notes: string | null;
  // Gasto criado ao marcar uma conta como paga.
  billId: string | null; billMonth: string | null;
};
export type FinanceSummary = {
  from: string; to: string;
  totals: { revenueCents: number; expensesCents: number; profitCents: number; sales: number; expenses: number };
  income: FinanceIncome[];
  expenses: CompanyExpense[];
  categories: { name: string; cents: number }[];
  // Divisão com os sócios (cada um conta a partir da data de entrada).
  partners: PartnerSplit[];
  // Preenchido quando quem vê é o sócio (visão a partir da entrada, só leitura).
  viewer: FinancePartner | null;
};
export type FinancePartner = { membershipId: string; userId: string; name: string; email: string; role: Role; since: string; sharePct: number };
export type PartnerSplit = {
  membershipId: string; name: string; since: string; sharePct: number;
  revenueCents: number; expensesCents: number; profitCents: number;
  shareProfitCents: number; shareExpensesCents: number; restProfitCents: number; restExpensesCents: number;
};
// Conta a pagar. recurring: vence todo mês no dia de dueDate (a partir do mês dele).
export type Bill = {
  id: string; name: string; amountCents: number; dueDate: string; recurring: boolean; category: string | null; notes: string | null;
  // Conta de acesso do catálogo (custo e vencimento editados no produto).
  serviceId?: string | null;
};
export type BillInput = Omit<Bill, 'id' | 'serviceId'>;
export type BillOfMonth = Bill & { month: string; dueOn: string; payment: { id: string; date: string; amountCents: number } | null };
export type BillsOfMonth = { month: string; bills: BillOfMonth[]; totals: { totalCents: number; paidCents: number; openCents: number; overdue: number } };
// Caixa: o que cada um tem a receber do lucro (acumula entre os meses, menos os
// repasses). membershipId nulo = o dono. O sócio logado recebe só o dele.
export type CashAccount = { membershipId: string | null; name: string; sharePct: number; earnedCents: number; paidCents: number; balanceCents: number };
export type Payout = { id: string; membershipId: string | null; name: string; amountCents: number; date: string; notes: string | null };
export type FinanceCash = { since: string; balanceCents: number; accounts: CashAccount[]; payouts: Payout[] };
export type PayoutInput = { date?: string; notes?: string | null; items: { membershipId: string | null; amountCents: number }[] };
export type CompanyExpenseInput = { description: string; amountCents: number; date: string; category?: string | null; notes?: string | null };

export const financeApi = {
  summary: (from: string, to: string) => get<FinanceSummary>(`/finance/summary?from=${from}&to=${to}`),
  bills: (month: string) => get<BillsOfMonth>(`/finance/bills?month=${month}`),
  createBill: (input: BillInput) => send<{ bill: Bill }>('POST', '/finance/bills', input).then((r) => r.bill),
  updateBill: (id: string, input: Partial<BillInput>) => send<{ bill: Bill }>('PATCH', `/finance/bills/${id}`, input).then((r) => r.bill),
  removeBill: (id: string) => send('DELETE', `/finance/bills/${id}`),
  // Marca como paga no mês: já registra o gasto.
  payBill: (id: string, input: { month: string; date?: string; amountCents?: number }) =>
    send<{ expense: CompanyExpense }>('POST', `/finance/bills/${id}/pay`, input).then((r) => r.expense),
  unpayBill: (id: string, month: string) => send('DELETE', `/finance/bills/${id}/pay?month=${month}`),
  createExpense: (input: CompanyExpenseInput) => send<{ expense: CompanyExpense }>('POST', '/finance/expenses', input).then((r) => r.expense),
  updateExpense: (id: string, input: Partial<CompanyExpenseInput>) => send<{ expense: CompanyExpense }>('PATCH', `/finance/expenses/${id}`, input).then((r) => r.expense),
  removeExpense: (id: string) => send('DELETE', `/finance/expenses/${id}`),
  cash: () => get<FinanceCash>('/finance/cash'),
  createPayout: (input: PayoutInput) => send<FinanceCash>('POST', '/finance/payouts', input),
  removePayout: (id: string) => send('DELETE', `/finance/payouts/${id}`),
  // Sócio logado (nulo = dono/admin com a visão completa).
  me: () => get<{ partner: FinancePartner | null }>('/finance/me').then((r) => r.partner),
  partners: () => get<{ partners: FinancePartner[] }>('/finance/partners').then((r) => r.partners),
  setPartner: (membershipId: string, input: { since: string; sharePct: number }) =>
    send<{ partner: FinancePartner }>('PUT', `/finance/partners/${membershipId}`, input).then((r) => r.partner),
  removePartner: (membershipId: string) => send('DELETE', `/finance/partners/${membershipId}`),
};

// Página pública do link de agendamento mandado pelo bot (sem login).
export type PublicBooking = {
  company: { name: string; phone: string | null; address: string | null };
  // name nulo: o cliente ainda não informou o nome (a página pergunta).
  client: { name: string | null; phone: string };
  services: { id: string; name: string; description: string | null; durationMinutes: number; priceCents: number }[];
  hours: { openingTime: string; closingTime: string; workDays: number[] };
  expiresAt: string;
  booked: null;
};
export type PublicBookingResult = { date: string; startTime: string; endTime: string; totalCents: number; services: string[] };
// Link já usado (é de uso único): o agendamento que saiu dele. appointment nulo = foi excluído.
export type BookedFromLink = {
  company: { name: string; address: string | null } | null;
  appointment: (PublicBookingResult & { status: AppointmentStatus; receiptUrl: string | null }) | null;
};
// notified: a confirmação foi para o WhatsApp do cliente (empresa conectada).
// Comprovante do agendamento pelo link (página /comprovante/[token]).
export type BookingReceipt = {
  code: string; status: AppointmentStatus; date: string; startTime: string; endTime: string; totalCents: number;
  items: { name: string; durationMinutes: number; priceCents: number }[];
  client: { name: string | null; phone: string };
  company: { name: string; phone: string | null; address: string | null };
  createdAt: string;
};
export const bookingApi = {
  get: (token: string) => get<PublicBooking | { booked: BookedFromLink }>(`/booking/${encodeURIComponent(token)}`),
  days: (token: string, serviceIds: string[]) =>
    get<{ days: string[] }>(`/booking/${encodeURIComponent(token)}/days${qs({ services: serviceIds.join(',') })}`).then((r) => r.days),
  times: (token: string, serviceIds: string[], date: string) =>
    get<{ times: string[] }>(`/booking/${encodeURIComponent(token)}/times${qs({ services: serviceIds.join(','), date })}`).then((r) => r.times),
  book: (token: string, input: { serviceIds: string[]; date: string; time: string; name?: string }) =>
    send<{ appointment: PublicBookingResult; notified: boolean; receiptUrl: string; address: string | null }>('POST', `/booking/${encodeURIComponent(token)}`, input),
  receipt: (token: string) => get<BookingReceipt>(`/booking/receipt/${encodeURIComponent(token)}`),
};

// Link aberto da empresa (/reservar/[token]): a pessoa informa nome e WhatsApp.
export type OpenBooking = Omit<PublicBooking, 'client' | 'expiresAt'> & { client: null };
export type BookingDone = { appointment: PublicBookingResult; notified: boolean; receiptUrl: string; address: string | null };
export const openBookingApi = {
  get: (token: string) => get<OpenBooking>(`/booking/open/${encodeURIComponent(token)}`),
  days: (token: string, serviceIds: string[]) =>
    get<{ days: string[] }>(`/booking/open/${encodeURIComponent(token)}/days${qs({ services: serviceIds.join(',') })}`).then((r) => r.days),
  times: (token: string, serviceIds: string[], date: string) =>
    get<{ times: string[] }>(`/booking/open/${encodeURIComponent(token)}/times${qs({ services: serviceIds.join(','), date })}`).then((r) => r.times),
  book: (token: string, input: { serviceIds: string[]; date: string; time: string; name: string; phone: string }) =>
    send<BookingDone>('POST', `/booking/open/${encodeURIComponent(token)}`, input),
};

// Links que o dono gera para mandar ao cliente.
export const bookingLinksApi = {
  forClient: (clientId: string) =>
    send<{ url: string; expiresAt: string; client: { id: string; name: string; phone: string; whatsappId: string | null } }>('POST', '/booking-links/client', { clientId }),
  open: () => get<{ enabled: boolean; url: string | null }>('/booking-links/open'),
  setOpen: (enabled: boolean) => send<{ enabled: boolean; url: string | null }>('PUT', '/booking-links/open', { enabled }),
  regenerateOpen: () => send<{ enabled: boolean; url: string | null }>('POST', '/booking-links/open/regenerate'),
};

export type ClientInput = { name: string; phone: string; email?: string | null; birthday?: string | null; notes?: string | null; reminders?: boolean };
export const clientsApi = {
  list: (search?: string, filters: { tagId?: string; stageId?: string } = {}) =>
    get<{ clients: Client[]; total?: number }>(`/clients${qs({ search, ...filters })}`).then((r) => r.clients),
  listWithTotal: (search?: string, filters: { tagId?: string; stageId?: string } = {}) =>
    get<{ clients: Client[]; total?: number }>(`/clients${qs({ search, ...filters })}`),
  get: (id: string) => get<{ client: ClientDetail }>(`/clients/${id}`).then((r) => r.client),
  setTags: (id: string, tagIds: string[]) => send<{ tags: TagRef[] }>('PUT', `/clients/${id}/tags`, { tagIds }).then((r) => r.tags),
  notes: (id: string) => get<{ notes: ClientNote[] }>(`/clients/${id}/notes`).then((r) => r.notes),
  addNote: (id: string, text: string) => send<{ note: ClientNote }>('POST', `/clients/${id}/notes`, { text }).then((r) => r.note),
  removeNote: (id: string, noteId: string) => send('DELETE', `/clients/${id}/notes/${noteId}`),
  exportAll: () => get<{ clients: ClientExportRow[] }>('/clients/export').then((r) => r.clients),
  importMany: (clients: ClientImportRow[], tagId?: string | null) => send<ClientImportResult>('POST', '/clients/import', { clients, tagId }),
  create: (input: ClientInput) => send<{ client: Client }>('POST', '/clients', input).then((r) => r.client),
  update: (id: string, input: Partial<ClientInput>) => send<{ client: Client }>('PATCH', `/clients/${id}`, input).then((r) => r.client),
  remove: (id: string) => send('DELETE', `/clients/${id}`),
};

export type ServiceInput = { kind?: ServiceKind; name: string; description?: string | null; durationMinutes: number; priceCents: number; costCents?: number; active?: boolean; position?: number; accessEmail?: string | null; productGroupId?: string | null; billDueDate?: string | null };
export const servicesApi = {
  list: () => get<{ services: Service[] }>('/services').then((r) => r.services),
  accountsReport: () => get<AccountsReport>('/services/accounts-report'),
  // "Pago" do custo da conta no mês atual: já registra o gasto no Financeiro.
  payBill: (id: string) => send('POST', `/services/${id}/pay`, {}),
  // Renovar a conta: paga o mês (gasto de hoje). Sem vencimento, hoje vira o dia de vencimento.
  renewBill: (id: string) => send<{ month: string }>('POST', `/services/${id}/renew`, {}),
  unpayBill: (id: string) => send('DELETE', `/services/${id}/pay`),
  create: (input: ServiceInput) => send<{ service: Service }>('POST', '/services', input).then((r) => r.service),
  update: (id: string, input: Partial<ServiceInput>) => send<{ service: Service }>('PATCH', `/services/${id}`, input).then((r) => r.service),
  remove: (id: string) => send('DELETE', `/services/${id}`),
  // Grupos de produto (ex.: "ChatGPT"): juntam contas do mesmo produto nas assinaturas.
  groups: () => get<{ groups: ProductGroup[] }>('/services/groups').then((r) => r.groups),
  createGroup: (name: string) => send<{ group: ProductGroup }>('POST', '/services/groups', { name }).then((r) => r.group),
  renameGroup: (id: string, name: string) => send<{ group: ProductGroup }>('PATCH', `/services/groups/${id}`, { name }).then((r) => r.group),
  removeGroup: (id: string) => send('DELETE', `/services/groups/${id}`),
  // Texto sugerido pela IA para a descrição (não salva nada).
  improveDescription: (input: { kind?: ServiceKind; name: string; description?: string | null; priceCents?: number; durationMinutes?: number }) =>
    send<{ description: string }>('POST', '/services/improve-description', input).then((r) => r.description),
};

export type AppointmentInput = {
  clientId: string; serviceIds: string[]; date: string; startTime: string;
  staffId?: string | null; notes?: string | null; ignoreConflicts?: boolean;
};
export const appointmentsApi = {
  list: (params: { from?: string; to?: string; status?: AppointmentStatus; clientId?: string }) =>
    get<{ appointments: Appointment[] }>(`/appointments${qs(params)}`).then((r) => r.appointments),
  availability: (date: string, serviceIds: string[], excludeId?: string) =>
    get<{ times: string[]; duration: number }>(`/appointments/availability${qs({ date, serviceIds: serviceIds.join(','), excludeId })}`),
  create: (input: AppointmentInput) => send<{ appointment: Appointment }>('POST', '/appointments', input).then((r) => r.appointment),
  update: (id: string, input: Partial<Omit<AppointmentInput, 'clientId'>>) =>
    send<{ appointment: Appointment }>('PATCH', `/appointments/${id}`, input).then((r) => r.appointment),
  setStatus: (id: string, status: AppointmentStatus) =>
    send<{ appointment: Appointment }>('POST', `/appointments/${id}/status`, { status }).then((r) => r.appointment),
  remove: (id: string) => send('DELETE', `/appointments/${id}`),
};

// Pelo WhatsApp oficial a equipe só escreve até 24 h depois da última mensagem do cliente.
export type ConversationChannel = { official: boolean; windowEndsAt: string | null; canReply: boolean; hiddenNumber: boolean };

export const conversationsApi = {
  list: () => get<{ conversations: Conversation[] }>('/conversations').then((r) => r.conversations),
  get: (clientId: string) => get<{ client: Client; messages: Message[]; bot: BotState; channel: ConversationChannel }>(`/conversations/${clientId}`),
  reply: (clientId: string, text: string) => send<{ bot: BotState }>('POST', `/conversations/${clientId}/reply`, { text }),
  resumeBot: (clientId: string) => send<{ bot: BotState }>('POST', `/conversations/${clientId}/resume-bot`),
  archive: (clientId: string, archived: boolean) => send<{ archivedAt: string | null }>('POST', `/conversations/${clientId}/archive`, { archived }),
  // Zera as não lidas de todas as conversas.
  readAll: () => send<{ count: number }>('POST', '/conversations/read-all').then((r) => r.count),
};

// Insights do atendimento (aba Atendimento do painel). heat[diaDaSemana][hora] = mensagens recebidas.
export type InsightContact = { id: string; name: string; phone: string; firstAt: string };
export type ResponseTime = { median: number; avg: number; count: number } | null;
export type Insights = {
  days: number;
  totals: { inbound: number; bot: number; staff: number; leads: number; newLeads: number };
  daily: { date: string; inbound: number; outbound: number }[];
  heat: number[][];
  hours: { openingTime: string; closingTime: string; workDays: number[] };
  response: { bot: ResponseTime; staff: ResponseTime };
  engagement: { bucket: string; count: number }[];
  todayLeads: InsightContact[]; todayCount: number;
  ghosts: InsightContact[]; ghostCount: number;
  retention: { active: number; cold: number; inactive: number; lost: number };
  funnel: { id: string; name: string; won: boolean; count: number }[];
};

export const dashboardApi = {
  get: () => get<Dashboard>('/dashboard'),
  insights: (days: number) => get<Insights>(`/dashboard/insights${qs({ days: String(days) })}`),
};

export const tagsApi = {
  list: () => get<{ tags: Tag[] }>('/tags').then((r) => r.tags),
  create: (input: { name: string; color: TagColor }) => send<{ tag: Tag }>('POST', '/tags', input).then((r) => r.tag),
  update: (id: string, input: Partial<{ name: string; color: TagColor }>) => send<{ tag: Tag }>('PATCH', `/tags/${id}`, input).then((r) => r.tag),
  remove: (id: string) => send('DELETE', `/tags/${id}`),
};

// Resposta rápida: "/atalho" no chat. {nome} vira o primeiro nome do cliente.
export type QuickReply = { id: string; title: string; shortcut: string | null; text: string; createdAt: string; updatedAt: string };
export type QuickReplyInput = { title: string; shortcut?: string | null; text: string };
export const quickRepliesApi = {
  list: () => get<{ replies: QuickReply[] }>('/quick-replies').then((r) => r.replies),
  create: (input: QuickReplyInput) => send<{ reply: QuickReply }>('POST', '/quick-replies', input).then((r) => r.reply),
  update: (id: string, input: Partial<QuickReplyInput>) => send<{ reply: QuickReply }>('PATCH', `/quick-replies/${id}`, input).then((r) => r.reply),
  remove: (id: string) => send('DELETE', `/quick-replies/${id}`),
  // Texto sugerido pela IA (plano Avançado; não salva nada).
  write: (input: { request: string; draft?: string | null }) => send<{ title: string; text: string }>('POST', '/quick-replies/ai', input),
};

// Funil de vendas. won = etapa de venda fechada.
export type PipelineStage = { id: string; name: string; position: number; won: boolean };
export type PipelineCard = {
  id: string; name: string; phone: string; stageId: string; lastMessageAt: string | null; unreadCount: number; createdAt: string; tagIds: string[];
};
export const pipelineApi = {
  get: () => get<{ stages: PipelineStage[]; clients: PipelineCard[]; total: number; limit: number }>('/pipeline'),
  stages: () => get<{ stages: PipelineStage[] }>('/pipeline/stages').then((r) => r.stages),
  saveStages: (stages: { id?: string; name: string; won: boolean }[]) =>
    send<{ stages: PipelineStage[] }>('PUT', '/pipeline/stages', { stages }).then((r) => r.stages),
  move: (clientId: string, stageId: string) => send('POST', '/pipeline/move', { clientId, stageId }),
};

export type ClientNote = { id: string; clientId: string; authorId: string | null; authorName: string; text: string; createdAt: string };

export type ScheduledStatus = 'PENDING' | 'SENT' | 'FAILED' | 'CANCELED';
export type ScheduledMessage = {
  id: string; clientId: string; text: string; sendAt: string; status: ScheduledStatus; sentAt: string | null; error: string | null;
  createdByName: string; createdAt: string;
  client: { id: string; name: string; phone: string; whatsappId: string | null };
};
export const scheduledMessagesApi = {
  list: (params: { from?: string; to?: string; clientId?: string; status?: ScheduledStatus } = {}) =>
    get<{ messages: ScheduledMessage[] }>(`/scheduled-messages${qs(params)}`).then((r) => r.messages),
  create: (input: { clientId: string; text: string; sendAt: string }) =>
    send<{ message: ScheduledMessage }>('POST', '/scheduled-messages', input).then((r) => r.message),
  update: (id: string, input: { text?: string; sendAt?: string }) =>
    send<{ message: ScheduledMessage }>('PATCH', `/scheduled-messages/${id}`, input).then((r) => r.message),
  cancel: (id: string) => send<{ message: ScheduledMessage }>('POST', `/scheduled-messages/${id}/cancel`).then((r) => r.message),
  // Texto sugerido pela IA (plano Avançado; não salva nada).
  write: (input: { clientId: string; request: string; draft?: string | null; sendAt?: string | null }) =>
    send<{ text: string }>('POST', '/scheduled-messages/ai', input).then((r) => r.text),
  remove: (id: string) => send('DELETE', `/scheduled-messages/${id}`),
};

export type FollowUpStep = { delayMinutes: number; text: string };
export type FollowUpConfig = { enabled: boolean; steps: (FollowUpStep & { id?: string })[]; maxSteps: number };
export const followUpApi = {
  get: () => get<FollowUpConfig>('/follow-up'),
  save: (input: { enabled: boolean; steps: FollowUpStep[] }) => send<FollowUpConfig>('PUT', '/follow-up', input),
  // Textos sugeridos pela IA, um por etapa (plano Avançado; não salva nada).
  write: (input: { request?: string | null; steps: { delayMinutes: number; text?: string | null }[] }) =>
    send<{ messages: string[] }>('POST', '/follow-up/ai', input).then((r) => r.messages),
};

// Reativação: o bot convida para agendar quem não manda mensagem há `days` dias.
export type Reactivation = {
  enabled: boolean; days: number; message: string; dailyLimit: number; official: boolean;
  candidates: number; preview: { id: string; name: string; phone: string; lastInboundAt: string }[];
  sentToday: number; sent30: number;
};
export const reactivationApi = {
  get: () => get<Reactivation>('/reactivation'),
  save: (input: { enabled: boolean; days: number; message: string }) => send<Reactivation>('PUT', '/reactivation', input),
  write: (input: { request?: string | null; draft?: string | null; days: number }) =>
    send<{ text: string }>('POST', '/reactivation/ai', input).then((r) => r.text),
};

export type PushScope = 'all' | 'handoff';
export const pushApi = {
  config: () => get<{ enabled: boolean; publicKey: string | null }>('/push/config'),
  status: (endpoint: string) => send<{ subscribed: boolean; scope: PushScope | null }>('POST', '/push/status', { endpoint }),
  subscribe: (subscription: PushSubscriptionJSON, scope: PushScope, test = false) =>
    send<{ subscribed: boolean; scope: PushScope }>('POST', '/push/subscribe', { endpoint: subscription.endpoint, keys: subscription.keys, scope, test }),
  unsubscribe: (endpoint: string) => send('POST', '/push/unsubscribe', { endpoint }),
};

// Linha da planilha de clientes (exportar e importar).
export type ClientExportRow = {
  name: string; phone: string; email: string | null; birthday: string | null; notes: string | null; source: Source;
  createdAt: string; lastMessageAt: string | null; stage: string | null; tags: string[]; appointments: number;
};
export type ClientImportRow = { name: string; phone: string; email?: string; birthday?: string; notes?: string; tags?: string[] };
export type ClientImportResult = { created: number; skipped: { line: number; name: string; reason: string }[]; skippedCount: number };

// Pesquisa inicial (todo usuário de empresa). status: done = respondeu;
// dismissed = escolheu responder depois; pending = ainda não viu o convite.
export type SurveyStatus = { eligible: boolean; status: 'done' | 'dismissed' | 'pending' };
export type SurveyAnswers = {
  sources: string[]; sourceOther?: string | null; business: string; businessOther?: string | null;
  teamSize: string; features: string[]; featuresOther?: string | null; comment?: string | null;
};
// LGPD: consentimento de cookies e direitos do titular (Minha conta → Privacidade).
export type PrivacyRequest = {
  id: string; type: string; message: string | null; status: 'OPEN' | 'DONE'; response: string | null; createdAt: string; resolvedAt: string | null;
};
export const privacyApi = {
  consent: (input: { consentId: string; analytics: boolean; marketing: boolean; policyVersion: string }) => send<void>('POST', '/privacy/consent', input),
  exportMyData: () => get<Record<string, unknown>>('/privacy/me/export'),
  requests: () => get<{ requests: PrivacyRequest[] }>('/privacy/requests').then((r) => r.requests),
  createRequest: (type: string, message: string | null) => send<{ request: PrivacyRequest; alreadyOpen?: boolean }>('POST', '/privacy/requests', { type, message }),
};
export type AdminPrivacyRequest = PrivacyRequest & { dueAt: string; user: { name: string; email: string; companies: string[] } };
export type AdminPrivacy = { requests: AdminPrivacyRequest[]; consents: { total: number; analytics: number; marketing: number } };

export const surveyApi = {
  status: () => get<SurveyStatus>('/survey'),
  submit: (answers: SurveyAnswers) => send<{ status: 'done' }>('POST', '/survey', answers),
  dismiss: () => send<{ status: 'dismissed' }>('POST', '/survey/dismiss'),
};

type Tally = { id: string; count: number }[];
export type SurveySummary = {
  total: number; users: number; dismissed: number;
  sources: Tally; business: Tally; teamSize: Tally; features: Tally;
  responses: (SurveyAnswers & { id: string; createdAt: string; user: { name: string; email: string }; company: string | null })[];
};

export const settingsApi = {
  get: () => get<{ settings: Settings; company: CompanyProfile }>('/settings'),
  update: (input: Partial<Settings>) => send<{ settings: Settings }>('PUT', '/settings', input).then((r) => r.settings),
  updateCompany: (input: Partial<Pick<CompanyProfile, 'name' | 'document' | 'phone' | 'email' | 'address'>>) =>
    send<{ company: CompanyProfile }>('PATCH', '/settings/company', input).then((r) => r.company),
  regenerateInviteCode: () => send<{ inviteCode: string }>('POST', '/settings/invite-code').then((r) => r.inviteCode),
};

export const whatsappApi = {
  status: () => get<WhatsAppStatus>('/whatsapp/status'),
  connect: () => send<WhatsAppStatus>('POST', '/whatsapp/connect'),
  connectWithCode: (phone: string) => send<WhatsAppStatus>('POST', '/whatsapp/connect-code', { phone }),
  disconnect: () => send<WhatsAppStatus>('POST', '/whatsapp/disconnect'),
  test: (to: string) => send<{ message: string }>('POST', '/whatsapp/test', { to }),
  cloudConfig: () => get<WhatsAppCloudConfig>('/whatsapp/cloud/config'),
  cloudOnboard: (input: WhatsAppOnboardInput) => send<WhatsAppStatus>('POST', '/whatsapp/cloud/onboard', input),
  cloudUsage: () => get<WhatsAppUsage>('/whatsapp/cloud/usage'),
  cloudTemplates: () => send<WhatsAppStatus>('POST', '/whatsapp/cloud/templates'),
  // Fluxo em uso (o que o WhatsApp está usando).
  flow: () => get<BotFlow>('/whatsapp/flow'),
  flows: () => get<BotFlowList>('/whatsapp/flows'),
  getFlow: (id: string) => get<BotFlow>(`/whatsapp/flows/${id}`),
  createFlow: (template: FlowTemplate, name?: string) => send<BotFlow>('POST', '/whatsapp/flows', { template, name }),
  saveFlow: (id: string, input: { flow?: FlowNode; name?: string }) => send<BotFlow>('PUT', `/whatsapp/flows/${id}`, input),
  activateFlow: (id: string) => send<BotFlowList>('POST', `/whatsapp/flows/${id}/activate`),
  deleteFlow: (id: string) => send<BotFlowList>('DELETE', `/whatsapp/flows/${id}`),
  // IA do atendimento: status/uso e o que ela entenderia de uma mensagem (simulador).
  ai: () => get<BotAiStatus>('/whatsapp/ai'),
  understand: (flow: FlowNode, text: string, nodeId?: string) => send<BotAiUnderstood>('POST', '/whatsapp/flow/understand', { flow, text, nodeId }),
  // Conversa com o bot de verdade, sem gravar nem enviar nada (ver whatsapp.simulator.ts).
  // Sem flow, o backend usa o fluxo salvo (o mesmo do WhatsApp).
  simulate: (input: { simId: string | null; text: string; flow?: FlowNode; profileName?: string }) =>
    send<{ simId: string; replies: string[]; step: string | null; inactive: boolean }>('POST', '/whatsapp/simulate', input),
};

// Sora: conversas salvas, catálogo e fluxo. O fluxo que ela devolve é
// rascunho (quem salva é whatsappApi.saveFlow); o catálogo só entra com applyCatalog.
// Fluxo proposto no menu Sora, levado para o editor (sessionStorage) como rascunho.
export const SORA_FLOW_DRAFT_KEY = 'sysora:sora-flow-draft';

export const soraApi = {
  usage: () => get<SoraUsage>('/sora/usage'),
  conversations: () => get<{ conversations: SoraConversation[] }>('/sora/conversations').then((r) => r.conversations),
  conversation: (id: string) => get<{ conversation: SoraConversation; messages: SoraStoredMessage[] }>(`/sora/conversations/${id}`),
  remove: (id: string) => send('DELETE', `/sora/conversations/${id}`),
  send: (input: { conversationId: string | null; text: string; mode: 'chat' | 'fluxo'; flow?: FlowNode }) => send<SoraSendResult>('POST', '/sora/messages', input),
  // Aplica as mudanças no catálogo e nos clientes de uma resposta (o dono confirmou).
  applyCatalog: (messageId: string) => send<{ created: string[]; updated: string[]; deleted?: string[]; skipped?: string[] }>('POST', `/sora/messages/${messageId}/apply-catalog`),
};
