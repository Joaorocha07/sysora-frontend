'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Check, Clock, KeyRound, Layers, Package, Pencil, Plus, RefreshCw, Sparkles, Tags, Trash2, TrendingUp, Undo2, Users, X } from 'lucide-react';
import { ConfirmDialog, Empty, Field, FormError, Modal, PageHead, SelectMenu, Switch, useToast } from '@/components/ui';
import { errorMessage, servicesApi, settingsApi, type AccountReport, type AccountsReport, type ProductGroup, type Service, type ServiceKind } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useSubscriptionsMode } from '@/components/ClientSubscriptions';
import { AiPlanBadge, useAiPlan } from '@/components/AiPlanLock';
import { addDays, brDate, centsToMoneyInput, duration, maskMoney, money, parseMoney, today } from '@/lib/format';

// Vencimento do custo da conta no mês atual: quando falta pouco (ou venceu)
// aparece o botão "Pago", que já registra o gasto no Financeiro.
const DUE_SOON_DAYS = 5;
function accountBillStatus(bill: NonNullable<AccountReport['bill']>) {
  if (bill.payment) return { label: `Pago em ${brDate(bill.payment.date).slice(0, 5)}`, badge: 'solid', due: false };
  if (!bill.dueOn) return { label: `A partir de ${brDate(bill.dueDate)}`, badge: 'soft', due: false };
  const t = today();
  if (bill.dueOn < t) return { label: `Venceu ${brDate(bill.dueOn).slice(0, 5)}`, badge: 'dashed', due: true };
  if (bill.dueOn === t) return { label: 'Vence hoje', badge: '', due: true };
  return { label: `Vence ${brDate(bill.dueOn).slice(0, 5)}`, badge: 'soft', due: bill.dueOn <= addDays(t, DUE_SOON_DAYS) };
}

const DURATIONS = [15, 30, 45, 60, 90, 120];

type Filter = 'ALL' | ServiceKind;
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'ALL', label: 'Todos' },
  { id: 'SERVICE', label: 'Serviços' },
  { id: 'PRODUCT', label: 'Produtos' },
];

const KINDS: { id: ServiceKind; label: string; text: string }[] = [
  { id: 'SERVICE', label: 'Serviço (com horário)', text: 'Ocupa um horário na agenda. Ex.: corte, maquiagem, consulta.' },
  { id: 'PRODUCT', label: 'Produto (entrega na hora)', text: 'Não tem duração. Entra junto num agendamento ou a equipe vende pela conversa. Ex.: pomada, shampoo.' },
];

