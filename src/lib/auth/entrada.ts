import 'server-only';
import { redirect } from 'next/navigation';
import { and, eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { falha, type Resultado } from '@/lib/acao';
import { auditar } from '@/lib/auditoria';
import { conferirSenha } from '@/lib/auth/senha';
import { bloqueadoAte, limparFalhas, registrarFalha, tempoMinimo } from '@/lib/auth/limite';
import { gestorUsaDuasEtapas } from '@/lib/auth/duas-etapas';
import { encerrarSessao, iniciarSessao } from '@/lib/auth/sessao';
import { usuarioValido } from '@/lib/dominio/regras';

const MSG_BLOQUEIO = 'Muitas tentativas sem sucesso. Aguarde alguns minutos e tente de novo.';
const MSG_NAO_CONFERE = 'Usuário ou senha não conferem. Confira e tente de novo.';

/**
 * Login único (gestão e portal do servidor): usuário + senha.
 * O usuário é procurado nas duas áreas. Só as contas da gestão em DUAS_ETAPAS seguem para o
 * código do aplicativo; as demais (e todo o portal) entram direto.
 * As duas senhas são sempre conferidas, para o tempo de resposta não revelar onde a conta existe.
 * Fica fora de um arquivo 'use server' de propósito: só a ação `entrar` é chamável pelo navegador.
 */
export async function entrarComUsuario(form: FormData): Promise<Resultado> {
  const usuario = String(form.get('usuario') ?? '')
    .trim()
    .toLowerCase()
    .slice(0, 40);
  const senha = String(form.get('senha') ?? '').slice(0, 200);
  if (!usuario || !senha) return falha('Informe o usuário e a senha.');
  const chave = 'login:' + usuario;
  if (await bloqueadoAte(chave)) return falha(MSG_BLOQUEIO);

  const achado = await tempoMinimo(700, async () => {
    const valido = usuarioValido(usuario);
    const d = await db();
    const [g] = valido ? await d.select().from(s.gestor).where(eq(s.gestor.usuario, usuario)).limit(1) : [];
    const [sv] = valido
      ? await d
          .select({ sv: s.servidor, conta: s.usuarioPortal })
          .from(s.usuarioPortal)
          .innerJoin(s.servidor, eq(s.servidor.id, s.usuarioPortal.servidorId))
          .where(and(eq(s.usuarioPortal.usuario, usuario), eq(s.servidor.ativo, true)))
          .limit(1)
      : [];
    const okGestor = await conferirSenha(g?.ativo ? g.senhaHash : null, senha);
    const okServidor = await conferirSenha(sv?.conta.senhaHash, senha);
    if (okGestor && g) return { tipo: 'gestor' as const, g };
    if (okServidor && sv) return { tipo: 'servidor' as const, ...sv };
    return null;
  });
  if (!achado) {
    await registrarFalha(chave);
    return falha(MSG_NAO_CONFERE);
  }
  await limparFalhas(chave);
  const lembrar = form.get('lembrar') === 'sim';

  if (achado.tipo === 'gestor') {
    const g = achado.g;
    // Conta de demonstração: entra direto (sem a segunda etapa), só enquanto estiver no prazo.
    if (g.testeAte) {
      if (g.testeAte.getTime() < Date.now()) return falha('Esta conta de teste venceu.');
      await iniciarSessao('gestor', g.id, 'completa', lembrar);
      await auditar({ atorTipo: 'gestor', atorId: g.id, acao: 'login_conta_teste', entidade: 'sessao' });
      redirect('/gestao');
    }
    if (!gestorUsaDuasEtapas(g)) {
      if (!g.primeiroAcessoEm) return falha('Conclua o primeiro acesso para entrar.');
      await encerrarSessao('gestor');
      await (await db()).update(s.gestor).set({ ultimoLoginEm: new Date() }).where(eq(s.gestor.id, g.id));
      await iniciarSessao('gestor', g.id, 'completa', lembrar);
      await auditar({ atorTipo: 'gestor', atorId: g.id, acao: 'login', entidade: 'sessao' });
      redirect('/gestao');
    }
    // Senha correta = só a primeira etapa. O acesso só libera depois do código do aplicativo.
    await iniciarSessao('gestor', g.id, 'senha', lembrar);
    await auditar({ atorTipo: 'gestor', atorId: g.id, acao: 'senha_ok', entidade: 'sessao' });
    redirect('/gestao/verificacao');
  }

  const { sv, conta } = achado;
  if (sv.testeAte && sv.testeAte.getTime() < Date.now()) return falha('Esta conta de teste venceu.');
  const d = await db();
  // Conta de demonstração: entra direto, sem o aplicativo (só enquanto estiver no prazo).
  if (sv.testeAte) {
    await d.update(s.usuarioPortal).set({ ultimoLoginEm: new Date() }).where(eq(s.usuarioPortal.servidorId, sv.id));
    await iniciarSessao('servidor', sv.id, 'completa', lembrar);
    await auditar({ atorTipo: 'servidor', atorId: sv.id, acao: 'login_conta_teste', entidade: 'sessao' });
    redirect('/portal');
  }
  if (!conta.primeiroAcessoEm) return falha('Conclua o primeiro acesso para entrar.');
  // Portal do servidor: usuário e senha bastam (o site só abre na rede interna).
  await encerrarSessao('servidor');
  await d.update(s.usuarioPortal).set({ ultimoLoginEm: new Date() }).where(eq(s.usuarioPortal.servidorId, sv.id));
  await iniciarSessao('servidor', sv.id, 'completa', lembrar);
  await auditar({ atorTipo: 'servidor', atorId: sv.id, acao: 'login', entidade: 'sessao' });
  redirect('/portal');
}
