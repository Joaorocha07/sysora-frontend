'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Ban, Bot, CalendarClock, CheckCircle2, Layers, Plus, Repeat, Search, UserPlus } from 'lucide-react';
import {
  BADGE, HistoryModal, NewSubscriptionModal, RenewModal, SOON_DAYS, accountsLabel, currentLines, groupOf, saleName, toSales, type Sale, type Status,
} from '@/components/ClientSubscriptions';
import { Avatar, Loading, PageHead, useToast } from '@/components/ui';
import { clientSubscriptionsApi, clientsApi, errorMessage, servicesApi, type Client, type ClientSubscription, type Service } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { brDate, foldAccents, money, relativeTime } from '@/lib/format';

// Funil de quem vende assinaturas (ex.: Hype): no lugar das etapas de venda,
// as colunas são a situação de cada venda — Em dia, Vencendo, Vencidas e
// Canceladas. A coluna vem do vencimento (não se arrasta): renovar leva a
// venda para "Em dia" sozinha. A última coluna, "Sem assinatura", tem os
// clientes que ainda não compraram (contatos do WhatsApp), para fechar a 1ª venda.

const PER_COLUMN = 80;

const COLUMNS: { id: Status; title: string; hint: string; icon: typeof CheckCircle2; sort: (a: Sale, b: Sale) => number }[] = [
  { id: 'ok', title: 'Em dia', hint: 'Vencimento mais próximo primeiro', icon: CheckCircle2, sort: (a, b) => a.dueDate.localeCompare(b.dueDate) },
  { id: 'soon', title: 'Vencendo', hint: `Vencem em até ${SOON_DAYS} dias`, icon: CalendarClock, sort: (a, b) => a.dueDate.localeCompare(b.dueDate) },
  // Vencidas: as que venceram há menos tempo primeiro (mais fáceis de recuperar).
  { id: 'expired', title: 'Vencidas', hint: 'Precisam renovar', icon: AlertTriangle, sort: (a, b) => b.dueDate.localeCompare(a.dueDate) },
  { id: 'canceled', title: 'Canceladas', hint: 'Renovar reativa', icon: Ban, sort: (a, b) => b.dueDate.localeCompare(a.dueDate) },
];

