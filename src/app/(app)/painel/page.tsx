'use client';

/* eslint-disable @next/next/no-img-element */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowRight, Bot, CalendarCheck, CalendarClock, Check, CalendarDays, CheckCircle2, ClipboardList, MessageCircle, Plus, QrCode, Repeat, TrendingUp, Users,
} from 'lucide-react';
import AppointmentDetails from '@/components/AppointmentDetails';
import AppointmentModal from '@/components/AppointmentModal';
import {
  BADGE, HistoryModal, NewSubscriptionModal, RenewModal, SOON_DAYS, accountsLabel, currentLines, saleName, toSales, useSubscriptionsMode, type Sale,
} from '@/components/ClientSubscriptions';
import Insights from '@/components/Insights';
import { Empty, Loading, useToast } from '@/components/ui';
import {
  clientSubscriptionsApi, clientsApi, dashboardApi, errorMessage, servicesApi, surveyApi,
  type Appointment, type Client, type ClientSubscription, type Dashboard, type Service,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { STATUS, WEEKDAYS, addDays, brDate, firstName, longDate, money, shortDate, startOfMonth, today, weekday } from '@/lib/format';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

type Metric = { label: string; value: ReactNode; hint: string; icon: typeof Users };

// ---------- Partes comuns aos dois painéis ----------
function Welcome({ text, action }: { text: string; action: ReactNode }) {
  const { user, company } = useAuth();
  return (
    <section className="welcome">
      <img src="/brand/sysora-icon-white.png" alt="" aria-hidden className="welcome-art logo-on-light" />
      <img src="/brand/sysora-icon-black.png" alt="" aria-hidden className="welcome-art logo-on-dark" />
      <div style={{ position: 'relative' }}>
        <div className="eyebrow">{company?.name}</div>
        <h1>{greeting()}, {firstName(user?.name ?? '')}.</h1>
        <p>{text}</p>
        <div className="row-wrap">{action}</div>
      </div>
    </section>
  );
}

function ConnectWhatsappButton({ data }: { data: Dashboard }) {
  const { isAdmin } = useAuth();
  if (data.whatsapp.whatsappConnected || !isAdmin) return null;
  return <Link href="/whatsapp" className="btn" style={{ background: 'transparent', color: 'inherit', border: '1px solid currentColor' }}><QrCode size={16} />Conectar WhatsApp</Link>;
}

function SurveyInvite() {
  // Pesquisa inicial ainda não respondida: o aviso fica até a pessoa responder.
  const [pending, setPending] = useState(false);
  useEffect(() => {
    surveyApi.status().then((r) => setPending(r.eligible && r.status !== 'done')).catch(() => {});
  }, []);
  if (!pending) return null;
  return (
    <div className="card survey-invite">
      <span className="metric-icon"><ClipboardList size={18} /></span>
      <div>
        <strong style={{ display: 'block' }}>Falta pouco para conhecermos o seu negócio</strong>
        <small className="muted">Você ainda não respondeu a pesquisa rápida: são 4 perguntas de marcar, menos de 3 minutos, e ajudam a melhorar a Sysora para você.</small>
      </div>
      <Link href="/pesquisa" className="btn btn-primary btn-sm">Responder agora <ArrowRight size={15} /></Link>
    </div>
  );
}

function Metrics({ items }: { items: Metric[] }) {
  return (
    <div className="metrics">
      {items.map(({ label, value, hint, icon: Icon }) => (
        <div key={label} className="card metric">
          <div className="metric-top">{label}<span className="metric-icon"><Icon size={17} /></span></div>
          <strong>{value}</strong>
          <small>{hint}</small>
        </div>
      ))}
    </div>
  );
}

// withHours: empresa com agenda confere os horários de atendimento; quem só
// vende assinaturas não usa horários.
function FirstSteps({ data, withHours }: { data: Dashboard; withHours: boolean }) {
  const { isAdmin } = useAuth();
  const steps = [
    {
      done: data.servicesCount > 0, href: '/servicos', title: 'Monte seu catálogo',
      text: withHours ? 'Serviços com duração e preço (e produtos, se vender). O bot usa essa lista no WhatsApp.' : 'Cadastre os produtos e contas que você vende. O bot usa essa lista no WhatsApp.',
    },
    ...(withHours ? [{ done: data.hoursReviewed, href: '/configuracoes?aba=horarios', title: 'Confira os horários de atendimento', text: 'Dias, abertura, fechamento e intervalo de almoço.' }] : []),
    { done: data.whatsapp.whatsappConnected, href: '/whatsapp', title: 'Conecte o WhatsApp', text: 'Conecte o número da empresa pelo WhatsApp oficial, em poucos cliques.' },
    ...(data.pendingUsers > 0 ? [{ done: false, href: '/equipe', title: `Aprove ${data.pendingUsers} ${data.pendingUsers === 1 ? 'pedido' : 'pedidos'} de acesso`, text: 'Pessoas da equipe pediram para entrar com o código da empresa.' }] : []),
  ];
  if (!isAdmin || steps.every((s) => s.done)) return null;
  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div className="card-head" style={{ paddingBottom: 14 }}><div><h2>Primeiros passos</h2><p>Deixe o bot pronto para atender seus clientes</p></div></div>
      <div className="onboarding">
        {steps.map((step) => (
          <Link key={step.href} href={step.href}>
            <span className={`check${step.done ? ' done' : ''}`}>{step.done && <Check size={14} />}</span>
            <span style={{ flex: 1 }}><strong style={{ display: 'block', textDecoration: step.done ? 'line-through' : 'none' }}>{step.title}</strong><small>{step.text}</small></span>
            <ArrowRight size={16} className="muted" />
          </Link>
        ))}
      </div>
    </div>
  );
}

