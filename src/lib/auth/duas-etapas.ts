import 'server-only';

/**
 * Quem usa o aplicativo autenticador (segunda etapa) no login.
 *
 * Com o site restrito à rede interna (Cloudflare Access), a segunda
 * etapa ficou só para as contas da gestão listadas em DUAS_ETAPAS (usuários separados por
 * vírgula, ex.: "responsavel.gestao"). As demais contas da gestão e todo o portal do servidor
 * entram com usuário e senha.
 *
 * Sem DUAS_ETAPAS definida, vale o padrão seguro: todo administrador usa o aplicativo.
 * DUAS_ETAPAS vazia ("") desliga para todos.
 */
export function gestorUsaDuasEtapas(g: { usuario: string; perfil: string }): boolean {
  const lista = process.env.DUAS_ETAPAS;
  if (lista === undefined) return g.perfil === 'admin';
  return lista
    .split(',')
    .map(u => u.trim().toLowerCase())
    .filter(Boolean)
    .includes(g.usuario.toLowerCase());
}
