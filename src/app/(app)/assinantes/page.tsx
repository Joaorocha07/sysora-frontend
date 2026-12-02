'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Bot, CalendarClock, CheckCircle2, Layers, Plus, Repeat, Search, Wallet } from 'lucide-react';
import {
  BADGE, HistoryModal, NewSubscriptionModal, RenewModal, SOON_DAYS, accountsLabel, groupOf, saleName, statusOf, toSales,
  type Sale, type Status,
} from '@/components/ClientSubscriptions';
import { Empty, PageHead, useToast } from '@/components/ui';
import { clientSubscriptionsApi, clientsApi, errorMessage, servicesApi, settingsApi, type Client, type ClientSubscription, type Service } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { brDate, foldAccents, money, today } from '@/lib/format';

// Tela Assinaturas: as vendas atuais de todos os clientes. Os modais (nova
// venda, renovar, histórico) ficam em components/ClientSubscriptions.tsx,
// usados também no perfil do cliente.

type Filter = 'all' | Status;
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Todas' },
  { id: 'ok', label: 'Em dia' },
  { id: 'soon', label: 'Vencendo' },
  { id: 'expired', label: 'Vencidas' },
  { id: 'canceled', label: 'Canceladas' },
];


export default function AssinantesPage() {
  const toast = useToast();
  const { isAdmin } = useAuth();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [subscriptions, setSubscriptions] = useState<ClientSubscription[] | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Service[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [renewing, setRenewing] = useState<Sale | null>(null);
  const [viewing, setViewing] = useState<ClientSubscription | null>(null);

  const load = useCallback(() => {
    clientSubscriptionsApi.list().then(setSubscriptions).catch((err) => toast(errorMessage(err), true));
  }, [toast]);

  useEffect(() => {
    settingsApi.get().then((r) => {
      const on = Boolean(r.settings.clientSubscriptionsEnabled);
      setEnabled(on);
      if (!on) return;
      load();
      clientsApi.list().then((list) => setClients([...list].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')))).catch(() => {});
      servicesApi.list().then((list) => setProducts(list.filter((s) => s.kind === 'PRODUCT' && s.active))).catch(() => {});
    }).catch(() => setEnabled(false));
  }, [load]);

  const sales = useMemo(() => toSales(subscriptions ?? []), [subscriptions]);
  const rows = useMemo(() => {
    const term = foldAccents(search.trim());
    return sales
      .filter((s) => filter === 'all' || s.status === filter)
      .filter((s) => !term || foldAccents(s.client.name).includes(term) || s.client.phone.includes(term) || s.lines.some((l) => foldAccents(l.name).includes(term) || foldAccents(groupOf(l) ?? '').includes(term)))
      // Mais urgentes primeiro: vencidas e vencendo no topo.
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [sales, filter, search]);

  const metrics = useMemo(() => {
    const all = sales;
    const active = (subscriptions ?? []).filter((s) => !s.canceledAt && s.dueDate >= today());
    return [
      { label: 'Em dia', value: String(all.filter((s) => s.status === 'ok').length), hint: 'assinaturas ativas', icon: CheckCircle2 },
      { label: 'Vencendo', value: String(all.filter((s) => s.status === 'soon').length), hint: `nos próximos ${SOON_DAYS} dias`, icon: CalendarClock },
      { label: 'Vencidas', value: String(all.filter((s) => s.status === 'expired').length), hint: 'precisam renovar', icon: AlertTriangle },
      { label: 'Receita mensal', value: money(active.reduce((sum, s) => sum + s.priceCents, 0)), hint: 'das assinaturas ativas', icon: Wallet },
    ];
  }, [subscriptions]);

  if (enabled === false) {
    return (
      <div className="card">
        <Empty icon={<Repeat size={22} />} title="Recurso não liberado" text="As assinaturas de clientes não estão liberadas para esta empresa." />
      </div>
    );
  }

  return (
    <>
      <PageHead
        eyebrow="Assinaturas"
        title="Assinaturas dos clientes"
        text="Data da compra e vencimento de cada cliente. O bot registra sozinho as vendas feitas pelo WhatsApp; aqui você cadastra as outras e renova quando o cliente paga."
        actions={<button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={16} />Nova assinatura</button>}
      />

      <div className="metrics">
        {metrics.map(({ label, value, hint, icon: Icon }) => (
          <div key={label} className="card metric">
            <div className="metric-top">{label}<span className="metric-icon"><Icon size={17} /></span></div>
            <strong>{value}</strong>
            <small>{hint}</small>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="card-head" style={{ paddingBottom: 18, flexWrap: 'wrap', gap: 12 }}>
          <div className="input-icon" style={{ width: 'min(360px, 100%)' }}>
            <Search size={16} />
            <input className="input" placeholder="Buscar cliente, telefone ou produto" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="segmented" style={{ maxWidth: '100%', overflowX: 'auto' }}>
            {FILTERS.map((f) => <button key={f.id} type="button" className={filter === f.id ? 'on' : ''} onClick={() => setFilter(f.id)}>{f.label}</button>)}
          </div>
        </div>

        {subscriptions === null ? (
          <div className="loading-screen" style={{ minHeight: 200 }}><span className="spinner" /></div>
        ) : rows.length === 0 ? (
          <Empty
            icon={<Repeat size={22} />}
            title={subscriptions.length ? 'Nenhuma assinatura neste filtro' : 'Nenhuma assinatura ainda'}
            text={subscriptions.length ? 'Tente outro filtro ou busca.' : 'Registre a primeira venda. As vendas feitas pelo bot aparecem aqui sozinhas.'}
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Cliente</th><th className="hide-mobile">Produto</th><th className="hide-mobile">Compra</th><th>Vencimento</th><th className="hide-mobile">Valor</th><th /></tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.key} className="clickable" onClick={() => setViewing(s.lines[0])}>
                    <td>
                      <div style={{ minWidth: 0 }}>
                        <strong>{s.client.name}</strong>
                        <small className="muted" style={{ display: 'block' }}>{s.client.phone}</small>
                      </div>
                    </td>
                    <td className="hide-mobile">
                      {saleName(s)}
                      {s.lines.length > 1 && <span className="badge plain soft" style={{ marginLeft: 6 }} title={s.lines.map((l) => l.name).join(', ')}><Layers size={13} />{accountsLabel(s.lines.length)}</span>}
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
        )}
      </div>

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
