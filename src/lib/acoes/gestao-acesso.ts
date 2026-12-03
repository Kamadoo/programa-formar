'use server';

/**
 * Primeiro acesso da gestão, passos seguintes: aplicativo autenticador (só contas em DUAS_ETAPAS) → senha → pronto.
 * O passo 1 (CPF ou CNPJ → código no e-mail) é a mesma tela do portal, /primeiro-acesso
 * (ações em portal-acesso.ts, apoio em src/lib/auth/primeiro-acesso-gestor.ts).
 * O usuário de login já existe desde o cadastro; o documento só serve para ativar a conta.
 */
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { falha, type Resultado } from '@/lib/acao';
import { auditar } from '@/lib/auditoria';
import { decifrarOuNulo, sha256 } from '@/lib/cripto';
import { gerarHashSenha, problemaSenha } from '@/lib/auth/senha';
import { bloqueadoAte, limparFalhas, registrarFalha } from '@/lib/auth/limite';
import {
  concluirSegundaEtapa,
  encerrarSessao,
  gestorParcial,
  marcarSegundaEtapaOk,
  segundaEtapaOkNestaSessao
} from '@/lib/auth/sessao';
import { conferirCodigo, gerarCodigosRecuperacao, normalizarRecuperacao } from '@/lib/auth/totp';

const MSG_BLOQUEIO = 'Muitas tentativas sem sucesso. Aguarde alguns minutos e tente de novo.';
export type ResultadoCodigosGestor = (NonNullable<Resultado> & { codigos?: string[] }) | null;

async function salvarCodigosRecuperacao(gestorId: string) {
  const codigos = gerarCodigosRecuperacao();
  const d = await db();
  await d.transaction(async tx => {
    await tx.delete(s.codigoRecuperacao).where(eq(s.codigoRecuperacao.gestorId, gestorId));
    await tx
      .insert(s.codigoRecuperacao)
      .values(codigos.map(c => ({ gestorId, hash: sha256(normalizarRecuperacao(c)) })));
  });
  return codigos;
}

/** Sessão do primeiro acesso: passou pelo código do e-mail e ainda não criou a senha. */
async function emPrimeiroAcesso() {
  const g = await gestorParcial();
  if (!g) redirect('/primeiro-acesso');
  if (g.cadastroConcluido) redirect('/gestao/verificacao');
  return g;
}

/* ----------------------------- passo 2 ------------------------------ */

export async function ativarAutenticadorPrimeiroAcesso(
  _: ResultadoCodigosGestor,
  form: FormData
): Promise<ResultadoCodigosGestor> {
  const g = await emPrimeiroAcesso();
  if (g.totpAtivo || !g.duasEtapas) redirect('/gestao/primeiro-acesso/senha');
  const chave = 'mfa:' + g.id;
  if (await bloqueadoAte(chave)) return falha(MSG_BLOQUEIO);
  const d = await db();
  const [row] = await d
    .select({ pendente: s.gestor.totpPendente })
    .from(s.gestor)
    .where(eq(s.gestor.id, g.id))
    .limit(1);
  if (!row?.pendente) return falha('Recarregue a página e leia o QR code de novo.');
  const segredo = decifrarOuNulo(row.pendente, 'totp pendente gestor');
  if (!segredo) {
    await d.update(s.gestor).set({ totpPendente: null }).where(eq(s.gestor.id, g.id));
    return falha('Recarregue a página e leia o novo QR code.');
  }
  const passo = conferirCodigo(segredo, String(form.get('codigo') ?? ''), null);
  if (passo === null) {
    await registrarFalha(chave);
    return falha('Código incorreto. Confira se o relógio do celular está certo e use o código atual do aplicativo.');
  }
  await limparFalhas(chave);
  await d
    .update(s.gestor)
    .set({ totpSegredo: row.pendente, totpPendente: null, totpAtivadoEm: new Date(), totpUltimoPasso: passo })
    .where(eq(s.gestor.id, g.id));
  const codigos = await salvarCodigosRecuperacao(g.id);
  await marcarSegundaEtapaOk('gestor');
  await auditar({ atorTipo: 'gestor', atorId: g.id, acao: 'ativar_2fa', entidade: 'gestor', entidadeId: g.id });
  return { ok: true, mensagem: 'Aplicativo autenticador ativado.', t: Date.now(), codigos };
}

/** Depois de guardar os códigos de recuperação: segue para criar a senha. */
export async function concluirAutenticadorPrimeiroAcesso() {
  const g = await emPrimeiroAcesso();
  redirect(g.totpAtivo || !g.duasEtapas ? '/gestao/primeiro-acesso/senha' : '/gestao/primeiro-acesso/autenticador');
}

export async function cancelarPrimeiroAcessoGestor() {
  await encerrarSessao('gestor');
  redirect('/entrar');
}

/* ----------------------------- passo 3 ------------------------------ */

export async function definirSenhaPrimeiroAcessoGestor(_: Resultado, form: FormData): Promise<Resultado> {
  const g = await emPrimeiroAcesso();
  if (g.duasEtapas && (!g.totpAtivo || !(await segundaEtapaOkNestaSessao('gestor'))))
    redirect('/gestao/primeiro-acesso/autenticador');
  const senha = String(form.get('senha') ?? '');
  const problema = problemaSenha(senha);
  if (problema) return falha(problema, { senha: problema });
  if (senha !== String(form.get('confirmacao') ?? ''))
    return falha('As senhas não são iguais.', { confirmacao: 'As senhas não são iguais.' });
  const agora = new Date();
  const d = await db();
  await d
    .update(s.gestor)
    .set({
      senhaHash: await gerarHashSenha(senha),
      senhaAlteradaEm: agora,
      primeiroAcessoEm: agora,
      ultimoLoginEm: agora
    })
    .where(eq(s.gestor.id, g.id));
  await auditar({
    atorTipo: 'gestor',
    atorId: g.id,
    acao: 'primeiro_acesso_concluido',
    entidade: 'gestor',
    entidadeId: g.id
  });
  await concluirSegundaEtapa(g.id, 'gestor');
  redirect('/gestao/primeiro-acesso/pronto');
}