function WhatsappCard({ data }: { data: Dashboard }) {
  const { isAdmin } = useAuth();
  return (
    <div className="card card-pad row" style={{ gap: 14 }}>
      <span className="metric-icon"><MessageCircle size={17} /></span>
      <div style={{ flex: 1 }}>
        <strong style={{ display: 'block' }}>WhatsApp {data.whatsapp.whatsappConnected ? 'conectado' : 'desconectado'}</strong>
        <small>{data.whatsapp.whatsappConnected ? `${data.whatsapp.whatsappPhone ?? ''} · bot ${data.whatsapp.botEnabled ? 'ligado' : 'desligado'}` : 'O bot só atende com o número conectado.'}</small>
      </div>
      <Link href={isAdmin ? '/whatsapp' : '/conversas'} className="icon-btn bordered"><ArrowRight size={16} /></Link>
    </div>
  );
}

function Tabs({ view, onChange }: { view: 'geral' | 'atendimento'; onChange: (v: 'geral' | 'atendimento') => void }) {
  return (
    <div className="tabs">
      <button type="button" className={view === 'geral' ? 'on' : ''} onClick={() => onChange('geral')}>Visão geral</button>
      <button type="button" className={view === 'atendimento' ? 'on' : ''} onClick={() => onChange('atendimento')}>Atendimento</button>
    </div>
  );
}

