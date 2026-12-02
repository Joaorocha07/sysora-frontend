'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Bot, History, Layers, Pencil, Plus, Repeat, Trash2, UserCheck, UserPlus, X, XCircle } from 'lucide-react';
import { ConfirmDialog, Empty, Field, FormError, Modal, SelectMenu, useToast, type SelectOption } from '@/components/ui';
import {
  clientSubscriptionsApi, clientsApi, errorMessage, servicesApi, settingsApi, type Client, type ClientSubscription, type Service,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { brDate, centsToMoneyInput, maskMoney, maskPhone, money, parseMoney, today } from '@/lib/format';

// Assinaturas dos clientes: produto vendido por mês, com a data da compra e o
// vencimento. O bot registra sozinho a venda das contas de acesso; a equipe
// cadastra as outras vendas e as renovações. Só nas empresas liberadas pelo
// admin master (settings.clientSubscriptionsEnabled).
// Usado na tela Assinaturas (/assinantes) e no perfil do cliente.

// Empresa que vende assinaturas (liberadas pelo admin master, ex.: Hype):
// não usa agenda — painel, perfil e lista de clientes mostram assinaturas no
// lugar dos agendamentos. null = ainda carregando (não mostra nenhum dos dois).
let modeCache: boolean | null = null;
export function useSubscriptionsMode(): boolean | null {
  const [mode, setMode] = useState<boolean | null>(modeCache);
  useEffect(() => {
    settingsApi.get()
      .then((r) => { modeCache = Boolean(r.settings.clientSubscriptionsEnabled); setMode(modeCache); })
      .catch(() => setMode(false));
  }, []);
  return mode;
}

const pad = (n: number) => String(n).padStart(2, '0');
// Mesmo dia `months` meses depois (31/01 + 1 mês = 28/02), igual ao backend.
export function plusMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(y, m - 1 + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(Math.min(d, lastDay))}`;
}
const daysBetween = (from: string, to: string) => Math.round((new Date(`${to}T12:00:00`).getTime() - new Date(`${from}T12:00:00`).getTime()) / 86_400_000);

// Vencendo: faltam até SOON_DAYS dias.
export const SOON_DAYS = 7;
export type Status = 'ok' | 'soon' | 'expired' | 'canceled';
export function statusOf(s: ClientSubscription): { status: Status; label: string } {
  if (s.canceledAt) return { status: 'canceled', label: 'Cancelada' };
  const days = daysBetween(today(), s.dueDate);
  if (days < 0) return { status: 'expired', label: `Vencida há ${-days} ${days === -1 ? 'dia' : 'dias'}` };
  if (days === 0) return { status: 'soon', label: 'Vence hoje' };
  if (days <= SOON_DAYS) return { status: 'soon', label: `Vence em ${days} ${days === 1 ? 'dia' : 'dias'}` };
  return { status: 'ok', label: 'Em dia' };
}
export const BADGE: Record<Status, string> = { ok: 'solid', soon: '', expired: 'dashed', canceled: 'strike' };

// Produto de um pagamento (igual ao backend): o grupo do produto (contas do
// mesmo produto, ex.: ChatGPT Gold e ChatGPT Diamond), senão o produto, senão
// o nome (venda avulsa).
export const groupOf = (p: ClientSubscription) => p.service?.group?.name ?? null;
export const productKey = (p: ClientSubscription) => {
  const group = p.service?.productGroupId;
  return group ? `group:${group}` : p.serviceId ?? `name:${p.name.trim().toLowerCase()}`;
};
// Conta vendida (linha): a compra e as renovações dela. Registros antigos,
// sem lineId, contam como uma conta só por produto/grupo.
export const lineKey = (p: ClientSubscription) => p.lineId ?? `legacy:${productKey(p)}`;

// Venda no grid: as contas atuais do mesmo cliente + produto/grupo com as
// mesmas datas (compradas/renovadas juntas). Datas diferentes = vendas diferentes.
export type Sale = {
  key: string; lines: ClientSubscription[]; client: ClientSubscription['client'];
  startDate: string; dueDate: string; totalCents: number; status: Status; label: string;
};
export function toSales(current: ClientSubscription[]): Sale[] {
  const bySale = new Map<string, ClientSubscription[]>();
  for (const s of current) {
    const key = [s.clientId, productKey(s), s.startDate, s.dueDate, s.canceledAt ? 'c' : ''].join('::');
    (bySale.get(key) ?? bySale.set(key, []).get(key)!).push(s);
  }
  return [...bySale.entries()].map(([key, lines]) => {
    lines.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    const first = lines[0];
    return {
      key, lines, client: first.client, startDate: first.startDate, dueDate: first.dueDate,
      totalCents: lines.reduce((sum, l) => sum + l.priceCents, 0), ...statusOf(first),
    };
  });
}
// Período atual de cada conta (o não cancelado com o maior vencimento; sem
// nenhum, o último cancelado), a partir dos pagamentos do mais novo ao mais antigo.
export function currentLines(periods: ClientSubscription[]): ClientSubscription[] {
  const sorted = [...periods].sort((a, b) => Number(Boolean(a.canceledAt)) - Number(Boolean(b.canceledAt)));
  const byLine = new Map<string, ClientSubscription>();
  for (const p of sorted) {
    // Por cliente: registros antigos (sem lineId) usam só o produto na chave
    // da conta, e clientes diferentes do mesmo produto não podem se juntar.
    const key = `${p.clientId}::${lineKey(p)}`;
    if (!byLine.has(key)) byLine.set(key, p);
  }
  return [...byLine.values()];
}
export const saleName = (sale: Sale) => (sale.lines.length === 1 ? sale.lines[0].name : groupOf(sale.lines[0]) ?? sale.lines[0].name);
export const accountsLabel = (n: number) => `${n} ${n === 1 ? 'conta' : 'contas'}`;

// Opções de conta/produto do select (com o e-mail da conta de apoio).
export function productOptions(products: Service[], extra?: { value: string; label: string }): SelectOption[] {
  const options: SelectOption[] = products.map((p) => ({ value: p.id, label: p.name, hint: [p.group?.name, p.accessEmail].filter(Boolean).join(' · ') || undefined }));
  if (extra && !options.some((o) => o.value === extra.value)) options.unshift({ ...extra, hint: 'Produto inativo' });
  return options;
}


// ---------- Nova assinatura ----------
// Uma venda pode ter várias contas (ex.: Gold, Diamond e Silver para o mesmo
// cliente), todas com a mesma data da compra e o mesmo vencimento.
type SaleItemForm = { key: number; serviceId: string; name: string; price: string };
let itemSeq = 0;

export function NewSubscriptionModal({ clients, products, fixedClient, onClose, onSaved, onClientCreated }: {
  clients: Client[]; products: Service[]; onClose: () => void; onSaved: (s: ClientSubscription[]) => void; onClientCreated?: (c: Client) => void;
  // Cliente já definido (perfil do cliente): não mostra a escolha do cliente.
  fixedClient?: { id: string; name: string };
}) {
  const [newClient, setNewClient] = useState(!fixedClient && clients.length === 0);
  const [clientId, setClientId] = useState(fixedClient?.id ?? '');
  const [client, setClient] = useState({ name: '', phone: '', email: '' });
  const itemFor = (product?: Service): SaleItemForm => ({ key: ++itemSeq, serviceId: product?.id ?? '', name: '', price: centsToMoneyInput(product?.priceCents ?? 0) });
  const [items, setItems] = useState<SaleItemForm[]>(() => [itemFor(products[0])]);
  const [startDate, setStartDate] = useState(today());
  const [dueDate, setDueDate] = useState(plusMonths(today(), 1));
  const [dueEdited, setDueEdited] = useState(false);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const options: SelectOption[] = [...productOptions(products), { value: '', label: 'Outro (digitar o nome)', muted: true }];
  const totalCents = items.reduce((sum, i) => sum + parseMoney(i.price), 0);

  function updateItem(key: number, patch: Partial<SaleItemForm>) {
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  }
  function pickProduct(key: number, id: string) {
    const product = products.find((p) => p.id === id);
    updateItem(key, { serviceId: id, ...(product ? { price: centsToMoneyInput(product.priceCents) } : {}) });
  }
  // Próxima conta: outra do mesmo grupo da última que ainda não está na venda.
  function addItem() {
    const last = products.find((p) => p.id === items[items.length - 1]?.serviceId);
    const chosen = new Set(items.map((i) => i.serviceId));
    const next = products.find((p) => !chosen.has(p.id) && last?.productGroupId && p.productGroupId === last.productGroupId)
      ?? products.find((p) => !chosen.has(p.id))
      ?? last;
    setItems((list) => [...list, itemFor(next)]);
  }
  function changeStart(value: string) {
    setStartDate(value);
    if (!dueEdited && value) setDueDate(plusMonths(value, 1));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      let id = clientId;
      if (newClient) {
        const created = await clientsApi.create({ name: client.name.trim(), phone: client.phone, email: client.email.trim() || null });
        onClientCreated?.(created);
        // Se a assinatura falhar, o cliente já existe: segue pelo seletor para não cadastrar duas vezes.
        id = created.id;
        setClientId(created.id);
        setNewClient(false);
      }
      const saved = await clientSubscriptionsApi.create({
        clientId: id,
        items: items.map((i) => ({ serviceId: i.serviceId || null, name: i.serviceId ? undefined : i.name, priceCents: parseMoney(i.price) })),
        startDate, dueDate, notes: notes || null,
      });
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      wide
      title={fixedClient ? `Nova assinatura · ${fixedClient.name}` : 'Nova assinatura'}
      description="Registre a venda: as contas, o dia da compra e o vencimento. Várias contas compradas juntas aparecem como uma venda só."
      onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button type="submit" form="new-subscription" className="btn btn-primary" disabled={busy || (newClient ? !client.name.trim() || !client.phone : !clientId)}>{busy && <span className="spinner" />}Salvar</button>
      </>}
    >
      <form id="new-subscription" className="stack" onSubmit={submit}>
        <FormError message={error} />
        {!fixedClient && <>
        <div className="segmented full" role="tablist" aria-label="Cliente">
          <button type="button" className={newClient ? '' : 'on'} disabled={!clients.length} onClick={() => setNewClient(false)}><UserCheck size={14} style={{ verticalAlign: -2, marginRight: 6 }} />Cliente cadastrado</button>
          <button type="button" className={newClient ? 'on' : ''} onClick={() => setNewClient(true)}><UserPlus size={14} style={{ verticalAlign: -2, marginRight: 6 }} />Novo cliente</button>
        </div>
        {newClient ? (
          <>
            <div className="grid-2">
              <Field label="Nome do cliente"><input className="input" required maxLength={120} value={client.name} onChange={(e) => setClient({ ...client, name: e.target.value })} /></Field>
              <Field label="WhatsApp"><input className="input" required inputMode="tel" value={client.phone} onChange={(e) => setClient({ ...client, phone: maskPhone(e.target.value) })} placeholder="(00) 00000-0000" /></Field>
            </div>
            <Field label="E-mail (opcional)"><input className="input" type="email" maxLength={160} value={client.email} onChange={(e) => setClient({ ...client, email: e.target.value })} /></Field>
          </>
        ) : (
          <Field label="Cliente">
            <SelectMenu
              ariaLabel="Cliente"
              placeholder="Escolha o cliente"
              value={clientId}
              onChange={setClientId}
              options={clients.map((c) => ({ value: c.id, label: c.name, hint: c.phone }))}
            />
          </Field>
        )}
        </>}

        <Field label={items.length > 1 ? `Contas (${items.length})` : 'Conta / produto'}>
          <div className="sale-items">
            {items.map((item, index) => (
              <div key={item.key} className="sale-item">
                <span className="sale-item-n">{index + 1}</span>
                <div className="sale-item-main">
                  <SelectMenu ariaLabel={`Conta ${index + 1}`} value={item.serviceId} onChange={(id) => pickProduct(item.key, id)} options={options} />
                  {!item.serviceId && (
                    <input className="input" required maxLength={120} value={item.name} onChange={(e) => updateItem(item.key, { name: e.target.value })} placeholder="Nome da assinatura" aria-label={`Nome da assinatura ${index + 1}`} />
                  )}
                </div>
                <div className="input-icon sale-item-price">
                  <span className="money-prefix">R$</span>
                  <input className="input" inputMode="numeric" value={item.price} onChange={(e) => updateItem(item.key, { price: maskMoney(e.target.value) })} placeholder="0,00" aria-label={`Valor da conta ${index + 1}`} />
                </div>
                <button type="button" className="icon-btn" title="Tirar da venda" aria-label={`Tirar a conta ${index + 1}`} disabled={items.length === 1} onClick={() => setItems((list) => list.filter((i) => i.key !== item.key))}><X size={15} /></button>
              </div>
            ))}
            <div className="sale-items-foot">
              <button type="button" className="btn btn-outline btn-sm" onClick={addItem} disabled={items.length >= 20}><Plus size={14} />Adicionar outra conta</button>
              <div className="sale-total">
                <small>{items.length > 1 ? `Total · ${accountsLabel(items.length)}` : 'Total'}</small>
                <strong className="mono">{money(totalCents)}</strong>
              </div>
            </div>
          </div>
        </Field>

        <div className="grid-2">
          <Field label="Data da compra"><input className="input" type="date" required value={startDate} onChange={(e) => changeStart(e.target.value)} /></Field>
          <Field label="Vencimento" hint={dueEdited ? undefined : '1 mês depois da compra'}>
            <input className="input" type="date" required min={startDate} value={dueDate} onChange={(e) => { setDueDate(e.target.value); setDueEdited(true); }} />
          </Field>
        </div>
        <Field label="Observações (opcional)"><textarea className="textarea" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </form>
    </Modal>
  );
}

// ---------- Renovar ----------
// Renova a venda inteira: todas as contas dela, com os mesmos meses. Dá para
// trocar a conta de cada uma (ex.: a antiga caiu) e ajustar o valor.
type RenewItemForm = { id: string; serviceId: string; currentServiceId: string | null; name: string; price: string };

export function RenewModal({ sale, products, onClose, onSaved }: { sale: Sale; products: Service[]; onClose: () => void; onSaved: (s: ClientSubscription[]) => void }) {
  const [months, setMonths] = useState(1);
  const [items, setItems] = useState<RenewItemForm[]>(() => sale.lines.map((l) => ({
    id: l.id, serviceId: l.serviceId ?? '', currentServiceId: l.serviceId, name: l.name, price: centsToMoneyInput(l.priceCents),
  })));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Renovou antes de vencer: conta a partir do vencimento atual (o cliente não perde dias).
  const canceled = sale.status === 'canceled';
  const base = canceled || sale.dueDate < today() ? today() : sale.dueDate;
  const newDue = plusMonths(base, months);
  const totalCents = items.reduce((sum, i) => sum + parseMoney(i.price) * months, 0);
  const multi = items.length > 1;

  function updateItem(id: string, patch: Partial<RenewItemForm>) {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }
  function pickProduct(id: string, serviceId: string) {
    const product = products.find((p) => p.id === serviceId);
    updateItem(id, { serviceId, ...(product ? { price: centsToMoneyInput(product.priceCents) } : {}) });
  }

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      onSaved(await clientSubscriptionsApi.renewBatch({
        months,
        items: items.map((i) => ({
          id: i.id,
          // Só manda serviceId quando trocou de conta.
          ...(i.serviceId && i.serviceId !== i.currentServiceId ? { serviceId: i.serviceId } : {}),
          priceCents: parseMoney(i.price),
        })),
      }));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      wide={multi}
      title={`Renovar · ${sale.client.name}`}
      description={`${saleName(sale)}${multi ? ` · ${accountsLabel(items.length)}` : ''} · vencimento atual ${brDate(sale.dueDate)}`}
      onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>{busy && <span className="spinner" />}Registrar pagamento</button>
      </>}
    >
      <div className="stack">
        <FormError message={error} />
        <Field label="Meses pagos">
          <div className="segmented" style={{ width: 'fit-content', maxWidth: '100%', flexWrap: 'wrap' }}>
            {[1, 2, 3, 6, 12].map((m) => <button key={m} type="button" className={months === m ? 'on' : ''} onClick={() => setMonths(m)}>{m} {m === 1 ? 'mês' : 'meses'}</button>)}
          </div>
        </Field>
        <Field label={multi ? `Contas (${items.length})` : 'Conta'} hint="Troque a conta se o cliente for para outra; o valor é por mês.">
          <div className="sale-items">
            {items.map((item, index) => (
              <div key={item.id} className="sale-item">
                {multi && <span className="sale-item-n">{index + 1}</span>}
                <div className="sale-item-main">
                  {item.serviceId ? (
                    <SelectMenu
                      ariaLabel={`Conta ${index + 1}`}
                      value={item.serviceId}
                      onChange={(id) => pickProduct(item.id, id)}
                      options={productOptions(products, item.currentServiceId ? { value: item.currentServiceId, label: item.name } : undefined)}
                    />
                  ) : <div className="input" style={{ display: 'flex', alignItems: 'center' }}>{item.name}</div>}
                </div>
                <div className="input-icon sale-item-price">
                  <span className="money-prefix">R$</span>
                  <input className="input" inputMode="numeric" value={item.price} onChange={(e) => updateItem(item.id, { price: maskMoney(e.target.value) })} placeholder="0,00" aria-label={`Valor por mês da conta ${index + 1}`} />
                </div>
              </div>
            ))}
            <div className="sale-items-foot">
              <p className="muted" style={{ margin: 0 }}>Data da compra: <strong>{brDate(today())}</strong>. Novo vencimento: <strong>{brDate(newDue)}</strong>.</p>
              <div className="sale-total">
                <small>Total{months > 1 ? ` · ${months} meses` : ''}</small>
                <strong className="mono">{money(totalCents)}</strong>
              </div>
            </div>
          </div>
        </Field>
      </div>
    </Modal>
  );
}

// ---------- Histórico e edição ----------
export function HistoryModal({ subscription, products, isAdmin, onClose, onChanged }: {
  subscription: ClientSubscription; products: Service[]; isAdmin: boolean; onClose: () => void; onChanged: (message: string) => void;
}) {
  const toast = useToast();
  const [periods, setPeriods] = useState<ClientSubscription[] | null>(null);
  const [editing, setEditing] = useState<ClientSubscription | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'cancel' | 'remove'; period: ClientSubscription } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    clientSubscriptionsApi.ofClient(subscription.clientId).then(setPeriods).catch((err) => toast(errorMessage(err), true));
  }, [subscription.clientId, toast]);
  useEffect(load, [load]);

  // Resumo por produto/grupo: quantas contas, nº de pagamentos (só os não
  // cancelados contam no total pago) e total acumulado.
  const groups = useMemo(() => {
    const byKey = new Map<string, ClientSubscription[]>();
    for (const p of periods ?? []) {
      const key = productKey(p);
      (byKey.get(key) ?? byKey.set(key, []).get(key)!).push(p);
    }
    return [...byKey.entries()].map(([key, items]) => {
      const paid = items.filter((p) => !p.canceledAt);
      return {
        key, name: groupOf(items[0]) ?? items[0].name, accounts: new Set(items.map(lineKey)).size,
        payments: paid.length, totalCents: paid.reduce((sum, p) => sum + p.priceCents, 0),
      };
    });
  }, [periods]);
  // 1ª compra de cada conta (o período mais antigo dela); os outros são renovações.
  const firstBuyIds = useMemo(() => {
    const first = new Map<string, string>();
    for (const p of periods ?? []) first.set(lineKey(p), p.id); // do mais novo ao mais antigo: o último fica
    return new Set(first.values());
  }, [periods]);
  // Período atual de cada conta (o mais recente): só nele mostramos o status
  // de vencimento. Os anteriores já foram renovados — mostram só as datas.
  const currentIds = useMemo(() => {
    const list = periods ?? [];
    const seen = new Set<string>();
    const ids = new Set<string>();
    for (const p of list) { // vem do mais novo ao mais antigo
      const key = lineKey(p);
      if (!seen.has(key)) { seen.add(key); ids.add(p.id); }
    }
    return ids;
  }, [periods]);
  const grandTotalCents = groups.reduce((sum, g) => sum + g.totalCents, 0);

  async function runConfirm() {
    if (!confirm) return;
    setBusy(true);
    try {
      if (confirm.kind === 'cancel') await clientSubscriptionsApi.cancel(confirm.period.id);
      else await clientSubscriptionsApi.remove(confirm.period.id);
      setConfirm(null);
      onChanged(confirm.kind === 'cancel' ? 'Assinatura cancelada.' : 'Registro apagado.');
      load();
    } catch (err) {
      toast(errorMessage(err), true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Modal wide title={subscription.client.name} description={`${subscription.client.phone} · histórico de pagamentos`} onClose={onClose}>
        {periods === null ? (
          <div className="loading-screen" style={{ minHeight: 120 }}><span className="spinner" /></div>
        ) : (
          <>
            {groups.length > 0 && (
              <div
                style={{
                  display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between',
                  border: '1px solid var(--line)', borderRadius: 12, background: 'var(--surface-2)', padding: '12px 16px', marginBottom: 16,
                }}
              >
                <div className="stack" style={{ gap: 2 }}>
                  {groups.map((g) => (
                    <small key={g.key} className="muted">
                      <strong style={{ color: 'var(--ink)' }}>{g.name}</strong>{g.accounts > 1 ? ` · ${accountsLabel(g.accounts)}` : ''} · {g.payments} {g.payments === 1 ? 'pagamento' : 'pagamentos'} · {money(g.totalCents)} no total
                    </small>
                  ))}
                </div>
                {groups.length > 1 && (
                  <div style={{ textAlign: 'right' }}>
                    <small className="muted" style={{ display: 'block' }}>Total pago</small>
                    <strong className="mono" style={{ fontSize: 18 }}>{money(grandTotalCents)}</strong>
                  </div>
                )}
              </div>
            )}
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Produto</th><th>Compra</th><th>Vencimento</th><th className="hide-mobile">Valor</th><th /></tr></thead>
                <tbody>
                  {periods.map((p) => {
                    const { status, label } = statusOf(p);
                    const isFirstBuy = firstBuyIds.has(p.id);
                    const isCurrent = currentIds.has(p.id);
                    return (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.name}</strong>
                          <span className="badge plain soft" style={{ marginLeft: 6 }}>{isFirstBuy ? '1ª compra' : 'Renovação'}</span>
                          <small className="muted" style={{ display: 'block' }}>
                            {p.source === 'BOT' ? 'Registrada pelo bot' : 'Registrada pela equipe'}{p.notes ? ` · ${p.notes}` : ''}
                          </small>
                        </td>
                        <td className="mono">{brDate(p.startDate)}</td>
                        <td>
                          <span className="mono">{brDate(p.dueDate)}</span>
                          {/* Só o período atual mostra o status; os já renovados ficam só com as datas. */}
                          {isCurrent && <> <span className={`badge ${BADGE[status]}`}>{label}</span></>}
                        </td>
                        <td className="hide-mobile mono">{money(p.priceCents)}</td>
                        <td>
                          <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }}>
                            <button type="button" className="icon-btn" title="Editar datas" aria-label="Editar" onClick={() => setEditing(p)}><Pencil size={15} /></button>
                            {!p.canceledAt && <button type="button" className="icon-btn" title="Cancelar assinatura" aria-label="Cancelar" onClick={() => setConfirm({ kind: 'cancel', period: p })}><XCircle size={15} /></button>}
                            {isAdmin && <button type="button" className="icon-btn" title="Apagar registro" aria-label="Apagar" onClick={() => setConfirm({ kind: 'remove', period: p })}><Trash2 size={15} /></button>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Modal>
      {editing && (
        <EditPeriodModal
          period={editing}
          products={products}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); onChanged('Assinatura atualizada.'); load(); }}
        />
      )}
      {confirm && (
        <ConfirmDialog
          title={confirm.kind === 'cancel' ? 'Cancelar assinatura?' : 'Apagar registro?'}
          message={confirm.kind === 'cancel'
            ? `${confirm.period.name} de ${subscription.client.name} fica como cancelada: o bot passa a tratar o acesso como vencido.`
            : 'Use só para registros feitos por engano. O pagamento some do histórico do cliente.'}
          confirmLabel={confirm.kind === 'cancel' ? 'Cancelar assinatura' : 'Apagar'}
          danger
          busy={busy}
          onConfirm={runConfirm}
          onClose={() => setConfirm(null)}
        />
      )}
    </>
  );
}

function EditPeriodModal({ period, products, onClose, onSaved }: { period: ClientSubscription; products: Service[]; onClose: () => void; onSaved: () => void }) {
  // serviceId vazio = "Outro" (nome digitado à mão). Se o produto atual não
  // está mais na lista (inativo/apagado), cai em "Outro" mantendo o nome.
  const known = products.some((p) => p.id === period.serviceId);
  const [serviceId, setServiceId] = useState(known ? period.serviceId ?? '' : '');
  const [form, setForm] = useState({ name: period.name, price: centsToMoneyInput(period.priceCents), startDate: period.startDate, dueDate: period.dueDate, notes: period.notes ?? '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: key === 'price' ? maskMoney(e.target.value) : e.target.value }));

  // Trocou o produto (ex.: cliente migrou de conta): puxa nome e preço dele.
  function pickProduct(id: string) {
    setServiceId(id);
    const product = products.find((p) => p.id === id);
    if (product) setForm((f) => ({ ...f, name: product.name, price: centsToMoneyInput(product.priceCents) }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await clientSubscriptionsApi.update(period.id, {
        serviceId: serviceId || null,
        name: serviceId ? undefined : form.name,
        priceCents: parseMoney(form.price), startDate: form.startDate, dueDate: form.dueDate, notes: form.notes || null,
      });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Editar assinatura"
      onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button type="submit" form="edit-period" className="btn btn-primary" disabled={busy}>{busy && <span className="spinner" />}Salvar</button>
      </>}
    >
      <form id="edit-period" className="stack" onSubmit={submit}>
        <FormError message={error} />
        <Field label="Produto">
          <SelectMenu value={serviceId} onChange={pickProduct}
            options={[...products.map((p) => ({ value: p.id, label: p.name })), { value: '', label: 'Outro (digitar o nome)', muted: true }]} />
        </Field>
        {!serviceId && (
          <Field label="Nome da assinatura"><input className="input" required maxLength={120} value={form.name} onChange={set('name')} /></Field>
        )}
        <div className="grid-3">
          <Field label="Valor (R$)"><input className="input" inputMode="numeric" value={form.price} onChange={set('price')} placeholder="0,00" /></Field>
          <Field label="Data da compra"><input className="input" type="date" required value={form.startDate} onChange={set('startDate')} /></Field>
          <Field label="Vencimento"><input className="input" type="date" required min={form.startDate} value={form.dueDate} onChange={set('dueDate')} /></Field>
        </div>
        <Field label="Observações"><textarea className="textarea" rows={2} maxLength={1000} value={form.notes} onChange={set('notes')} /></Field>
      </form>
    </Modal>
  );
}

// ---------- Cartão no perfil do cliente ----------
// As assinaturas atuais do cliente (contas compradas juntas = uma venda), com
// renovar e nova assinatura, e embaixo TODAS as compras que ele já fez
// (1ª compra e renovações), cada conta detalhada.
export function ClientSubscriptionsCard({ client }: { client: { id: string; name: string; phone: string } }) {
  const toast = useToast();
  const { isAdmin } = useAuth();
  const [periods, setPeriods] = useState<ClientSubscription[] | null>(null);
  const [products, setProducts] = useState<Service[]>([]);
  const [creating, setCreating] = useState(false);
  const [renewing, setRenewing] = useState<Sale | null>(null);
  const [viewing, setViewing] = useState<ClientSubscription | null>(null);

  const load = useCallback(() => {
    clientSubscriptionsApi.ofClient(client.id).then(setPeriods).catch((err) => { toast(errorMessage(err), true); setPeriods([]); });
  }, [client.id, toast]);
  useEffect(load, [load]);
  useEffect(() => {
    servicesApi.list().then((list) => setProducts(list.filter((s) => s.kind === 'PRODUCT' && s.active))).catch(() => {});
  }, []);

  const sales = useMemo(() => toSales(currentLines(periods ?? [])).sort((a, b) => {
    // Ativas primeiro (vencimento mais próximo no topo); canceladas no fim.
    const canceled = Number(a.status === 'canceled') - Number(b.status === 'canceled');
    return canceled || a.dueDate.localeCompare(b.dueDate);
  }), [periods]);
  const paidCents = (periods ?? []).filter((p) => !p.canceledAt).reduce((sum, p) => sum + p.priceCents, 0);
  const activeAccounts = currentLines(periods ?? []).filter((l) => !l.canceledAt && l.dueDate >= today()).length;

  // Todas as compras: pagamentos do mesmo produto/grupo com as mesmas datas
  // (contas compradas ou renovadas juntas) viram uma compra, da mais nova à
  // mais antiga.
  const purchases = useMemo(() => {
    const list = periods ?? [];
    const currentIds = new Set(currentLines(list).map((l) => l.id));
    const first = new Map<string, string>();
    for (const p of list) first.set(lineKey(p), p.id); // do mais novo ao mais antigo: fica o mais antigo
    const firstIds = new Set(first.values());
    return toSales(list)
      .sort((a, b) => b.startDate.localeCompare(a.startDate) || b.dueDate.localeCompare(a.dueDate))
      .map((sale) => {
        const firsts = sale.lines.filter((l) => firstIds.has(l.id)).length;
        const kind = firsts === sale.lines.length ? '1ª compra' : firsts === 0 ? 'Renovação' : 'Compra + renovação';
        // Período atual mostra o status de vencimento; os anteriores já foram renovados.
        const isCurrent = sale.lines.some((l) => currentIds.has(l.id));
        const state: { label: string; badge: string } = sale.status === 'canceled'
          ? { label: 'Cancelada', badge: BADGE.canceled }
          : isCurrent ? { label: sale.label, badge: BADGE[sale.status] } : { label: 'Renovada', badge: 'plain soft' };
        return { sale, kind, state };
      });
  }, [periods]);

  return (
    <div className="card">
      <div className="card-head" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2>Assinaturas</h2>
          <p>{periods === null ? 'Carregando…' : `${accountsLabel(activeAccounts)} ${activeAccounts === 1 ? 'ativa' : 'ativas'} · ${money(paidCents)} pagos no total`}</p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {(periods?.length ?? 0) > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setViewing(periods![0])}><History size={15} />Histórico</button>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating(true)}><Plus size={15} />Nova assinatura</button>
        </div>
      </div>
      {periods === null ? (
        <div className="loading-screen" style={{ minHeight: 120 }}><span className="spinner" /></div>
      ) : sales.length === 0 ? (
        <Empty icon={<Repeat size={22} />} title="Nenhuma assinatura" text="As vendas deste cliente vão aparecer aqui, feitas pela equipe ou pelo bot." />
      ) : (
        <>
          <div className="sub-section-title">Atuais</div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Produto</th><th className="hide-mobile">Compra</th><th>Vencimento</th><th className="hide-mobile">Valor</th><th /></tr></thead>
              <tbody>
                {sales.map((s) => (
                  <tr key={s.key} className="clickable" onClick={() => setViewing(s.lines[0])}>
                    <td>
                      <strong>{saleName(s)}</strong>
                      {s.lines.length > 1 && <span className="badge plain soft" style={{ marginLeft: 6 }}><Layers size={13} />{accountsLabel(s.lines.length)}</span>}
                      {s.lines.some((l) => l.source === 'BOT') && <span className="badge plain soft" style={{ marginLeft: 6 }} title="Venda registrada pelo bot"><Bot size={13} />Bot</span>}
                      {s.lines.length > 1 && <small className="muted" style={{ display: 'block' }}>{s.lines.map((l) => l.name).join(' · ')}</small>}
                    </td>
                    <td className="hide-mobile mono">{brDate(s.startDate)}</td>
                    <td>
                      <div className="mono">{brDate(s.dueDate)}</div>
                      <span className={`badge ${BADGE[s.status]}`}>{s.label}</span>
                    </td>
                    <td className="hide-mobile mono">{money(s.totalCents)}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => setRenewing(s)}><Repeat size={14} />Renovar</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="sub-section-title">
            Todas as compras
            <small>{purchases.length} {purchases.length === 1 ? 'compra' : 'compras'} · {periods.length} {periods.length === 1 ? 'pagamento' : 'pagamentos'}</small>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Compra</th><th>Produto / contas</th><th className="hide-mobile">Período</th><th>Valor</th><th className="hide-mobile">Situação</th></tr></thead>
              <tbody>
                {purchases.map(({ sale, kind, state }) => (
                  <tr key={sale.key} className="clickable" onClick={() => setViewing(sale.lines[0])}>
                    <td>
                      <strong className="mono">{brDate(sale.startDate)}</strong>
                      <span className="badge plain soft" style={{ display: 'table', marginTop: 4 }}>{kind}</span>
                    </td>
                    <td>
                      <strong>{saleName(sale)}</strong>
                      {sale.lines.some((l) => l.source === 'BOT') && <span className="badge plain soft" style={{ marginLeft: 6 }} title="Venda registrada pelo bot"><Bot size={13} />Bot</span>}
                      {/* Cada conta da compra, com o valor dela. */}
                      <div className="purchase-lines">
                        {sale.lines.map((l) => (
                          <small key={l.id}>
                            <span>{l.name}{l.service?.accessEmail ? <span className="muted"> · {l.service.accessEmail}</span> : null}</span>
                            {sale.lines.length > 1 && <span className="mono">{money(l.priceCents)}</span>}
                          </small>
                        ))}
                        {sale.lines.some((l) => l.notes) && <small className="muted">{sale.lines.map((l) => l.notes).filter(Boolean).join(' · ')}</small>}
                      </div>
                    </td>
                    <td className="hide-mobile mono">{brDate(sale.startDate)} → {brDate(sale.dueDate)}</td>
                    <td className="mono">{money(sale.totalCents)}</td>
                    <td className="hide-mobile"><span className={`badge ${state.badge}`}>{state.label}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {creating && (
        <NewSubscriptionModal
          clients={[]}
          products={products}
          fixedClient={client}
          onClose={() => setCreating(false)}
          onSaved={(list) => { setCreating(false); toast(`${list.length > 1 ? `${accountsLabel(list.length)} registradas` : 'Assinatura registrada'}. Vence em ${brDate(list[0].dueDate)}.`); load(); }}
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
    </div>
  );
}
