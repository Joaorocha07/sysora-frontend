'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Handshake, KeyRound, Link2, Pencil, Plus, RefreshCw, ShieldCheck, Trash2, UserCog, X } from 'lucide-react';
import { useShell } from '@/components/AppShell';
import { Avatar, ConfirmDialog, Empty, Field, FormError, Modal, PageHead, Switch, useToast, SelectMenu } from '@/components/ui';
import { errorMessage, settingsApi, usersApi, type Member, type Role, type TeamInvite } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { relativeTime, today } from '@/lib/format';
import { EMPLOYEE_SCREENS, PARTNER_SCREENS, screensFor } from '@/lib/screens';

type Kind = 'EMPLOYEE' | 'PARTNER' | 'ADMIN';
const kindOf = (m: Member): Kind => (m.partner ? 'PARTNER' : m.role === 'ADMIN' ? 'ADMIN' : 'EMPLOYEE');
const KIND_LABEL: Record<Kind, string> = { EMPLOYEE: 'Funcionário', PARTNER: 'Sócio', ADMIN: 'Administrador' };

// Perfil, dados de sócio e telas liberadas (editar usuário e convite).
type Profile = { kind: Kind; since: string; sharePct: string; limit: boolean; picked: string[] };
const profileOf = (m?: { role: Role; partner?: { since: string; sharePct: number } | null; screens?: string[] | null } | null): Profile => ({
  kind: m ? (m.partner ? 'PARTNER' : m.role === 'ADMIN' ? 'ADMIN' : 'EMPLOYEE') : 'EMPLOYEE',
  since: m?.partner?.since ?? today(),
  sharePct: String(m?.partner?.sharePct ?? 50),
  limit: Boolean(m?.screens),
  picked: m?.screens ?? [],
});

// Valida e converte para o formato da API (erro = mensagem).
function profileInput(p: Profile, subscribersOn: boolean): { role: Role; screens: string[] | null; partner: { since: string; sharePct: number } | null } | string {
  const valid = screensFor(p.kind === 'PARTNER' ? PARTNER_SCREENS : EMPLOYEE_SCREENS, subscribersOn).map((o) => o.key);
  const screens = p.kind === 'ADMIN' || !p.limit ? null : p.picked.filter((k) => valid.includes(k));
  if (screens && !screens.length) return 'Escolha pelo menos uma tela.';
  const pct = Number(p.sharePct);
  if (p.kind === 'PARTNER' && (!pct || pct < 1 || pct > 100)) return 'Informe a parte do sócio (1 a 100%).';
  return { role: p.kind === 'EMPLOYEE' ? 'EMPLOYEE' : 'ADMIN', screens, partner: p.kind === 'PARTNER' ? { since: p.since, sharePct: pct } : null };
}