function ServiceModal({ service, initialKind = 'SERVICE', groups, onGroupCreated, onClose, onSaved }: {
  service?: Service | null; initialKind?: ServiceKind; groups: ProductGroup[]; onGroupCreated: (g: ProductGroup) => void; onClose: () => void; onSaved: () => void;
}) {
  const [kind, setKind] = useState<ServiceKind>(service?.kind ?? initialKind);
  const product = kind === 'PRODUCT';
  const [name, setName] = useState(service?.name ?? '');
  const [description, setDescription] = useState(service?.description ?? '');
  const [minutes, setMinutes] = useState(service?.durationMinutes || 60);
  const [price, setPrice] = useState(service ? centsToMoneyInput(service.priceCents) : '');
  // Custo mensal da conta (só produto que é conta de acesso). Ex.: R$ 100 do ChatGPT.
  const [cost, setCost] = useState(service?.costCents ? centsToMoneyInput(service.costCents) : '');
  // Vencimento do custo (vence todo mês nesse dia): vira conta a pagar no Financeiro.
  const [billDue, setBillDue] = useState(service?.bill?.dueDate ?? '');
  const [active, setActive] = useState(service?.active ?? true);
  // Conta de acesso (códigos por e-mail): só nas empresas com o recurso liberado.
  const [accessEmail, setAccessEmail] = useState(service?.accessEmail ?? '');
  const [codesEnabled, setCodesEnabled] = useState(Boolean(service?.accessEmail));
  // Grupo (ex.: "ChatGPT"): contas diferentes do mesmo produto viram uma
  // assinatura só — trocar de conta conta como renovação.
  const [productGroupId, setProductGroupId] = useState(service?.productGroupId ?? '');
  // Criar um grupo sem sair do formulário (o cadastro completo fica no botão "Grupos").
  const [newGroup, setNewGroup] = useState<string | null>(null);
  const [creatingGroup, setCreatingGroup] = useState(false);
  useEffect(() => { settingsApi.get().then((r) => { if (r.settings.emailCodesEnabled) setCodesEnabled(true); }).catch(() => {}); }, []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [improving, setImproving] = useState(false);
  // Texto antes da IA, para desfazer.
  const [beforeAi, setBeforeAi] = useState<string | null>(null);
  const aiPlan = useAiPlan();

  async function improve() {
    setError(null);
    setImproving(true);
    try {
      const text = await servicesApi.improveDescription({
        kind, name, description: description || null, priceCents: parseMoney(price) || undefined, durationMinutes: product ? undefined : Number(minutes) || undefined,
      });
      setBeforeAi(description);
      setDescription(text);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setImproving(false);
    }
  }

  async function addGroup() {
    if (!newGroup?.trim()) return;
    setError(null);
    setCreatingGroup(true);
    try {
      const group = await servicesApi.createGroup(newGroup.trim());
      onGroupCreated(group);
      setProductGroupId(group.id);
      setNewGroup(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCreatingGroup(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const input = { kind, name, description: description || null, durationMinutes: product ? 0 : Number(minutes), priceCents: parseMoney(price), active, ...(product ? { costCents: parseMoney(cost), productGroupId: productGroupId || null } : {}), ...(codesEnabled ? { accessEmail: product ? accessEmail.trim() || null : null } : {}), ...(product && codesEnabled ? { billDueDate: parseMoney(cost) > 0 && billDue ? billDue : null } : {}) };
      if (service) await servicesApi.update(service.id, input);
      else await servicesApi.create(input);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={service ? (product ? 'Editar produto' : 'Editar serviço') : product ? 'Novo produto' : 'Novo serviço'}
      description={product
        ? 'Produtos aparecem no catálogo do bot com preço e descrição. O cliente pode levar junto num agendamento ou pedir para comprar: a equipe finaliza pela conversa.'
        : 'O bot oferece os serviços ativos no WhatsApp e usa a duração para encontrar horários livres.'}
      onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button type="submit" form="service-form" className="btn btn-primary" disabled={busy}>{busy && <span className="spinner" />}Salvar</button>
      </>}
    >
      <form id="service-form" className="stack" onSubmit={submit}>
        <FormError message={error} />
        <Field label="Tipo">
          <div className="segmented" style={{ width: 'fit-content', maxWidth: '100%', flexWrap: 'wrap' }}>
            {KINDS.map((k) => <button key={k.id} type="button" className={kind === k.id ? 'on' : ''} onClick={() => setKind(k.id)}>{k.label}</button>)}
          </div>
          <small className="hint" style={{ marginTop: 6, display: 'block' }}>{KINDS.find((k) => k.id === kind)!.text}</small>
        </Field>
        <Field label={product ? 'Nome do produto' : 'Nome do serviço'}>
          <input className="input" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder={product ? 'Ex.: Pomada modeladora, Shampoo, Óleo para barba' : 'Ex.: Consulta, Corte, Aula experimental'} />
        </Field>
        {product && codesEnabled && (
          <Field label="E-mail de acesso (opcional)" hint="Preencha se este produto é uma conta (ex.: ChatGPT). O cliente pede o código no WhatsApp, o bot acha a conta por este e-mail e entrega o código que chegar nele. Não aparece na lista de produtos.">
            <input className="input" type="email" value={accessEmail} onChange={(e) => setAccessEmail(e.target.value)} placeholder="conta@gmail.com" />
          </Field>
        )}
        <div className="stack" style={{ gap: 8 }}>
          <Field label="Descrição (opcional)" hint={`Aparece para o cliente quando ele pede a lista de ${product ? 'produtos' : 'serviços'} no WhatsApp.`}>
            <textarea className="textarea" maxLength={300} style={{ minHeight: 72 }} value={description} disabled={improving} onChange={(e) => { setDescription(e.target.value); setBeforeAi(null); }} />
          </Field>
          <div className="row-wrap" style={{ gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={improve} disabled={!aiPlan || improving || !name.trim()} title={!aiPlan ? 'Disponível no plano Avançado' : name.trim() ? undefined : 'Preencha o nome do serviço primeiro'}>
              {improving ? <span className="spinner" /> : <Sparkles size={14} />}{description.trim() ? 'Melhorar com IA' : 'Escrever com IA'}{!aiPlan && <AiPlanBadge />}
            </button>
            {!aiPlan && <small>Disponível no plano Avançado. No teste grátis e no plano Inicial, escreva a descrição manualmente.</small>}
            {beforeAi !== null && !improving && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setDescription(beforeAi); setBeforeAi(null); }}><Undo2 size={14} />Desfazer</button>
            )}
          </div>
        </div>
        {!product && (
          <Field label="Duração">
            <div className="row-wrap">
              <div className="chips">
                {DURATIONS.map((d) => <button key={d} type="button" className={`chip${minutes === d ? ' on' : ''}`} onClick={() => setMinutes(d)}>{duration(d)}</button>)}
              </div>
              <div className="row" style={{ gap: 6 }}>
                <input className="input" type="number" min={5} max={600} step={5} style={{ width: 96 }} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
                <small>min</small>
              </div>
            </div>
          </Field>
        )}
        <Field label="Preço" hint="Deixe em branco ou 0 para “valor sob consulta”.">
          <div className="input-icon"><span style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)', fontWeight: 600 }}>R$</span>
            <input className="input" style={{ paddingLeft: 46 }} inputMode="numeric" value={price} onChange={(e) => setPrice(maskMoney(e.target.value))} placeholder="0,00" aria-label="Preço em reais" />
          </div>
        </Field>
        {product && (
          <Field label="Grupo do produto (opcional)" hint="Use o mesmo grupo nas contas do mesmo produto (ex.: ChatGPT Plano Gold e ChatGPT Plano Diamond → “ChatGPT”). Nas assinaturas elas viram uma só: trocar de conta conta como renovação, não como 1ª compra.">
            {newGroup === null ? (
              <div className="row" style={{ gap: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <SelectMenu
                    ariaLabel="Grupo do produto"
                    value={productGroupId}
                    onChange={setProductGroupId}
                    options={[
                      { value: '', label: 'Sem grupo', hint: 'Este produto é uma assinatura à parte', muted: true },
                      ...groups.map((g) => ({
                        value: g.id, label: g.name,
                        hint: g._count?.services ? `${g._count.services} ${g._count.services === 1 ? 'produto' : 'produtos'}` : undefined,
                      })),
                    ]}
                  />
                </div>
                <button type="button" className="btn btn-outline btn-sm" style={{ flexShrink: 0 }} onClick={() => setNewGroup('')}><Plus size={14} />Novo grupo</button>
              </div>
            ) : (
              <div className="row" style={{ gap: 8 }}>
                <input
                  className="input" autoFocus maxLength={60} value={newGroup} placeholder="Ex.: ChatGPT" aria-label="Nome do novo grupo"
                  onChange={(e) => setNewGroup(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addGroup(); } if (e.key === 'Escape') { e.stopPropagation(); setNewGroup(null); } }}
                />
                <button type="button" className="btn btn-primary btn-sm" style={{ flexShrink: 0 }} disabled={creatingGroup || !newGroup.trim()} onClick={addGroup}>{creatingGroup && <span className="spinner" />}Criar</button>
                <button type="button" className="btn btn-ghost btn-sm" style={{ flexShrink: 0 }} onClick={() => setNewGroup(null)}>Cancelar</button>
              </div>
            )}
          </Field>
        )}
        {product && codesEnabled && (
          <Field label="Custo da conta por mês (opcional)" hint="O quanto você paga por esta conta (ex.: R$ 100 do ChatGPT). Serve para calcular o lucro no catálogo. Conta sem ninguém logado não entra no custo.">
            <div className="input-icon"><span style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)', fontWeight: 600 }}>R$</span>
              <input className="input" style={{ paddingLeft: 46 }} inputMode="numeric" value={cost} onChange={(e) => setCost(maskMoney(e.target.value))} placeholder="0,00" aria-label="Custo da conta em reais" />
            </div>
          </Field>
        )}
        {product && codesEnabled && parseMoney(cost) > 0 && (
          <Field
            label="Vencimento da conta (opcional)"
            hint={billDue
              ? `Vence todo dia ${Number(billDue.slice(8, 10))} (meses sem esse dia: o último). Quando vencer, aparece o botão "Pago" no catálogo e o custo entra nos gastos do Financeiro.`
              : 'Dia em que você paga esta conta. Quando vencer, aparece o botão "Pago" e o custo entra nos gastos do Financeiro.'}
          >
            <div className="row" style={{ gap: 8 }}>
              <input className="input" type="date" value={billDue} onChange={(e) => setBillDue(e.target.value)} aria-label="Vencimento da conta" />
              {billDue && <button type="button" className="btn btn-ghost btn-sm" style={{ flexShrink: 0 }} onClick={() => setBillDue('')}>Tirar</button>}
            </div>
          </Field>
        )}
        <Switch
          checked={active}
          onChange={setActive}
          label={product ? 'Produto ativo' : 'Serviço ativo'}
          description={product ? 'Produtos inativos não aparecem no catálogo do bot nem para novos agendamentos.' : 'Serviços inativos não aparecem para o bot nem para novos agendamentos.'}
        />
      </form>
    </Modal>
  );
}

// ---------- Grupos de produto ----------
// Cadastro dos grupos (ex.: "ChatGPT"). Contas diferentes do mesmo produto
// ficam no mesmo grupo e, nas assinaturas, trocar de conta conta como renovação.
function GroupsModal({ groups, onClose, onChanged }: { groups: ProductGroup[]; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [removing, setRemoving] = useState<ProductGroup | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>, message: string) {
    setError(null);
    setBusy(true);
    try {
      await action();
      toast(message);
      onChanged();
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if (await run(() => servicesApi.createGroup(name.trim()), 'Grupo cadastrado.')) setName('');
  }
  async function rename() {
    if (!editing?.name.trim()) return;
    if (await run(() => servicesApi.renameGroup(editing.id, editing.name.trim()), 'Grupo renomeado.')) setEditing(null);
  }
  async function remove() {
    if (!removing) return;
    const group = removing;
    setRemoving(null);
    await run(() => servicesApi.removeGroup(group.id), 'Grupo excluído.');
  }

  return (
    <>
      <Modal
        title="Grupos de produto"
        description="Junte as contas do mesmo produto (ex.: ChatGPT Plano Gold e ChatGPT Plano Diamond no grupo “ChatGPT”). Nas assinaturas elas viram uma só: trocar de conta conta como renovação, não como 1ª compra."
        onClose={onClose}
        footer={<button type="button" className="btn btn-primary" onClick={onClose}>Pronto</button>}
      >
        <div className="stack">
          <FormError message={error} />
          <form className="row" style={{ gap: 8 }} onSubmit={create}>
            <input className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome do grupo (ex.: ChatGPT)" aria-label="Nome do novo grupo" />
            <button type="submit" className="btn btn-primary" style={{ flexShrink: 0 }} disabled={busy || !name.trim()}><Plus size={16} />Adicionar</button>
          </form>
          {groups.length === 0 ? (
            <p className="muted">Nenhum grupo cadastrado ainda.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Grupo</th><th>Produtos</th><th /></tr></thead>
                <tbody>
                  {groups.map((g) => (
                    <tr key={g.id}>
                      <td>
                        {editing?.id === g.id ? (
                          <input
                            className="input" autoFocus maxLength={60} value={editing.name} aria-label="Novo nome do grupo"
                            onChange={(e) => setEditing({ id: g.id, name: e.target.value })}
                            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void rename(); } if (e.key === 'Escape') { e.stopPropagation(); setEditing(null); } }}
                          />
                        ) : <strong>{g.name}</strong>}
                      </td>
                      <td className="mono">{g._count?.services ?? 0}</td>
                      <td>
                        <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }}>
                          {editing?.id === g.id ? (
                            <>
                              <button type="button" className="icon-btn" title="Salvar" aria-label="Salvar" disabled={busy || !editing.name.trim()} onClick={rename}><Check size={15} /></button>
                              <button type="button" className="icon-btn" title="Cancelar" aria-label="Cancelar" onClick={() => setEditing(null)}><X size={15} /></button>
                            </>
                          ) : (
                            <>
                              <button type="button" className="icon-btn" title="Renomear" aria-label="Renomear" onClick={() => setEditing({ id: g.id, name: g.name })}><Pencil size={15} /></button>
                              <button type="button" className="icon-btn" title="Excluir" aria-label="Excluir" onClick={() => setRemoving(g)}><Trash2 size={15} /></button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Modal>
      {removing && (
        <ConfirmDialog
          title="Excluir grupo?"
          message={`Os produtos de “${removing.name}” ficam sem grupo, e nas assinaturas cada conta volta a aparecer separada. Nenhum produto ou venda é apagado.`}
          confirmLabel="Excluir"
          danger
          onConfirm={remove}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  );
}

export default function ServicosPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [services, setServices] = useState<Service[] | null>(null);
  const [report, setReport] = useState<AccountsReport | null>(null);
  const [editing, setEditing] = useState<Service | ServiceKind | null>(null);
  const creating = editing === 'SERVICE' || editing === 'PRODUCT';
  const [removing, setRemoving] = useState<Service | null>(null);
  const [groups, setGroups] = useState<ProductGroup[]>([]);
  // Empresa que vende assinaturas não usa agenda: sem a coluna de agendamentos.
  const showAppointments = useSubscriptionsMode() === false;
  const [managingGroups, setManagingGroups] = useState(false);
  const [filter, setFilter] = useState<Filter>('ALL');
  const visible = (services ?? []).filter((s) => filter === 'ALL' || s.kind === filter);
  const count = (f: Filter) => (services ?? []).filter((s) => f === 'ALL' || s.kind === f).length;

  const load = useCallback(() => {
    servicesApi.list().then(setServices).catch((err) => toast(errorMessage(err), true));
    servicesApi.groups().then(setGroups).catch(() => {});
    // Relatório de lucro das contas de acesso (silencioso: se falhar, só não mostra o painel).
    servicesApi.accountsReport().then(setReport).catch(() => setReport(null));
  }, [toast]);
  useEffect(load, [load]);

  // "Pago" do custo da conta no mês: registra (ou desfaz) o gasto no Financeiro.
  const [paying, setPaying] = useState<string | null>(null);
  async function togglePaid(account: AccountReport, paid: boolean) {
    setPaying(account.id);
    try {
      if (paid) await servicesApi.renewBill(account.id);
      else await servicesApi.unpayBill(account.id);
      toast(paid ? `${account.name}: renovada. ${money(account.unitCostCents)} lançado nos gastos do Financeiro.` : `${account.name}: renovação desfeita.`);
      load();
    } catch (err) { toast(errorMessage(err), true); }
    setPaying(null);
  }

  // Troca de lugar com o vizinho na lista que está aparecendo (com filtro, só
  // entre os itens do mesmo tipo); a ordem geral é a que o bot usa.
  async function move(item: Service, delta: number) {
    if (!services) return;
    const neighbor = visible[visible.indexOf(item) + delta];
    if (!neighbor) return;
    const list = [...services];
    list.splice(list.indexOf(item), 1);
    list.splice(services.indexOf(neighbor), 0, item);
    setServices(list);
    try {
      await Promise.all(list.map((s, position) => (s.position === position ? null : servicesApi.update(s.id, { position }))));
      load();
    } catch (err) {
      toast(errorMessage(err), true);
      load();
    }
  }

  async function remove() {
    if (!removing) return;
    try {
      await servicesApi.remove(removing.id);
      toast(removing.kind === 'PRODUCT' ? 'Produto excluído.' : 'Serviço excluído.');
      setRemoving(null);
      load();
    } catch (err) {
      toast(errorMessage(err), true);
    }
  }

  return (
    <>
      <PageHead
        eyebrow="Catálogo"
        title="Serviços e produtos"
        text="O que sua empresa oferece. A ordem aqui é a ordem em que o bot apresenta as opções no WhatsApp."
        actions={isAdmin && <>
          <button type="button" className="btn btn-outline" onClick={() => setManagingGroups(true)}><Layers size={16} />Grupos</button>
          <button type="button" className="btn btn-outline" onClick={() => setEditing('PRODUCT')}><Package size={16} />Novo produto</button>
          <button type="button" className="btn btn-primary" onClick={() => setEditing('SERVICE')}><Plus size={16} />Novo serviço</button>
        </>}
      />

      {Boolean(services?.length) && (
        <div className="segmented" style={{ marginBottom: 16 }}>
          {FILTERS.map((f) => (
            <button key={f.id} type="button" className={filter === f.id ? 'on' : ''} onClick={() => setFilter(f.id)}>
              {f.label} <span className="muted" style={{ fontWeight: 500 }}>{count(f.id)}</span>
            </button>
          ))}
        </div>
      )}

      {report && report.accounts.length > 0 && (() => {
        // Só mostra contas que têm custo cadastrado ou alguém logado — conta
        // sem custo e sem gente não interessa pro cálculo de lucro.
        const accounts = report.accounts.filter((a) => a.unitCostCents > 0 || a.activeClients > 0);
        if (!accounts.length) return null;
        const { totals } = report;
        const cards = [
          { label: 'Pessoas logadas', value: String(totals.activeClients), hint: `em ${totals.activeAccounts} ${totals.activeAccounts === 1 ? 'conta em uso' : 'contas em uso'}`, icon: Users },
          { label: 'Receita por mês', value: money(totals.revenueCents), hint: 'do que os clientes pagam', icon: TrendingUp },
          { label: 'Custo por mês', value: money(totals.costCents), hint: 'só das contas em uso', icon: KeyRound },
          { label: 'Lucro por mês', value: money(totals.profitCents), hint: 'receita menos custo', icon: TrendingUp },
        ];
        return (
          <div className="card" style={{ marginBottom: 16, padding: '22px 24px 24px' }}>
            <div style={{ marginBottom: 18 }}>
              <strong style={{ display: 'block', fontSize: 16 }}>Contas de acesso</strong>
              <small className="muted">Quantas pessoas em cada conta e o lucro. Conta sem ninguém logado não entra no custo.</small>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: 14,
                marginBottom: 20,
              }}
            >
              {cards.map(({ label, value, hint, icon: Icon }) => (
                <div
                  key={label}
                  style={{
                    border: '1px solid var(--line)',
                    borderRadius: 14,
                    background: 'var(--surface-2)',
                    padding: '16px 18px',
                  }}
                >
                  <div className="metric-top" style={{ marginBottom: 10 }}>
                    {label}
                    <span className="metric-icon"><Icon size={16} /></span>
                  </div>
                  <strong style={{ display: 'block', fontFamily: 'var(--display)', fontSize: 26, fontWeight: 800, letterSpacing: '-.03em', lineHeight: 1.1 }}>{value}</strong>
                  <small className="muted" style={{ display: 'block', marginTop: 4 }}>{hint}</small>
                </div>
              ))}
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Conta</th><th>Pessoas</th><th className="hide-mobile">Preço/pessoa</th><th className="hide-mobile">Custo</th><th>Lucro/mês</th><th>Vencimento</th></tr></thead>
                <tbody>
                  {accounts.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <strong>{a.name}</strong>
                        {!a.active && <span className="badge dashed" style={{ marginLeft: 8 }}>Inativo</span>}
                        {a.accessEmail && <small className="muted" style={{ display: 'block' }}><KeyRound size={12} style={{ verticalAlign: -2, marginRight: 4 }} />{a.accessEmail}</small>}
                      </td>
                      <td>
                        <span className="row" style={{ gap: 6 }}><Users size={14} className="muted" />{a.activeClients}</span>
                        {a.activeClients === 0 && a.unitCostCents > 0 && <small className="muted" style={{ display: 'block' }}>sem custo (ninguém logado)</small>}
                      </td>
                      <td className="hide-mobile mono">{a.priceCents ? money(a.priceCents) : <span className="muted">—</span>}</td>
                      <td className="hide-mobile mono">{a.costCents ? money(a.costCents) : <span className="muted">—</span>}</td>
                      <td className="mono" style={{ fontWeight: 600, color: a.profitCents < 0 ? 'var(--danger, #dc2626)' : undefined }}>{money(a.profitCents)}</td>
                      <td>
                        {(() => {
                          const status = a.bill ? accountBillStatus(a.bill) : null;
                          if (!status && a.unitCostCents <= 0) return <span className="muted">—</span>;
                          return (
                            <div className="row-wrap" style={{ alignItems: 'center', gap: 8 }}>
                              {status && <span className={`badge ${status.badge}`}>{status.label}</span>}
                              {isAdmin && (a.bill?.payment ? (
                                <button type="button" className="btn btn-ghost btn-sm" disabled={paying === a.id} onClick={() => togglePaid(a, false)} title="Desfazer a renovação (tira dos gastos)"><Undo2 size={14} />Desfazer</button>
                              ) : a.unitCostCents > 0 && (
                                <button
                                  type="button"
                                  className={`btn btn-sm ${!status || status.due ? 'btn-primary' : 'btn-outline'}`}
                                  disabled={paying === a.id}
                                  onClick={() => togglePaid(a, true)}
                                  title={a.bill ? 'Marca como paga e lança o custo nos gastos do Financeiro' : 'Marca como paga e lança o custo nos gastos. Hoje vira o dia de vencimento mensal.'}
                                >{paying === a.id ? <span className="spinner" /> : <RefreshCw size={14} />}Renovar</button>
                              ))}
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      <div className="card">
        {services === null ? (
          <div className="loading-screen" style={{ minHeight: 200 }}><span className="spinner" /></div>
        ) : !services.length ? (
          <Empty
            icon={<Tags size={22} />}
            title="Catálogo vazio"
            text="Cadastre seus serviços com duração e preço para liberar os agendamentos pelo sistema e pelo bot. Se vende produtos, cadastre também: eles aparecem no catálogo do bot."
            action={isAdmin && <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing('SERVICE')}><Plus size={15} />Cadastrar serviço</button>}
          />
        ) : !visible.length ? (
          <Empty
            icon={filter === 'PRODUCT' ? <Package size={22} /> : <Tags size={22} />}
            title={filter === 'PRODUCT' ? 'Nenhum produto cadastrado' : 'Nenhum serviço cadastrado'}
            text={filter === 'PRODUCT'
              ? 'Produtos de pronta entrega aparecem no catálogo do bot e podem entrar junto num agendamento.'
              : 'Serviços têm duração e liberam os agendamentos pelo sistema e pelo bot.'}
            action={isAdmin && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing(filter === 'PRODUCT' ? 'PRODUCT' : 'SERVICE')}>
                <Plus size={15} />{filter === 'PRODUCT' ? 'Cadastrar produto' : 'Cadastrar serviço'}
              </button>
            )}
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr>{isAdmin && <th style={{ width: 70 }}>Ordem</th>}<th>Nome</th><th>Duração</th><th>Preço</th>{showAppointments && <th className="hide-mobile">Agendamentos</th>}<th>Status</th>{isAdmin && <th />}</tr></thead>
              <tbody>
                {visible.map((s, i) => (
                  <tr key={s.id}>
                    {isAdmin && (
                      <td>
                        <div className="row" style={{ gap: 2 }}>
                          <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} disabled={i === 0} onClick={() => move(s, -1)} aria-label="Subir"><ArrowUp size={14} /></button>
                          <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} disabled={i === visible.length - 1} onClick={() => move(s, 1)} aria-label="Descer"><ArrowDown size={14} /></button>
                        </div>
                      </td>
                    )}
                    <td>
                      <strong>{s.name}</strong>
                      {s.kind === 'PRODUCT' && <span className="badge plain soft" style={{ marginLeft: 8 }}><Package size={12} />Produto</span>}
                      {s.description && <small style={{ display: 'block', maxWidth: 380 }}>{s.description}</small>}
                      {s.accessEmail && <small className="muted" style={{ display: 'block' }}><KeyRound size={12} style={{ verticalAlign: -2, marginRight: 4 }} />Conta de acesso: {s.accessEmail}</small>}
                      {s.group && <small className="muted" style={{ display: 'block' }}><Layers size={12} style={{ verticalAlign: -2, marginRight: 4 }} />Grupo: {s.group.name}</small>}
                    </td>
                    <td>
                      {s.kind === 'PRODUCT'
                        ? <span className="muted">Entrega na hora</span>
                        : <span className="row" style={{ gap: 6 }}><Clock size={14} className="muted" />{duration(s.durationMinutes)}</span>}
                    </td>
                    <td className="mono">{s.priceCents ? money(s.priceCents) : <span className="muted">Sob consulta</span>}</td>
                    {showAppointments && <td className="hide-mobile mono">{s._count?.appointments ?? 0}</td>}
                    <td><span className={`badge ${s.active ? 'solid' : 'dashed'}`}>{s.active ? 'Ativo' : 'Inativo'}</span></td>
                    {isAdmin && (
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button type="button" className="icon-btn" onClick={() => setEditing(s)} aria-label="Editar"><Pencil size={16} /></button>
                        <button type="button" className="icon-btn" onClick={() => setRemoving(s)} aria-label="Excluir"><Trash2 size={16} /></button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {managingGroups && (
        <GroupsModal
          groups={groups}
          onClose={() => setManagingGroups(false)}
          // Renomear/apagar muda o que aparece nos produtos: recarrega tudo.
          onChanged={load}
        />
      )}
      {editing && (
        <ServiceModal
          service={creating ? null : editing}
          initialKind={creating ? editing : undefined}
          groups={groups}
          onGroupCreated={(g) => setGroups((list) => [...list, g].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')))}
          onClose={() => setEditing(null)}
          onSaved={() => { toast(creating ? 'Item cadastrado.' : 'Item atualizado.'); setEditing(null); load(); }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={removing.kind === 'PRODUCT' ? 'Excluir produto?' : 'Excluir serviço?'}
          message={`"${removing.name}" sai do catálogo. Agendamentos já feitos continuam com o nome e o valor da época. Se quiser só esconder do bot, desative em vez de excluir.`}
          confirmLabel="Excluir"
          danger
          onConfirm={remove}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  );
}
