'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownRight, ArrowUpRight, Bot, CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, HandCoins, Handshake, Pencil, Plus, Receipt, Trash2, TrendingUp, Undo2, Wallet,
} from 'lucide-react';
import { ConfirmDialog, Empty, Field, FormError, Modal, PageHead, Switch, useToast, SelectMenu } from '@/components/ui';
import {
  errorMessage, financeApi, settingsApi, usersApi, type BillOfMonth, type BillsOfMonth, type CashAccount, type CompanyExpense, type FinanceCash, type FinancePartner, type FinanceSummary, type Member, type PartnerSplit, type Payout,
} from '@/lib/api';
import { addDays, addMonths, brDate, centsToMoneyInput, endOfMonth, maskMoney, money, monthLabel, parseMoney, startOfMonth, today } from '@/lib/format';

// Financeiro (empresas com assinaturas liberadas, ex.: Hype; só admin):
// - lucro do período escolhido: entradas (vendas) − saídas (gastos);
// - contas a pagar com o dia de vencimento: marcar como paga já registra o gasto;
// - gastos avulsos;
// - sócios: lucro e despesa divididos a partir da data de entrada de cada um.
//   O sócio logado vê só a partir da entrada dele, sem editar nada;
// - caixa: o lucro de cada um acumulado entre os meses, menos o que foi repassado.

type Preset = 'month' | 'last-month' | '7d' | '30d' | 'year' | 'custom';
const PRESETS: { id: Exclude<Preset, 'custom'>; label: string }[] = [
  { id: 'month', label: 'Este mês' },
  { id: 'last-month', label: 'Mês passado' },
  { id: '7d', label: '7 dias' },
  { id: '30d', label: '30 dias' },
  { id: 'year', label: 'Este ano' },
];

function rangeOf(preset: Exclude<Preset, 'custom'>): { from: string; to: string } {
  const t = today();
  switch (preset) {
    case 'month': return { from: startOfMonth(t), to: endOfMonth(t) };
    case 'last-month': { const from = addMonths(t, -1); return { from, to: endOfMonth(from) }; }
    case '7d': return { from: addDays(t, -6), to: t };
    case '30d': return { from: addDays(t, -29), to: t };
    case 'year': return { from: `${t.slice(0, 4)}-01-01`, to: `${t.slice(0, 4)}-12-31` };
  }
}