// Barras dos últimos 7 dias (agendamentos ou vendas por dia).
function WeekBars({ title, subtitle, days }: { title: string; subtitle: string; days: { date: string; count: number }[] }) {
  const max = Math.max(1, ...days.map((d) => d.count));
  return (
    <div className="card">
      <div className="card-head"><div><h2>{title}</h2><p>{subtitle}</p></div></div>
      <div className="card-body">
        <div className="bars">
          {days.map((d) => (
            <div key={d.date} className={`bar${d.date === today() ? ' today' : ''}`} title={`${shortDate(d.date)}: ${d.count}`}>
              <b>{d.count}</b>
              <div style={{ height: `${(d.count / max) * 120}px` }} />
              <span>{WEEKDAYS[weekday(d.date)]}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------- Painel de quem vende assinaturas (sem agenda) ----------
function SubscriptionsPainel({ data }: { data: Dashboard }) {
  const toast = useToast();
  const { isAdmin } = useAuth();
  const [view, setView] = useState<'geral' | 'atendimento'>('geral');
  const [current, setCurrent] = useState<ClientSubscription[] | null>(null);
  const [recent, setRecent] = useState<ClientSubscription[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Service[]>([]);
  const [creating, setCreating] = useState(false);
  const [renewing, setRenewing] = useState<Sale | null>(null);
  const [viewing, setViewing] = useState<ClientSubscription | null>(null);

  const day = today();
  const monthStart = startOfMonth(day);
  const weekStart = addDays(day, -6);
  const from = monthStart < weekStart ? monthStart : weekStart;

  const load = useCallback(() => {
    clientSubscriptionsApi.list().then(setCurrent).catch((err) => { toast(errorMessage(err), true); setCurrent([]); });
    clientSubscriptionsApi.periodsSince(from).then(setRecent).catch(() => setRecent([]));
  }, [from, toast]);
  useEffect(load, [load]);
  useEffect(() => {
    clientsApi.list().then((list) => setClients([...list].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')))).catch(() => {});
    servicesApi.list().then((list) => setProducts(list.filter((s) => s.kind === 'PRODUCT' && s.active))).catch(() => {});
  }, []);

  const sales = useMemo(() => toSales(currentLines(current ?? [])), [current]);
  // Vencidas e vencendo (até SOON_DAYS dias), as mais urgentes primeiro.
  const attention = useMemo(() => sales.filter((s) => s.status === 'expired' || s.status === 'soon').sort((a, b) => a.dueDate.localeCompare(b.dueDate)), [sales]);
  const activeLines = (current ?? []).filter((l) => !l.canceledAt && l.dueDate >= day);
  const dueToday = sales.filter((s) => s.status !== 'canceled' && s.dueDate === day).length;
  const expired = sales.filter((s) => s.status === 'expired').length;

  // Vendas do mês: compras e renovações com data da compra no mês (canceladas não contam).
  const paid = recent.filter((p) => !p.canceledAt);
  const month = paid.filter((p) => p.startDate >= monthStart);
  const monthCents = month.reduce((sum, p) => sum + p.priceCents, 0);
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    return { date, count: paid.filter((p) => p.startDate === date).length };
  });

  const metrics: Metric[] = [
    { label: 'Assinaturas em dia', value: current === null ? '…' : activeLines.length, hint: `${new Set(activeLines.map((l) => l.clientId)).size} clientes ativos`, icon: CheckCircle2 },
    { label: 'Vencendo', value: current === null ? '…' : sales.filter((s) => s.status === 'soon').length, hint: `nos próximos ${SOON_DAYS} dias${expired ? ` · ${expired} ${expired === 1 ? 'vencida' : 'vencidas'}` : ''}`, icon: CalendarClock },
    { label: 'Vendas no mês', value: month.length, hint: `${month.filter((p) => p.source === 'BOT').length} feitas pelo bot`, icon: Repeat },
    { label: 'Faturado no mês', value: money(monthCents), hint: 'compras e renovações', icon: TrendingUp },
  ];

  const text = current === null
    ? 'Carregando suas assinaturas…'
    : `${dueToday ? `${dueToday} ${dueToday === 1 ? 'assinatura vence' : 'assinaturas vencem'} hoje.` : 'Nenhuma assinatura vence hoje.'}${expired ? ` ${expired} ${expired === 1 ? 'vencida precisa' : 'vencidas precisam'} renovar.` : ''} ${data.unreadMessages ? `${data.unreadMessages} mensagens aguardando leitura.` : 'Nenhuma mensagem pendente.'}`;

  return (
    <>
      <Welcome text={text} action={<>
        <button type="button" className="btn" onClick={() => setCreating(true)}><Plus size={16} />Nova assinatura</button>
        <ConnectWhatsappButton data={data} />
      </>} />
      <Tabs view={view} onChange={setView} />

      {view === 'atendimento' ? <Insights /> : <>
        <SurveyInvite />
        <Metrics items={metrics} />
        <FirstSteps data={data} withHours={false} />

        <div className="dash-grid">
          <div className="card">
            <div className="card-head">
              <div><h2>Precisam de atenção</h2><p>Vencidas e vencendo nos próximos {SOON_DAYS} dias</p></div>
              <Link href="/assinantes" className="btn btn-sm btn-outline">Abrir assinaturas <ArrowRight size={14} /></Link>
            </div>
            <div style={{ paddingTop: 12 }}>
              {current === null ? (
                <div className="loading-screen" style={{ minHeight: 160 }}><span className="spinner" /></div>
              ) : attention.length ? (
                <div className="timeline">
                  {attention.slice(0, 8).map((s) => (
                    <div key={s.key} className="timeline-item clickable" style={{ borderTop: '1px solid var(--line)', cursor: 'pointer' }} onClick={() => setViewing(s.lines[0])}>
                      <span className="timeline-time">{shortDate(s.dueDate)}<small className="muted">vencimento</small></span>
                      <span className="person">
                        <span className="avatar sm">{s.client.name.slice(0, 1).toUpperCase()}</span>
                        <span style={{ minWidth: 0 }}>
                          <strong>{s.client.name}</strong>
                          <small>{saleName(s)}{s.lines.length > 1 ? ` · ${accountsLabel(s.lines.length)}` : ''} · {money(s.totalCents)}</small>
                        </span>
                      </span>
                      <span className="row" style={{ gap: 8 }} onClick={(e) => e.stopPropagation()}>
                        <span className={`badge ${BADGE[s.status]}`}>{s.label}</span>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => setRenewing(s)}><Repeat size={14} /><span className="hide-mobile">Renovar</span></button>
                      </span>
                    </div>
                  ))}
                  {attention.length > 8 && <p className="muted" style={{ padding: '12px 24px' }}>E mais {attention.length - 8}. <Link href="/assinantes" style={{ textDecoration: 'underline' }}>Ver todas</Link></p>}
                </div>
              ) : (
                <Empty icon={<CheckCircle2 size={22} />} title="Tudo em dia" text={`Quando uma assinatura vencer ou faltar até ${SOON_DAYS} dias para vencer, ela aparece aqui para renovar.`} />
              )}
            </div>
          </div>

          <div className="stack">
            <WeekBars title="Últimos 7 dias" subtitle="Vendas e renovações por dia" days={week} />

            <div className="card">
              <div className="card-head"><div><h2>Últimas vendas</h2><p>Compras e renovações</p></div></div>
              <div style={{ paddingTop: 8 }}>
                {paid.length ? paid.slice(0, 5).map((p) => (
                  <button key={p.id} type="button" className="timeline-item" style={{ background: 'none', border: 0, borderTop: '1px solid var(--line)', textAlign: 'left', width: '100%', gridTemplateColumns: '64px 1fr auto' }} onClick={() => setViewing(p)}>
                    <span className="timeline-time" style={{ fontSize: 14 }}>{shortDate(p.startDate)}<small className="muted">{p.source === 'BOT' ? 'bot' : 'equipe'}</small></span>
                    <span className="person"><span style={{ minWidth: 0 }}><strong>{p.client.name}</strong><small>{p.name}</small></span></span>
                    <span className="mono">{money(p.priceCents)}</span>
                  </button>
                )) : <p className="muted" style={{ padding: '8px 24px 24px' }}>Nenhuma venda desde {brDate(from)}.</p>}
              </div>
            </div>

            <WhatsappCard data={data} />
          </div>
        </div>
      </>}

      {creating && (
        <NewSubscriptionModal
          clients={clients}
          products={products}
          onClose={() => setCreating(false)}
          onSaved={(list) => { setCreating(false); toast(`${list.length > 1 ? `${accountsLabel(list.length)} registradas` : 'Assinatura registrada'}. Vence em ${brDate(list[0].dueDate)}.`); load(); }}
          onClientCreated={(c) => setClients((list) => [...list, c].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')))}
        />
      )}
      {renewing && (
        <RenewModal
          sale={renewing}
          products={products}
          onClose={() => setRenewing(null)}
          onSaved={(list) => { setRenewing(null); toast(`${list.length > 1 ? `${accountsLabel(list.length)} renovadas` : 'Renovada'} até ${brDate(list[0].dueDate)}.`); load(); }}
        />
      )}
      {viewing && (
        <HistoryModal
          subscription={viewing}
          products={products}
          isAdmin={isAdmin}
          onClose={() => { setViewing(null); load(); }}
          onChanged={(message) => toast(message)}
        />
      )}
    </>
  );
}

// ---------- Painel com agenda ----------
function AgendaPainel({ data, reload }: { data: Dashboard; reload: () => void }) {
  const toast = useToast();
  const [view, setView] = useState<'geral' | 'atendimento'>('geral');
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Appointment | null>(null);

  const metrics: Metric[] = [
    { label: 'Agendamentos hoje', value: data.todayCount, hint: longDate(today()), icon: CalendarDays },
    { label: 'Agendamentos no mês', value: data.monthAppointments, hint: `${data.botAppointmentsMonth} feitos pelo bot`, icon: Bot },
    { label: 'Clientes', value: data.clients, hint: `+${data.newClientsMonth} neste mês`, icon: Users },
    { label: 'Faturado no mês', value: money(data.monthRevenueCents), hint: `Serviços + produtos · ${data.monthSales ?? data.monthCompleted} ${(data.monthSales ?? data.monthCompleted) === 1 ? 'venda' : 'vendas'}`, icon: TrendingUp },
  ];

  return (
    <>
      <Welcome
        text={`${data.todayCount ? `Você tem ${data.todayCount} ${data.todayCount === 1 ? 'atendimento' : 'atendimentos'} hoje.` : 'Nenhum atendimento marcado para hoje.'} ${data.unreadMessages ? `${data.unreadMessages} mensagens aguardando leitura.` : 'Nenhuma mensagem pendente.'}`}
        action={<>
          <button type="button" className="btn" onClick={() => setCreating(true)}><Plus size={16} />Novo agendamento</button>
          <ConnectWhatsappButton data={data} />
        </>}
      />
      <Tabs view={view} onChange={setView} />

      {view === 'atendimento' ? <Insights /> : <>
        <SurveyInvite />
        <Metrics items={metrics} />
        <FirstSteps data={data} withHours />

        <div className="dash-grid">
          <div className="card">
            <div className="card-head">
              <div><h2>Agenda de hoje</h2><p>{longDate(today())}</p></div>
              <Link href="/agenda" className="btn btn-sm btn-outline">Abrir agenda <ArrowRight size={14} /></Link>
            </div>
            <div style={{ paddingTop: 12 }}>
              {data.today.length ? (
                <div className="timeline">
                  {data.today.map((a) => (
                    <button key={a.id} type="button" className="timeline-item" style={{ background: 'none', border: 0, borderTop: '1px solid var(--line)', textAlign: 'left', width: '100%' }} onClick={() => setSelected(a)}>
                      <span className="timeline-time">{a.startTime}<small className="muted">até {a.endTime}</small></span>
                      <span className="person">
                        <span className="avatar sm">{a.client.name.slice(0, 1).toUpperCase()}</span>
                        <span style={{ minWidth: 0 }}><strong>{a.client.name}</strong><small>{a.items.map((i) => i.name).join(' + ')}</small></span>
                      </span>
                      <span className={`badge ${STATUS[a.status].badge}`}>{STATUS[a.status].label}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <Empty icon={<CalendarCheck size={22} />} title="Dia livre" text="Quando o bot ou a equipe marcar um horário para hoje, ele aparece aqui." />
              )}
            </div>
          </div>

          <div className="stack">
            <WeekBars title="Últimos 7 dias" subtitle="Agendamentos por dia" days={data.week} />

            <div className="card">
              <div className="card-head"><div><h2>Próximos</h2><p>Depois de hoje</p></div></div>
              <div style={{ paddingTop: 8 }}>
                {data.upcoming.length ? data.upcoming.map((a) => (
                  <button key={a.id} type="button" className="timeline-item" style={{ background: 'none', border: 0, borderTop: '1px solid var(--line)', textAlign: 'left', width: '100%', gridTemplateColumns: '64px 1fr' }} onClick={() => setSelected(a)}>
                    <span className="timeline-time" style={{ fontSize: 14 }}>{shortDate(a.date)}<small className="muted">{a.startTime}</small></span>
                    <span className="person"><span style={{ minWidth: 0 }}><strong>{a.client.name}</strong><small>{a.items.map((i) => i.name).join(' + ')}</small></span></span>
                  </button>
                )) : <p className="muted" style={{ padding: '8px 24px 24px' }}>Nenhum agendamento futuro.</p>}
              </div>
            </div>

            <WhatsappCard data={data} />
          </div>
        </div>
      </>}

      {creating && <AppointmentModal onClose={() => setCreating(false)} onSaved={() => { setCreating(false); toast('Agendamento criado.'); reload(); }} />}
      {selected && <AppointmentDetails appointment={selected} onClose={() => setSelected(null)} onChanged={reload} />}
    </>
  );
}

export default function PainelPage() {
  const toast = useToast();
  const [data, setData] = useState<Dashboard | null>(null);
  // Empresa que vende assinaturas (ex.: Hype): painel de assinaturas e vendas, sem agenda.
  const subscriptionsMode = useSubscriptionsMode();

  const load = useCallback(() => {
    dashboardApi.get().then(setData).catch((err) => toast(errorMessage(err), true));
  }, [toast]);
  useEffect(load, [load]);

  if (!data || subscriptionsMode === null) return <Loading />;
  return subscriptionsMode ? <SubscriptionsPainel data={data} /> : <AgendaPainel data={data} reload={load} />;
}