function ProfileFields({ value, onChange, amOwner, subscribersOn }: { value: Profile; onChange: (p: Profile) => void; amOwner: boolean; subscribersOn: boolean }) {
  const set = (patch: Partial<Profile>) => onChange({ ...value, ...patch });
  const screenOptions = screensFor(value.kind === 'PARTNER' ? PARTNER_SCREENS : EMPLOYEE_SCREENS, subscribersOn);
  const toggle = (key: string) => set({ picked: value.picked.includes(key) ? value.picked.filter((k) => k !== key) : [...value.picked, key] });
  const kindOptions = (amOwner ? (['EMPLOYEE', 'PARTNER', 'ADMIN'] as Kind[]) : (['EMPLOYEE'] as Kind[])).map((k) => ({ value: k, label: KIND_LABEL[k] }));
  return (
    <>
      <Field label="Perfil" hint={!amOwner ? 'Sócio adiciona só funcionários.' : undefined}>
        <SelectMenu value={value.kind} disabled={!amOwner} onChange={(v) => set({ kind: v as Kind })} options={kindOptions} />
      </Field>
      {value.kind === 'PARTNER' && (
        <div className="grid-2">
          <Field label="Entrou em" hint="No Financeiro, ele vê o lucro só a partir deste dia.">
            <input className="input" type="date" required value={value.since} onChange={(e) => set({ since: e.target.value })} />
          </Field>
          <Field label="Parte do sócio (%)" hint="50 = metade do lucro e das despesas.">
            <input className="input" type="number" min={1} max={100} required value={value.sharePct} onChange={(e) => set({ sharePct: e.target.value })} />
          </Field>
        </div>
      )}
      {value.kind !== 'ADMIN' && (
        <div className="stack" style={{ gap: 10 }}>
          <Switch
            checked={value.limit}
            onChange={(on) => set({ limit: on, picked: on && !value.picked.length ? screenOptions.map((o) => o.key) : value.picked })}
            label="Escolher as telas que pode ver"
            description={value.limit ? 'Só as telas marcadas aparecem no menu.' : `Desligado: vê todas as telas de ${KIND_LABEL[value.kind].toLowerCase()}.`}
          />
          {value.limit && (
            <div className="row-wrap" style={{ gap: 6 }}>
              {screenOptions.map((o) => (
                <button key={o.key} type="button" className={`chip${value.picked.includes(o.key) ? ' on' : ''}`} onClick={() => toggle(o.key)} aria-pressed={value.picked.includes(o.key)}>
                  {value.picked.includes(o.key) && <Check size={13} />}{o.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

const PROFILE_HELP = (
  <div className="phone-preview">
    <strong style={{ fontSize: 13 }}>O que cada perfil pode fazer</strong>
    <small><b>Funcionário:</b> as telas do dia a dia (agenda ou assinaturas, clientes, conversas...), conforme liberado.</small>
    <small><b>Sócio:</b> administra junto, nas telas liberadas. Adiciona só funcionários e não mexe no administrador principal nem em outros sócios. No Financeiro, vê o lucro a partir da entrada.</small>
    <small><b>Administrador:</b> acesso total, inclusive sócios, equipe e a assinatura da Sysora.</small>
  </div>
);

const inviteUrl = (code: string) => (typeof window !== 'undefined' ? `${window.location.origin}/cadastro?codigo=${code}` : '');

// Convite: configura o perfil e gera o link; a pessoa completa o cadastro e entra direto.
function InviteModal({ amOwner, subscribersOn, onClose, onCreated, onCopy }: {
  amOwner: boolean; subscribersOn: boolean; onClose: () => void; onCreated: () => void; onCopy: (text: string, label: string) => void;
}) {
  const [profile, setProfile] = useState<Profile>(profileOf(null));
  const [created, setCreated] = useState<TeamInvite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const input = profileInput(profile, subscribersOn);
    if (typeof input === 'string') { setError(input); return; }
    setBusy(true);
    try {
      setCreated(await usersApi.createInvite({ ...input, partner: input.partner ?? undefined }));
      onCreated();
    } catch (err) { setError(errorMessage(err)); }
    setBusy(false);
  }

  if (created) {
    const link = inviteUrl(created.code);
    return (
      <Modal
        title="Convite criado"
        description="Mande o link para a pessoa. Ela completa o cadastro (nome, e-mail e senha) e já entra na equipe com o perfil que você configurou. Vale por 7 dias e só uma vez."
        onClose={onClose}
        footer={<button type="button" className="btn btn-primary" onClick={onClose}>Pronto</button>}
      >
        <div className="stack">
          <Field label="Link do convite">
            <div className="row" style={{ gap: 8 }}>
              <input className="input" readOnly value={link} onFocus={(e) => e.target.select()} />
              <button type="button" className="btn btn-outline" onClick={() => onCopy(link, 'Link')}><Copy size={15} />Copiar</button>
            </div>
          </Field>
          <Field label="Ou o código de acesso" hint='Em "Criar conta", ela escolhe "Sou da equipe" e digita o código.'>
            <span className="invite-code">
              {created.code}
              <button type="button" className="icon-btn" onClick={() => onCopy(created.code, 'Código')} aria-label="Copiar código"><Copy size={16} /></button>
            </span>
          </Field>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title="Convidar pessoa"
      description="Configure o perfil e gere o link. A própria pessoa completa o cadastro dela."
      onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button type="submit" form="invite-form" className="btn btn-primary" disabled={busy}>{busy && <span className="spinner" />}<Link2 size={15} />Gerar link</button>
      </>}
    >
      <form id="invite-form" className="stack" onSubmit={submit}>
        <FormError message={error} />
        <ProfileFields value={profile} onChange={setProfile} amOwner={amOwner} subscribersOn={subscribersOn} />
        {PROFILE_HELP}
      </form>
    </Modal>
  );
}

// Editar alguém da equipe: só o perfil (o nome, o telefone e a senha a própria
// pessoa cuida em Minha conta). O sócio edita só funcionários.
function MemberModal({ member, amOwner, subscribersOn, onClose, onSaved }: {
  member: Member; amOwner: boolean; subscribersOn: boolean; onClose: () => void; onSaved: () => void;
}) {
  const [profile, setProfile] = useState<Profile>(profileOf(member));
  const [active, setActive] = useState(member.active);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const input = profileInput(profile, subscribersOn);
    if (typeof input === 'string') { setError(input); return; }
    setBusy(true);
    try {
      await usersApi.update(member.membershipId, {
        role: input.role,
        screens: input.screens,
        active,
        // Só o dono mexe em sócio: vira sócio, troca a parte ou deixa de ser.
        ...(amOwner ? { partner: input.partner ?? (member.partner ? null : undefined) } : {}),
      });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Perfil de ${member.name}`}
      description={member.email}
      onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button type="submit" form="member-form" className="btn btn-primary" disabled={busy}>{busy && <span className="spinner" />}Salvar</button>
      </>}
    >
      <form id="member-form" className="stack" onSubmit={submit}>
        <FormError message={error} />
        <ProfileFields value={profile} onChange={setProfile} amOwner={amOwner} subscribersOn={subscribersOn} />
        <Switch checked={active} onChange={setActive} label="Acesso ativo" description="Desligado: a pessoa não consegue entrar nesta empresa." />
        {PROFILE_HELP}
      </form>
    </Modal>
  );
}

export default function EquipePage() {
  const { user, subscription } = useAuth();
  const { refreshBadges } = useShell();
  const toast = useToast();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [pending, setPending] = useState<Member[]>([]);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [editing, setEditing] = useState<Member | null>(null);
  const [inviting, setInviting] = useState(false);
  const [invites, setInvites] = useState<TeamInvite[]>([]);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  // Admin principal? O sócio só mexe em funcionários (e em si mesmo: nome e senha).
  const [amOwner, setAmOwner] = useState(false);
  const [subscribersOn, setSubscribersOn] = useState(false);
  // O plano libera o administrador + maxEmployees funcionários.
  const maxEmployees = subscription?.maxEmployees ?? null;

  const load = useCallback(() => {
    usersApi.list().then(setMembers).catch((err) => toast(errorMessage(err), true));
    usersApi.pending().then(setPending).catch(() => {});
    usersApi.invites().then(setInvites).catch(() => {});
  }, [toast]);

  async function cancelInvite(invite: TeamInvite) {
    try {
      await usersApi.cancelInvite(invite.id);
      toast('Convite cancelado. O link deixou de funcionar.');
      load();
    } catch (err) { toast(errorMessage(err), true); }
  }
  useEffect(() => {
    load();
    settingsApi.get().then((r) => { setInviteCode(r.company.inviteCode); setSubscribersOn(Boolean(r.settings.clientSubscriptionsEnabled)); }).catch(() => {});
    usersApi.access().then((a) => setAmOwner(a.owner)).catch(() => {});
  }, [load]);
  const canManage = (m: Member) => amOwner || kindOf(m) === 'EMPLOYEE';

  const inviteLink = inviteCode && typeof window !== 'undefined' ? `${window.location.origin}/cadastro?codigo=${inviteCode}` : '';

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${label} copiado.`);
    } catch {
      toast('Não foi possível copiar. Selecione e copie manualmente.', true);
    }
  }

  async function regenerate() {
    try {
      setInviteCode(await settingsApi.regenerateInviteCode());
      toast('Novo código gerado. O anterior deixou de funcionar.');
    } catch (err) {
      toast(errorMessage(err), true);
    } finally {
      setRegenerating(false);
    }
  }

  async function decide(member: Member, approve: boolean, role: Role = 'EMPLOYEE') {
    try {
      if (approve) await usersApi.approve(member.membershipId, role);
      else await usersApi.reject(member.membershipId);
      toast(approve ? `${member.name} agora faz parte da equipe.` : 'Pedido recusado.');
      load();
      refreshBadges();
    } catch (err) {
      toast(errorMessage(err), true);
    }
  }

  async function remove() {
    if (!removing) return;
    try {
      await usersApi.remove(removing.membershipId);
      toast('Usuário removido da equipe.');
      setRemoving(null);
      load();
    } catch (err) {
      toast(errorMessage(err), true);
    }
  }

  const activeCount = members?.filter((m) => m.active).length ?? 0;
  // Funcionários ocupando vaga: todos os ativos menos o administrador (dono).
  const employeeCount = Math.max(0, activeCount - 1);
  const full = maxEmployees !== null && employeeCount >= maxEmployees;

  return (
    <>
      <PageHead
        eyebrow="Equipe"
        title="Usuários da empresa"
        text={maxEmployees !== null
          ? `${employeeCount} de ${maxEmployees} funcionários no plano ${subscription?.planName} (o administrador não conta).${full && subscription?.plan === 'INICIAL' ? ' No Avançado são até 5.' : ''}`
          : 'Administradores e funcionários com acesso ao sistema.'}
        actions={<button type="button" className="btn btn-primary" onClick={() => setInviting(true)} disabled={full} title={full ? 'Limite de funcionários do plano atingido' : undefined}><Plus size={16} />Convidar pessoa</button>}
      />

      {inviteCode && (
        <div className="card card-pad row-wrap" style={{ gap: 20, marginBottom: 20 }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <h3>Convide sua equipe</h3>
            <p className="muted" style={{ marginTop: 4, fontSize: 13 }}>Quem se cadastra com este código aparece aqui para você aprovar. Você também pode enviar o link direto.</p>
          </div>
          <span className="invite-code">
            {inviteCode}
            <button type="button" className="icon-btn" onClick={() => copy(inviteCode, 'Código')} aria-label="Copiar código"><Copy size={16} /></button>
          </span>
          <div className="row">
            <button type="button" className="btn btn-sm btn-outline" onClick={() => copy(inviteLink, 'Link')}><Link2 size={15} />Copiar link</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRegenerating(true)}><RefreshCw size={15} />Gerar outro</button>
          </div>
        </div>
      )}

      {invites.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="card-head"><div><h2>Convites enviados</h2><p>Aguardando a pessoa completar o cadastro pelo link</p></div></div>
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="table">
              <tbody>
                {invites.map((i) => {
                  const kind: Kind = i.partner ? 'PARTNER' : i.role === 'ADMIN' ? 'ADMIN' : 'EMPLOYEE';
                  return (
                    <tr key={i.id}>
                      <td>
                        <strong>{i.label || 'Convite'}</strong>
                        <small className="muted" style={{ display: 'block' }}>
                          {KIND_LABEL[kind]}{i.partner ? ` · ${i.partner.sharePct}%` : ''}{i.screens ? ` · ${i.screens.length} ${i.screens.length === 1 ? 'tela' : 'telas'}` : ''} · código <span className="mono">{i.code}</span>
                        </small>
                      </td>
                      <td className="hide-mobile muted">vence {relativeTime(i.expiresAt)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button type="button" className="btn btn-sm btn-outline" onClick={() => copy(inviteUrl(i.code), 'Link')}><Copy size={14} />Copiar link</button>
                        {(amOwner || kind === 'EMPLOYEE') && <button type="button" className="icon-btn" style={{ marginLeft: 6 }} onClick={() => cancelInvite(i)} aria-label="Cancelar convite"><Trash2 size={16} /></button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {pending.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="card-head"><div><h2>Pedidos de acesso</h2><p>Pessoas que se cadastraram com o código da empresa</p></div></div>
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="table">
              <tbody>
                {pending.map((p) => (
                  <tr key={p.membershipId}>
                    <td><div className="person"><Avatar name={p.name} src={p.avatarUrl} /><div style={{ minWidth: 0 }}><strong>{p.name}</strong><small>{p.email}{p.phone ? ` · ${p.phone}` : ''}</small></div></div></td>
                    <td className="hide-mobile muted">pedido {relativeTime(p.createdAt)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => decide(p, false)}><X size={15} />Recusar</button>
                      {amOwner && <button type="button" className="btn btn-sm btn-outline" onClick={() => decide(p, true, 'ADMIN')}>Aprovar como admin</button>}
                      <button type="button" className="btn btn-sm btn-primary" style={{ marginLeft: 6 }} onClick={() => decide(p, true)}><Check size={15} />Aprovar</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card">
        {members === null ? (
          <div className="loading-screen" style={{ minHeight: 200 }}><span className="spinner" /></div>
        ) : !members.length ? (
          <Empty icon={<UserCog size={22} />} title="Nenhum usuário" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Usuário</th><th>Perfil</th><th className="hide-mobile">Telefone</th><th>Acesso</th><th /></tr></thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.membershipId}>
                    <td><div className="person"><Avatar name={m.name} src={m.avatarUrl} inverse={m.role === 'ADMIN'} /><div style={{ minWidth: 0 }}><strong>{m.name}{m.id === user?.id && <small style={{ display: 'inline', marginLeft: 6 }}>(você)</small>}</strong><small>{m.email}</small></div></div></td>
                    <td>
                      <span className={`badge ${m.role === 'ADMIN' ? 'solid' : ''}`}>
                        {m.partner ? <Handshake size={12} /> : m.role === 'ADMIN' ? <ShieldCheck size={12} /> : null}{KIND_LABEL[kindOf(m)]}{m.partner ? ` · ${m.partner.sharePct}%` : ''}
                      </span>
                      {m.screens && <small className="muted" style={{ display: 'block', marginTop: 4 }}>{m.screens.length} {m.screens.length === 1 ? 'tela liberada' : 'telas liberadas'}</small>}
                    </td>
                    <td className="hide-mobile muted">{m.phone || '—'}</td>
                    <td><span className={`badge ${m.active ? 'soft' : 'strike'}`}>{m.active ? 'Ativo' : 'Inativo'}</span></td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {canManage(m) && m.id !== user?.id && <button type="button" className="icon-btn" onClick={() => setEditing(m)} aria-label="Editar"><Pencil size={16} /></button>}
                      {m.id !== user?.id && canManage(m) && <button type="button" className="icon-btn" onClick={() => setRemoving(m)} aria-label="Remover"><Trash2 size={16} /></button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="hint" style={{ marginTop: 14 }}><KeyRound size={13} style={{ verticalAlign: -2 }} /> Nome, telefone e senha cada pessoa cuida em Minha conta (ou pelo “Esqueci minha senha” na tela de login).</p>

      {inviting && (
        <InviteModal amOwner={amOwner} subscribersOn={subscribersOn} onClose={() => setInviting(false)} onCreated={load} onCopy={copy} />
      )}
      {editing && (
        <MemberModal
          member={editing}
          amOwner={amOwner}
          subscribersOn={subscribersOn}
          onClose={() => setEditing(null)}
          onSaved={() => { toast('Usuário atualizado.'); setEditing(null); load(); }}
        />
      )}
      {regenerating && (
        <ConfirmDialog
          title="Gerar um novo código?"
          message="O código atual deixa de funcionar. Use isso se ele foi compartilhado com quem não devia. Pedidos já enviados continuam aqui."
          confirmLabel="Gerar novo código"
          onConfirm={regenerate}
          onClose={() => setRegenerating(false)}
        />
      )}
      {removing && (
        <ConfirmDialog
          title="Remover da equipe?"
          message={`${removing.name} perde o acesso a esta empresa. Os agendamentos atribuídos a essa pessoa continuam na agenda.`}
          confirmLabel="Remover"
          danger
          onConfirm={remove}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  );
}
