// Telas que o admin principal (ou o sócio, para os funcionários) libera para
// cada pessoa da equipe. A chave é a rota sem a barra (ex.: "clientes").
// screens nulo = todas as telas do perfil.

export type Screen = { key: string; label: string };

// Telas de funcionário (menu Principal). Agenda e Assinaturas: a empresa usa uma ou outra.
export const EMPLOYEE_SCREENS: Screen[] = [
  { key: 'painel', label: 'Painel' },
  { key: 'agenda', label: 'Agenda' },
  { key: 'assinantes', label: 'Assinaturas' },
  { key: 'clientes', label: 'Clientes' },
  { key: 'conversas', label: 'Conversas' },
  { key: 'funil', label: 'Funil de vendas' },
  { key: 'atendimento', label: 'Atendimento' },
  { key: 'servicos', label: 'Catálogo' },
];

// Sócio: as de funcionário + gestão (a assinatura da Sysora fica só com o dono).
export const PARTNER_SCREENS: Screen[] = [
  ...EMPLOYEE_SCREENS,
  { key: 'financeiro', label: 'Financeiro' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'sora', label: 'Sora' },
  { key: 'equipe', label: 'Equipe' },
  { key: 'configuracoes', label: 'Configurações' },
];

// Esconde a tela que a empresa não usa (Agenda x Assinaturas, Financeiro).
export function screensFor(list: Screen[], subscribersOn: boolean): Screen[] {
  return list.filter((s) => (s.key === 'agenda' ? !subscribersOn : s.key === 'assinantes' || s.key === 'financeiro' ? subscribersOn : true));
}

export const screenKey = (href: string) => href.replace(/^\//, '').split('/')[0];