const CATEGORIES = ['Contas de acesso', 'Aluguel', 'Internet e telefone', 'Funcionários', 'Impostos', 'Marketing', 'Ferramentas', 'Outros'];
const CategoryList = () => <datalist id="finance-categories">{CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>;

const percent = (part: number, total: number) => (total > 0 ? `${Math.round((part / total) * 1000) / 10}%`.replace('.', ',') : '—');

// Situação da conta no mês.
function billStatus(bill: BillOfMonth): { label: string; badge: string } {
  if (bill.payment) return { label: `Paga em ${brDate(bill.payment.date).slice(0, 5)}`, badge: 'solid' };
  const t = today();
  if (bill.dueOn < t) return { label: 'Atrasada', badge: 'dashed' };
  if (bill.dueOn === t) return { label: 'Vence hoje', badge: '' };
  return { label: 'A pagar', badge: 'soft' };
}

export default function FinanceiroPage() {
  const toast = useToast();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  // undefined = carregando; null = dono/admin (visão completa); objeto = sócio logado.
  const [viewer, setViewer] = useState<FinancePartner | null | undefined>(undefined);
  const [managingPartners, setManagingPartners] = useState(false);
  const [preset, setPreset] = useState<Preset>('month');
  const [range, setRange] = useState(() => rangeOf('month'));
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [cash, setCash] = useState<FinanceCash | null>(null);
  const [payingOut, setPayingOut] = useState(false);
  const [removingPayout, setRemovingPayout] = useState<Payout | null>(null);
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [bills, setBills] = useState<BillsOfMonth | null>(null);
  const [editingBill, setEditingBill] = useState<BillOfMonth | 'new' | null>(null);
  const [paying, setPaying] = useState<BillOfMonth | null>(null);
  const [removingBill, setRemovingBill] = useState<BillOfMonth | null>(null);
  const [editingExpense, setEditingExpense] = useState<CompanyExpense | 'new' | null>(null);
  const [removingExpense, setRemovingExpense] = useState<CompanyExpense | null>(null);
  const [busy, setBusy] = useState(false);

  // Erro ao abrir (ex.: API fora do ar): mostra a mensagem em vez de ficar carregando.
  const [loadError, setLoadError] = useState<string | null>(null);
  const start = useCallback(() => {
    setLoadError(null);
    settingsApi.get().then((r) => setEnabled(Boolean(r.settings.clientSubscriptionsEnabled))).catch((err) => setLoadError(errorMessage(err)));
    financeApi.me().then(setViewer).catch((err) => setLoadError(errorMessage(err)));
  }, []);
  useEffect(() => { start(); }, [start]);
  const isPartner = Boolean(viewer);
  const ready = enabled === true && viewer !== undefined;

  const loadSummary = useCallback(() => {
    if (!range.from || !range.to || range.to < range.from) return;
    financeApi.summary(range.from, range.to).then(setSummary).catch((err) => setLoadError(errorMessage(err)));
  }, [range]);
  const loadBills = useCallback(() => {
    financeApi.bills(month).then(setBills).catch((err) => toast(errorMessage(err), true));
  }, [month, toast]);
  const loadCash = useCallback(() => {
    financeApi.cash().then(setCash).catch((err) => toast(errorMessage(err), true));
  }, [toast]);
  const reload = useCallback(() => { loadSummary(); loadCash(); if (!isPartner) loadBills(); }, [loadSummary, loadCash, loadBills, isPartner]);

  useEffect(() => { if (ready) loadSummary(); }, [ready, loadSummary]);
  useEffect(() => { if (ready) loadCash(); }, [ready, loadCash]);
  useEffect(() => { if (ready && !isPartner) loadBills(); }, [ready, isPartner, loadBills]);

  const pickPreset = (id: Exclude<Preset, 'custom'>) => { setPreset(id); setRange(rangeOf(id)); };
  const setDate = (key: 'from' | 'to') => (e: { target: { value: string } }) => { setPreset('custom'); setRange((r) => ({ ...r, [key]: e.target.value })); };

  const metrics = useMemo(() => {
    if (!summary) return [];
    const { revenueCents, expensesCents, profitCents, sales, expenses } = summary.totals;
    return [
      { label: 'Entradas', value: money(revenueCents), hint: `${sales} ${sales === 1 ? 'venda' : 'vendas'} no período`, icon: ArrowUpRight },
      { label: 'Gastos', value: money(expensesCents), hint: `${expenses} ${expenses === 1 ? 'lançamento' : 'lançamentos'} pagos`, icon: ArrowDownRight },
      { label: profitCents < 0 ? 'Prejuízo' : 'Lucro', value: money(profitCents), hint: `entradas − gastos`, icon: TrendingUp },
      { label: 'Margem', value: percent(profitCents, revenueCents), hint: 'do que entrou virou lucro', icon: Wallet },
    ];
  }, [summary]);

  async function unpay(bill: BillOfMonth) {
    setBusy(true);
    try {
      await financeApi.unpayBill(bill.id, bill.month);
      toast('Pagamento desfeito. O gasto foi removido.');
      reload();
    } catch (err) { toast(errorMessage(err), true); }
    setBusy(false);
  }

  async function confirmRemoveBill() {
    if (!removingBill) return;
    setBusy(true);
    try {
      await financeApi.removeBill(removingBill.id);
      toast('Conta apagada.');
      setRemovingBill(null);
      reload();
    } catch (err) { toast(errorMessage(err), true); }
    setBusy(false);
  }

  async function confirmRemovePayout() {
    if (!removingPayout) return;
    setBusy(true);
    try {
      await financeApi.removePayout(removingPayout.id);
      toast('Repasse desfeito. O valor voltou para o caixa.');
      setRemovingPayout(null);
      loadCash();
    } catch (err) { toast(errorMessage(err), true); }
    setBusy(false);
  }

  async function confirmRemoveExpense() {
    if (!removingExpense) return;
    setBusy(true);
    try {
      await financeApi.removeExpense(removingExpense.id);
      toast('Gasto apagado.');
      setRemovingExpense(null);
      reload();
    } catch (err) { toast(errorMessage(err), true); }
    setBusy(false);
  }

  if (loadError) {
    return (
      <div className="card">
        <Empty
          icon={<Wallet size={22} />}
          title="Não foi possível abrir o financeiro"
          text={loadError}
          action={<button type="button" className="btn btn-outline btn-sm" onClick={() => { start(); loadSummary(); }}>Tentar de novo</button>}
        />
      </div>
    );
  }

  if (enabled === false) {
    return (
      <div className="card">
        <Empty icon={<Wallet size={22} />} title="Recurso não liberado" text="O financeiro não está liberado para esta empresa." />
      </div>
    );
  }

  const monthStart = `${month}-01`;
  const since = viewer?.since;

  return (
    <>
      <PageHead
        eyebrow="Financeiro"
        title="Financeiro"
        text={since
          ? `Visão de sócio: entradas, gastos e lucro a partir de ${brDate(since)}, com a sua parte de ${viewer!.sharePct}%.`
          : 'Escolha o período e veja quanto entrou, quanto saiu e o lucro. Cadastre as contas com o dia de pagamento: ao marcar como paga, ela já entra nos gastos.'}
        actions={viewer === null ? <>
          <button type="button" className="btn btn-outline" onClick={() => setManagingPartners(true)}><Handshake size={16} />Sócios</button>
          <button type="button" className="btn btn-outline" onClick={() => setEditingExpense('new')}><Receipt size={16} />Novo gasto</button>
          <button type="button" className="btn btn-primary" onClick={() => setEditingBill('new')}><Plus size={16} />Nova conta</button>
        </> : undefined}
      />

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-body" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 16 }}>
          <div className="segmented" style={{ maxWidth: '100%', overflowX: 'auto' }}>
            {PRESETS.map((p) => <button key={p.id} type="button" className={preset === p.id ? 'on' : ''} onClick={() => pickPreset(p.id)}>{p.label}</button>)}
          </div>
          <div className="grid-2" style={{ flex: '1 1 320px', maxWidth: 420 }}>
            <Field label="De"><input className="input" type="date" value={range.from} min={since} max={range.to || undefined} onChange={setDate('from')} /></Field>
            <Field label="Até"><input className="input" type="date" value={range.to} min={range.from || undefined} onChange={setDate('to')} /></Field>
          </div>
        </div>
      </div>

      {summary === null ? (
        <div className="loading-screen" style={{ minHeight: 120 }}><span className="spinner" /></div>
      ) : (
        <div className="metrics">
          {metrics.map(({ label, value, hint, icon: Icon }) => (
            <div key={label} className="card metric">
              <div className="metric-top">{label}<span className="metric-icon"><Icon size={17} /></span></div>
              <strong>{value}</strong>
              <small>{hint}</small>
            </div>
          ))}
        </div>
      )}

      {summary && summary.partners.length > 0 && <PartnersCard summary={summary} isPartner={isPartner} />}

      {cash && <CashCard cash={cash} isPartner={isPartner} onPayout={() => setPayingOut(true)} onUndo={setRemovingPayout} />}

      {/* ---------- Contas a pagar (só o dono) ---------- */}
      {!isPartner && <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-head" style={{ flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ fontSize: 16 }}>Contas a pagar</h2>
            <p>
              {bills ? <>
                {money(bills.totals.paidCents)} pagos · {money(bills.totals.openCents)} em aberto
                {bills.totals.overdue > 0 && <> · <strong>{bills.totals.overdue} {bills.totals.overdue === 1 ? 'atrasada' : 'atrasadas'}</strong></>}
              </> : 'Carregando...'}
            </p>
          </div>
          <div className="row-wrap" style={{ alignItems: 'center' }}>
            <button type="button" className="icon-btn bordered" aria-label="Mês anterior" onClick={() => setMonth(addMonths(monthStart, -1).slice(0, 7))}><ChevronLeft size={16} /></button>
            <strong style={{ minWidth: 150, textAlign: 'center', textTransform: 'capitalize' }}>{monthLabel(monthStart)}</strong>
            <button type="button" className="icon-btn bordered" aria-label="Próximo mês" onClick={() => setMonth(addMonths(monthStart, 1).slice(0, 7))}><ChevronRight size={16} /></button>
          </div>
        </div>
        <div style={{ paddingTop: 16 }}>
          {bills === null ? (
            <div className="loading-screen" style={{ minHeight: 140 }}><span className="spinner" /></div>
          ) : bills.bills.length === 0 ? (
            <Empty
              icon={<CalendarClock size={22} />}
              title="Nenhuma conta neste mês"
              text="Cadastre as contas fixas (aluguel, internet, contas de acesso...) com o dia de pagamento."
              action={<button type="button" className="btn btn-outline btn-sm" onClick={() => setEditingBill('new')}><Plus size={14} />Nova conta</button>}
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Conta</th><th>Vencimento</th><th>Valor</th><th className="hide-mobile">Situação</th><th /></tr></thead>
                <tbody>
                  {bills.bills.map((b) => {
                    const status = billStatus(b);
                    return (
                      <tr key={b.id}>
                        <td>
                          <strong>{b.name}</strong>
                          <small className="muted" style={{ display: 'block' }}>{[b.recurring ? 'Mensal' : 'Única', b.category, b.serviceId ? 'do Catálogo' : null].filter(Boolean).join(' · ')}</small>
                        </td>
                        <td className="mono">{brDate(b.dueOn)}</td>
                        <td className="mono">{money(b.payment?.amountCents ?? b.amountCents)}</td>
                        <td className="hide-mobile"><span className={`badge ${status.badge}`}>{status.label}</span></td>
                        <td>
                          <div className="row-wrap" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                            {b.payment ? (
                              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => unpay(b)}><Undo2 size={14} />Desfazer</button>
                            ) : (
                              <button type="button" className="btn btn-primary btn-sm" onClick={() => setPaying(b)}><CheckCircle2 size={14} />Marcar como paga</button>
                            )}
                            <button type="button" className="icon-btn" aria-label="Editar conta" onClick={() => setEditingBill(b)}><Pencil size={15} /></button>
                            <button type="button" className="icon-btn" aria-label="Apagar conta" onClick={() => setRemovingBill(b)}><Trash2 size={15} /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>}

      {/* ---------- Entradas e saídas do período ---------- */}
      {summary && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <div className="card">
            <div className="card-head">
              <div>
                <h2 style={{ fontSize: 16 }}>Entradas</h2>
                <p>Vendas de {brDate(summary.from)} a {brDate(summary.to)}</p>
              </div>
              <strong className="mono">{money(summary.totals.revenueCents)}</strong>
            </div>
            <div style={{ paddingTop: 16 }}>
              {summary.income.length === 0 ? (
                <Empty icon={<ArrowUpRight size={22} />} title="Nenhuma venda no período" />
              ) : (
                <div className="table-wrap" style={{ maxHeight: 480, overflowY: 'auto' }}>
                  <table className="table">
                    <thead><tr><th>Data</th><th>Venda</th><th>Valor</th></tr></thead>
                    <tbody>
                      {summary.income.map((i) => (
                        <tr key={`${i.kind}:${i.id}`}>
                          <td className="mono">{brDate(i.date).slice(0, 5)}</td>
                          <td>
                            {i.description}
                            {i.source === 'BOT' && <span className="badge plain soft" style={{ marginLeft: 6 }} title="Venda registrada pelo bot"><Bot size={13} />Bot</span>}
                            {i.client && <small className="muted" style={{ display: 'block' }}>{i.client.name}</small>}
                          </td>
                          <td className="mono">{money(i.cents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <div>
                <h2 style={{ fontSize: 16 }}>Gastos</h2>
                <p>Pagos de {brDate(summary.from)} a {brDate(summary.to)}</p>
              </div>
              <strong className="mono">{money(summary.totals.expensesCents)}</strong>
            </div>
            {summary.categories.length > 1 && (
              <div className="row-wrap" style={{ padding: '14px 24px 0', gap: 6 }}>
                {summary.categories.map((c) => (
                  <span key={c.name} className="badge plain soft">{c.name}: {money(c.cents)} ({percent(c.cents, summary.totals.expensesCents)})</span>
                ))}
              </div>
            )}
            <div style={{ paddingTop: 16 }}>
              {summary.expenses.length === 0 ? (
                <Empty icon={<ArrowDownRight size={22} />} title="Nenhum gasto no período" text="Marque as contas como pagas ou lance um gasto avulso." />
              ) : (
                <div className="table-wrap" style={{ maxHeight: 480, overflowY: 'auto' }}>
                  <table className="table">
                    <thead><tr><th>Data</th><th>Gasto</th><th>Valor</th><th /></tr></thead>
                    <tbody>
                      {summary.expenses.map((e) => (
                        <tr key={e.id}>
                          <td className="mono">{brDate(e.date).slice(0, 5)}</td>
                          <td>
                            {e.description}
                            {e.billId && <span className="badge plain soft" style={{ marginLeft: 6 }} title="Gasto registrado ao marcar a conta como paga"><CalendarClock size={13} />Conta</span>}
                            {e.category && <small className="muted" style={{ display: 'block' }}>{e.category}</small>}
                          </td>
                          <td className="mono">{money(e.amountCents)}</td>
                          <td>
                            {!isPartner && <div className="row-wrap" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                              <button type="button" className="icon-btn" aria-label="Editar gasto" onClick={() => setEditingExpense(e)}><Pencil size={15} /></button>
                              <button type="button" className="icon-btn" aria-label="Apagar gasto" onClick={() => setRemovingExpense(e)}><Trash2 size={15} /></button>
                            </div>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <CategoryList />

      {managingPartners && <PartnersModal onClose={() => setManagingPartners(false)} onChanged={() => { loadSummary(); loadCash(); }} />}

      {payingOut && cash && (
        <PayoutModal
          cash={cash}
          onClose={() => setPayingOut(false)}
          onSaved={(next, cents) => { setPayingOut(false); setCash(next); toast(`Repasse de ${money(cents)} registrado.`); }}
        />
      )}
      {removingPayout && (
        <ConfirmDialog
          title="Desfazer repasse"
          message={`Desfazer o repasse de ${money(removingPayout.amountCents)} para ${accountName(removingPayout, isPartner)}? O valor volta para o caixa.`}
          confirmLabel="Desfazer"
          danger
          busy={busy}
          onConfirm={confirmRemovePayout}
          onClose={() => setRemovingPayout(null)}
        />
      )}

      {editingBill && (
        <BillModal
          bill={editingBill === 'new' ? null : editingBill}
          month={month}
          onClose={() => setEditingBill(null)}
          onSaved={(message) => { setEditingBill(null); toast(message); reload(); }}
        />
      )}
      {paying && (
        <PayModal
          bill={paying}
          onClose={() => setPaying(null)}
          onSaved={(cents) => { setPaying(null); toast(`Conta paga. ${money(cents)} registrado nos gastos.`); reload(); }}
        />
      )}
      {editingExpense && (
        <ExpenseModal
          expense={editingExpense === 'new' ? null : editingExpense}
          onClose={() => setEditingExpense(null)}
          onSaved={(message) => { setEditingExpense(null); toast(message); reload(); }}
        />
      )}
      {removingBill && (
        <ConfirmDialog
          title="Apagar conta"
          message={`Apagar a conta "${removingBill.name}"? Ela some de todos os meses. Os pagamentos já feitos continuam nos gastos.`}
          confirmLabel="Apagar"
          danger
          busy={busy}
          onConfirm={confirmRemoveBill}
          onClose={() => setRemovingBill(null)}
        />
      )}
      {removingExpense && (
        <ConfirmDialog
          title="Apagar gasto"
          message={removingExpense.billId
            ? `Apagar o gasto "${removingExpense.description}"? A conta volta a ficar em aberto no mês dela.`
            : `Apagar o gasto "${removingExpense.description}" de ${money(removingExpense.amountCents)}?`}
          confirmLabel="Apagar"
          danger
          busy={busy}
          onConfirm={confirmRemoveExpense}
          onClose={() => setRemovingExpense(null)}
        />
      )}
    </>
  );
}

// ---------- Divisão entre sócios ----------
function PartnersCard({ summary, isPartner }: { summary: FinanceSummary; isPartner: boolean }) {
  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div className="card-head">
        <div>
          <h2 style={{ fontSize: 16 }}>Divisão entre sócios</h2>
          <p>Lucro e gastos divididos, contando só o que aconteceu a partir da entrada do sócio.</p>
        </div>
        <Handshake size={18} className="muted" />
      </div>
      <div style={{ paddingTop: 8 }}>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Sócio</th><th>Parte</th><th>Lucro</th><th>Gastos</th></tr></thead>
            <tbody>
              {summary.partners.map((p) => <SplitRows key={p.membershipId} split={p} isPartner={isPartner} />)}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function SplitRows({ split: p, isPartner }: { split: PartnerSplit; isPartner: boolean }) {
  const restPct = 100 - p.sharePct;
  return (
    <>
      <tr>
        <td colSpan={4}>
          <small className="muted">
            Desde {brDate(p.since)}: entradas {money(p.revenueCents)} − gastos {money(p.expensesCents)} = <strong>{money(p.profitCents)}</strong>
          </small>
        </td>
      </tr>
      <tr>
        <td><strong>{isPartner ? 'Você' : p.name}</strong></td>
        <td className="mono">{p.sharePct}%</td>
        <td className="mono"><strong>{money(p.shareProfitCents)}</strong></td>
        <td className="mono">{money(p.shareExpensesCents)}</td>
      </tr>
      <tr>
        <td>{isPartner ? 'Outro sócio' : 'Você (dono)'}</td>
        <td className="mono">{restPct}%</td>
        <td className="mono"><strong>{money(p.restProfitCents)}</strong></td>
        <td className="mono">{money(p.restExpensesCents)}</td>
      </tr>
    </>
  );
}

// ---------- Caixa: o que cada um tem a receber ----------
const accountName = (a: Pick<CashAccount, 'membershipId' | 'name'>, isPartner: boolean) => (isPartner ? 'Você' : a.membershipId === null ? 'Você (dono)' : a.name);

function CashCard({ cash, isPartner, onPayout, onUndo }: { cash: FinanceCash; isPartner: boolean; onPayout: () => void; onUndo: (p: Payout) => void }) {
  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div className="card-head" style={{ flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ fontSize: 16 }}>Caixa</h2>
          <p>{isPartner ? 'O seu lucro' : 'O lucro de cada um'} acumulado desde {brDate(cash.since)}. Não zera na virada do mês, só quando é repassado.</p>
        </div>
        <div className="row-wrap" style={{ alignItems: 'center' }}>
          <strong className="mono">{money(cash.balanceCents)}</strong>
          {!isPartner && (
            <button type="button" className="btn btn-primary btn-sm" disabled={!cash.accounts.some((a) => a.balanceCents > 0)} onClick={onPayout}><HandCoins size={14} />Repassar valores</button>
          )}
        </div>
      </div>
      <div style={{ paddingTop: 16 }}>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Sócio</th><th className="hide-mobile">Lucro acumulado</th><th className="hide-mobile">Já repassado</th><th>No caixa</th></tr></thead>
            <tbody>
              {cash.accounts.map((a) => (
                <tr key={a.membershipId ?? 'owner'}>
                  <td><strong>{accountName(a, isPartner)}</strong><small className="muted" style={{ display: 'block' }}>{a.sharePct}% do lucro</small></td>
                  <td className="mono hide-mobile">{money(a.earnedCents)}</td>
                  <td className="mono hide-mobile">{money(a.paidCents)}</td>
                  <td className="mono"><strong>{money(a.balanceCents)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {cash.payouts.length > 0 && (
          <>
            <h3 style={{ fontSize: 14, padding: '20px 24px 8px' }}>Repasses feitos</h3>
            <div className="table-wrap" style={{ maxHeight: 320, overflowY: 'auto' }}>
              <table className="table">
                <thead><tr><th>Data</th><th>Quem pegou</th><th>Valor</th>{!isPartner && <th />}</tr></thead>
                <tbody>
                  {cash.payouts.map((p) => (
                    <tr key={p.id}>
                      <td className="mono">{brDate(p.date)}</td>
                      <td>{accountName(p, isPartner)}{p.notes && <small className="muted" style={{ display: 'block' }}>{p.notes}</small>}</td>
                      <td className="mono">{money(p.amountCents)}</td>
                      {!isPartner && <td style={{ textAlign: 'right' }}><button type="button" className="btn btn-ghost btn-sm" onClick={() => onUndo(p)}><Undo2 size={14} />Desfazer</button></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------- Repassar valores ----------
function PayoutModal({ cash, onClose, onSaved }: { cash: FinanceCash; onClose: () => void; onSaved: (cash: FinanceCash, cents: number) => void }) {
  const keyOf = (a: CashAccount) => a.membershipId ?? 'owner';
  // Já vem com o saldo inteiro; quem não pegou nada fica em branco.
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(cash.accounts.map((a) => [keyOf(a), centsToMoneyInput(a.balanceCents)])));
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const items = cash.accounts.map((a) => ({ membershipId: a.membershipId, amountCents: parseMoney(amounts[keyOf(a)] ?? '') })).filter((i) => i.amountCents > 0);
    if (!items.length) { setError('Informe quanto cada um pegou.'); return; }
    const over = cash.accounts.find((a) => parseMoney(amounts[keyOf(a)] ?? '') > Math.max(a.balanceCents, 0));
    if (over) { setError(`${accountName(over, false)} tem ${money(over.balanceCents)} no caixa. Informe até esse valor.`); return; }
    setBusy(true);
    try {
      const next = await financeApi.createPayout({ date, notes: notes.trim() || null, items });
      onSaved(next, items.reduce((sum, i) => sum + i.amountCents, 0));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Repassar valores"
      description="Informe quanto cada um pegou. Só esse valor sai do caixa; o que sobrar continua lá."
      onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button type="submit" form="payout-form" className="btn btn-primary" disabled={busy}>{busy && <span className="spinner" />}Confirmar repasse</button>
      </>}
    >
      <form id="payout-form" className="stack" onSubmit={submit}>
        <FormError message={error} />
        {cash.accounts.map((a) => (
          <Field key={keyOf(a)} label={`${accountName(a, false)} (R$)`} hint={`No caixa: ${money(a.balanceCents)}`}>
            <input className="input" inputMode="numeric" disabled={a.balanceCents <= 0} value={amounts[keyOf(a)]} placeholder="0,00"
              onChange={(e) => setAmounts((v) => ({ ...v, [keyOf(a)]: maskMoney(e.target.value) }))} />
          </Field>
        ))}
        <Field label="Data do repasse"><input className="input" type="date" required max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Observação (opcional)"><input className="input" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: PIX enviado" /></Field>
      </form>
    </Modal>
  );
}

// ---------- Cadastro de sócios (dono) ----------
function PartnersModal({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [partners, setPartners] = useState<FinancePartner[] | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [form, setForm] = useState({ membershipId: '', since: today(), sharePct: '50' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    financeApi.partners().then(setPartners).catch((err) => setError(errorMessage(err)));
  }, []);
  useEffect(() => {
    load();
    usersApi.list().then((list) => setMembers(list.filter((m) => m.active && !m.owner))).catch(() => {});
  }, [load]);

  const edit = (p: FinancePartner) => setForm({ membershipId: p.membershipId, since: p.since, sharePct: String(p.sharePct) });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!form.membershipId) { setError('Escolha quem é o sócio.'); return; }
    setBusy(true);
    try {
      await financeApi.setPartner(form.membershipId, { since: form.since, sharePct: Number(form.sharePct) || 0 });
      toast('Sócio salvo.');
      setForm({ membershipId: '', since: today(), sharePct: '50' });
      load();
      onChanged();
    } catch (err) { setError(errorMessage(err)); }
    setBusy(false);
  }

  async function remove(p: FinancePartner) {
    setBusy(true);
    try {
      await financeApi.removePartner(p.membershipId);
      toast(`${p.name} não é mais sócio.`);
      load();
      onChanged();
    } catch (err) { setError(errorMessage(err)); }
    setBusy(false);
  }

  return (
    <Modal
      title="Sócios"
      description="O sócio entra com o próprio login e vê no Financeiro só as entradas e os gastos a partir da data de entrada, com a parte dele do lucro e das despesas. Ele não edita nada."
      onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Fechar</button>
        <button type="submit" form="partner-form" className="btn btn-primary" disabled={busy}>{busy && <span className="spinner" />}Salvar sócio</button>
      </>}
    >
      <div className="stack">
        <FormError message={error} />
        {partners && partners.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Sócio</th><th>Desde</th><th>Parte</th><th /></tr></thead>
              <tbody>
                {partners.map((p) => (
                  <tr key={p.membershipId}>
                    <td><strong>{p.name}</strong><small className="muted" style={{ display: 'block' }}>{p.email}</small></td>
                    <td className="mono">{brDate(p.since)}</td>
                    <td className="mono">{p.sharePct}%</td>
                    <td>
                      <div className="row-wrap" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                        <button type="button" className="icon-btn" aria-label="Editar sócio" onClick={() => edit(p)}><Pencil size={15} /></button>
                        <button type="button" className="icon-btn" aria-label="Remover sócio" disabled={busy} onClick={() => remove(p)}><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <form id="partner-form" className="stack" onSubmit={submit}>
          <Field label="Quem é o sócio" hint="Precisa estar na Equipe. Cadastre como Funcionário para ele não ter acesso à gestão.">
            <SelectMenu value={form.membershipId} placeholder="Escolha um membro da equipe" onChange={(v) => setForm((f) => ({ ...f, membershipId: v }))}
              options={members.map((m) => ({ value: m.membershipId, label: m.name, hint: m.email }))} />
          </Field>
          <div className="grid-2">
            <Field label="Entrou em" hint="Conta só o que entrar e sair a partir deste dia.">
              <input className="input" type="date" required value={form.since} onChange={(e) => setForm((f) => ({ ...f, since: e.target.value }))} />
            </Field>
            <Field label="Parte do sócio (%)" hint="50 = metade do lucro e metade das despesas.">
              <input className="input" type="number" min={1} max={100} required value={form.sharePct} onChange={(e) => setForm((f) => ({ ...f, sharePct: e.target.value }))} />
            </Field>
          </div>
        </form>
      </div>
    </Modal>
  );
}

// ---------- Nova conta / editar conta ----------
function BillModal({ bill, month, onClose, onSaved }: { bill: BillOfMonth | null; month: string; onClose: () => void; onSaved: (message: string) => void }) {
  // Conta nova: sugere o vencimento no mês que está aberto na tela.
  const defaultDue = month === today().slice(0, 7) ? today() : `${month}-10`;
  const [form, setForm] = useState({
    name: bill?.name ?? '',
    amount: centsToMoneyInput(bill?.amountCents ?? 0),
    dueDate: bill?.dueDate ?? defaultDue,
    category: bill?.category ?? '',
    notes: bill?.notes ?? '',
  });
  const [recurring, setRecurring] = useState(bill?.recurring ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: key === 'amount' ? maskMoney(e.target.value) : e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const amountCents = parseMoney(form.amount);
    if (amountCents <= 0) { setError('Informe o valor da conta.'); return; }
    setBusy(true);
    const input = { name: form.name, amountCents, dueDate: form.dueDate, recurring, category: form.category || null, notes: form.notes || null };
    try {
      if (bill) await financeApi.updateBill(bill.id, input);
      else await financeApi.createBill(input);
      onSaved(bill ? 'Conta atualizada.' : 'Conta cadastrada.');
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const day = Number(form.dueDate.slice(8, 10)) || 1;
  return (
    <Modal
      title={bill ? 'Editar conta' : 'Nova conta a pagar'}
      description={bill?.serviceId
        ? 'Conta de acesso do Catálogo: ao salvar o produto, o nome e o valor voltam a ser os dele.'
        : 'Ao marcar como paga, a conta já entra nos gastos do mês.'}
      onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button type="submit" form="bill-form" className="btn btn-primary" disabled={busy}>{busy && <span className="spinner" />}Salvar</button>
      </>}
    >
      <form id="bill-form" className="stack" onSubmit={submit}>
        <FormError message={error} />
        <Field label="Nome da conta"><input className="input" required maxLength={80} value={form.name} onChange={set('name')} placeholder="Ex.: Aluguel, ChatGPT Plano Gold" /></Field>
        <div className="grid-2">
          <Field label="Valor (R$)"><input className="input" inputMode="numeric" required value={form.amount} onChange={set('amount')} placeholder="0,00" /></Field>
          <Field label={recurring ? 'Primeiro vencimento' : 'Vencimento'} hint={recurring ? `Vence todo dia ${day} (meses sem esse dia: o último dia).` : undefined}>
            <input className="input" type="date" required value={form.dueDate} onChange={set('dueDate')} />
          </Field>
        </div>
        <Switch checked={recurring} onChange={setRecurring} label="Conta mensal" description="Repete todo mês no mesmo dia. Desligado: conta única." />
        <Field label="Categoria"><input className="input" list="finance-categories" maxLength={40} value={form.category} onChange={set('category')} placeholder="Ex.: Contas de acesso" /></Field>
        <Field label="Observações"><textarea className="textarea" rows={2} maxLength={500} value={form.notes} onChange={set('notes')} /></Field>
      </form>
    </Modal>
  );
}

// ---------- Marcar como paga ----------
function PayModal({ bill, onClose, onSaved }: { bill: BillOfMonth; onClose: () => void; onSaved: (cents: number) => void }) {
  const [date, setDate] = useState(today());
  const [amount, setAmount] = useState(centsToMoneyInput(bill.amountCents));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const amountCents = parseMoney(amount);
    if (amountCents <= 0) { setError('Informe o valor pago.'); return; }
    setBusy(true);
    try {
      await financeApi.payBill(bill.id, { month: bill.month, date, amountCents });
      onSaved(amountCents);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Pagar ${bill.name}`}
      description={`Vencimento ${brDate(bill.dueOn)}. O valor entra nos gastos na data do pagamento.`}
      onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button type="submit" form="pay-form" className="btn btn-primary" disabled={busy}>{busy && <span className="spinner" />}Confirmar pagamento</button>
      </>}
    >
      <form id="pay-form" className="stack" onSubmit={submit}>
        <FormError message={error} />
        <div className="grid-2">
          <Field label="Data do pagamento"><input className="input" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Valor pago (R$)"><input className="input" inputMode="numeric" required value={amount} onChange={(e) => setAmount(maskMoney(e.target.value))} /></Field>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Gasto avulso ----------
function ExpenseModal({ expense, onClose, onSaved }: { expense: CompanyExpense | null; onClose: () => void; onSaved: (message: string) => void }) {
  const [form, setForm] = useState({
    description: expense?.description ?? '',
    amount: centsToMoneyInput(expense?.amountCents ?? 0),
    date: expense?.date ?? today(),
    category: expense?.category ?? '',
    notes: expense?.notes ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: key === 'amount' ? maskMoney(e.target.value) : e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const amountCents = parseMoney(form.amount);
    if (amountCents <= 0) { setError('Informe o valor.'); return; }
    setBusy(true);
    const input = { description: form.description, amountCents, date: form.date, category: form.category || null, notes: form.notes || null };
    try {
      if (expense) await financeApi.updateExpense(expense.id, input);
      else await financeApi.createExpense(input);
      onSaved(expense ? 'Gasto atualizado.' : 'Gasto registrado.');
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={expense ? 'Editar gasto' : 'Novo gasto'}
      description="Gasto avulso (fora das contas fixas). Entra no lucro na data informada."
      onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button type="submit" form="expense-form" className="btn btn-primary" disabled={busy}>{busy && <span className="spinner" />}Salvar</button>
      </>}
    >
      <form id="expense-form" className="stack" onSubmit={submit}>
        <FormError message={error} />
        <Field label="Descrição"><input className="input" required maxLength={120} value={form.description} onChange={set('description')} placeholder="Ex.: Anúncio no Instagram" /></Field>
        <div className="grid-2">
          <Field label="Valor (R$)"><input className="input" inputMode="numeric" required value={form.amount} onChange={set('amount')} placeholder="0,00" /></Field>
          <Field label="Data"><input className="input" type="date" required value={form.date} onChange={set('date')} /></Field>
        </div>
        <Field label="Categoria"><input className="input" list="finance-categories" maxLength={40} value={form.category} onChange={set('category')} placeholder="Ex.: Marketing" /></Field>
        <Field label="Observações"><textarea className="textarea" rows={2} maxLength={500} value={form.notes} onChange={set('notes')} /></Field>
      </form>
    </Modal>
  );
}