export default function SubscriptionsBoard() {
  const toast = useToast();
  const { isAdmin } = useAuth();
  const [current, setCurrent] = useState<ClientSubscription[] | null>(null);
  const [products, setProducts] = useState<Service[]>([]);
  const [search, setSearch] = useState('');
  const [renewing, setRenewing] = useState<Sale | null>(null);
  const [viewing, setViewing] = useState<ClientSubscription | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [selling, setSelling] = useState<Client | null>(null);

  const load = useCallback(() => {
    clientSubscriptionsApi.list().then(setCurrent).catch((err) => { toast(errorMessage(err), true); setCurrent([]); });
    clientsApi.list().then(setClients).catch(() => {});
  }, [toast]);
  useEffect(load, [load]);
  useEffect(() => {
    servicesApi.list().then((list) => setProducts(list.filter((s) => s.kind === 'PRODUCT' && s.active))).catch(() => {});
  }, []);

  const sales = useMemo(() => toSales(currentLines(current ?? [])), [current]);
  const term = foldAccents(search.trim());
  const digits = search.replace(/\D/g, '');
  const visible = sales.filter((s) => !term
    || foldAccents(s.client.name).includes(term)
    || (digits.length >= 3 && s.client.phone.replace(/\D/g, '').includes(digits))
    || s.lines.some((l) => foldAccents(l.name).includes(term) || foldAccents(groupOf(l) ?? '').includes(term)));

  // Clientes que nunca compraram: os mais recentes na conversa primeiro.
  const buyers = new Set((current ?? []).map((s) => s.clientId));
  const prospects = clients
    .filter((c) => !buyers.has(c.id))
    .filter((c) => !term || foldAccents(c.name).includes(term) || (digits.length >= 3 && c.phone.replace(/\D/g, '').includes(digits)))
    .sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt));

  if (current === null) return <Loading />;

  const count = (status: Status) => sales.filter((s) => s.status === status).length;

  return (
    <>
      <PageHead
        eyebrow="Funil de vendas"
        title="Assinaturas por situação"
        text={`Cada venda fica na coluna da situação dela e muda sozinha conforme o vencimento. Renovar leva para "Em dia". ${count('ok')} em dia, ${count('soon')} vencendo, ${count('expired')} ${count('expired') === 1 ? 'vencida' : 'vencidas'}.`}
        actions={<Link href="/assinantes" className="btn btn-outline"><Repeat size={16} />Abrir assinaturas</Link>}
      />

      <div className="row-wrap" style={{ marginBottom: 16 }}>
        <div className="input-icon" style={{ width: 'min(360px, 100%)' }}>
          <Search size={16} />
          <input className="input" placeholder="Buscar cliente, telefone ou produto" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="board">
        {COLUMNS.map((col) => {
          const items = visible.filter((s) => s.status === col.id).sort(col.sort);
          const totalCents = items.reduce((sum, s) => sum + s.totalCents, 0);
          const Icon = col.icon;
          return (
            <section key={col.id} className={`board-col sub-col-${col.id}`} aria-label={col.title}>
              <div className="board-col-head">
                <Icon size={15} />
                <strong title={col.title}>{col.title}</strong>
                <span>{items.length}</span>
              </div>
              <div className="sub-col-meta">{col.hint}{items.length > 0 && <> · <span className="mono">{money(totalCents)}</span></>}</div>
              <div className="board-col-body">
                {items.slice(0, PER_COLUMN).map((s) => (
                  <div key={s.key} className="board-card sub-card" role="button" tabIndex={0} onClick={() => setViewing(s.lines[0])} onKeyDown={(e) => { if (e.key === 'Enter') setViewing(s.lines[0]); }}>
                    <Link href={`/clientes/${s.client.id}`} className="person" onClick={(e) => e.stopPropagation()} style={{ minWidth: 0 }}>
                      <Avatar name={s.client.name} size="sm" />
                      <span style={{ minWidth: 0 }}><strong>{s.client.name}</strong><small>{s.client.phone}</small></span>
                    </Link>
                    <div className="sub-card-product">
                      <span>{saleName(s)}</span>
                      {s.lines.length > 1 && <span className="badge plain soft"><Layers size={12} />{accountsLabel(s.lines.length)}</span>}
                      {s.lines.some((l) => l.source === 'BOT') && <span className="badge plain soft" title="Venda registrada pelo bot"><Bot size={12} />Bot</span>}
                    </div>
                    {s.lines.length > 1 && <small className="muted">{s.lines.map((l) => l.name).join(' · ')}</small>}
                    <div className="board-card-foot">
                      <span><span className="mono">{brDate(s.dueDate)}</span> · <span className="mono">{money(s.totalCents)}</span></span>
                      <span className={`badge ${BADGE[s.status]}`}>{s.label}</span>
                    </div>
                    <button type="button" className="btn btn-outline btn-sm btn-block" onClick={(e) => { e.stopPropagation(); setRenewing(s); }}>
                      <Repeat size={14} />{s.status === 'canceled' ? 'Reativar' : 'Renovar'}
                    </button>
                  </div>
                ))}
                {items.length > PER_COLUMN && <div className="board-more">+{items.length - PER_COLUMN} vendas (use a busca)</div>}
                {!items.length && <div className="board-empty">{term ? 'Nada nesta coluna para a busca.' : 'Nenhuma venda aqui.'}</div>}
              </div>
            </section>
          );
        })}

        <section className="board-col sub-col-none" aria-label="Sem assinatura">
          <div className="board-col-head">
            <UserPlus size={15} />
            <strong>Sem assinatura</strong>
            <span>{prospects.length}</span>
          </div>
          <div className="sub-col-meta">Clientes que ainda não compraram</div>
          <div className="board-col-body">
            {prospects.slice(0, PER_COLUMN).map((c) => (
              <div key={c.id} className="board-card sub-card">
                <Link href={`/clientes/${c.id}`} className="person" style={{ minWidth: 0 }}>
                  <Avatar name={c.name} size="sm" />
                  <span style={{ minWidth: 0 }}><strong>{c.name}</strong><small>{c.phone}</small></span>
                </Link>
                <div className="board-card-foot">
                  <span>{c.lastMessageAt ? `Conversa ${relativeTime(c.lastMessageAt)}` : 'Sem conversa'}</span>
                  {c.source === 'BOT' && <span className="badge plain soft"><Bot size={12} />WhatsApp</span>}
                </div>
                <button type="button" className="btn btn-outline btn-sm btn-block" onClick={() => setSelling(c)}><Plus size={14} />Registrar venda</button>
              </div>
            ))}
            {prospects.length > PER_COLUMN && <div className="board-more">+{prospects.length - PER_COLUMN} clientes (use a busca)</div>}
            {!prospects.length && <div className="board-empty">{term ? 'Nada nesta coluna para a busca.' : 'Todos os clientes já compraram.'}</div>}
          </div>
        </section>
      </div>

      {renewing && (
        <RenewModal
          sale={renewing}
          products={products}
          onClose={() => setRenewing(null)}
          onSaved={(list) => { setRenewing(null); toast(`${list.length > 1 ? `${accountsLabel(list.length)} renovadas` : 'Renovada'} até ${brDate(list[0].dueDate)}.`); load(); }}
        />
      )}
      {selling && (
        <NewSubscriptionModal
          clients={[]}
          products={products}
          fixedClient={selling}
          onClose={() => setSelling(null)}
          onSaved={(list) => { setSelling(null); toast(`${list.length > 1 ? `${accountsLabel(list.length)} registradas` : 'Assinatura registrada'}. Vence em ${brDate(list[0].dueDate)}.`); load(); }}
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
