import 'server-only';
/**
 * Passo 1 do primeiro acesso das contas da gestão (código no e-mail).
 * A tela é a mesma do portal (/primeiro-acesso): as ações de lá chamam estas funções
 * quando o CPF/CNPJ digitado é de uma conta da gestão. Os passos seguintes ficam em
 * src/lib/acoes/gestao-acesso.ts (/gestao/primeiro-acesso/...).
 */
import { randomInt } from 'node:crypto';
import { redirect } from 'next/navigation';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { auditar } from '@/lib/auditoria';
import { decifrarOuNulo, hashCpf, hashDocumento, sha256 } from '@/lib/cripto';
import { enfileirarCodigo } from '@/lib/email';
import { documentoValido, tipoDocumento } from '@/lib/dominio/regras';
import { gestorUsaDuasEtapas } from '@/lib/auth/duas-etapas';
import { encerrarSessao, encerrarTodasSessoes, iniciarSessao } from '@/lib/auth/sessao';

const CODIGO_MIN = 10;
const hashCodigo = (gestorId: string, codigo: string) => sha256(`gestor:${gestorId}:${codigo}`);
const testeVencido = (ate: Date | null) => Boolean(ate && ate.getTime() < Date.now());

/** Conta ativa da gestão com esse CPF/CNPJ (o tipo sai do tamanho do que foi digitado). */
export async function gestorPorDocumento(documento: string) {
  const tipo = tipoDocumento(documento);
  if (!tipo || !documentoValido(tipo, documento)) return null;
  const d = await db();
  const [g] = await d
    .select()
    .from(s.gestor)
    .where(and(eq(s.gestor.documentoHash, hashDocumento(tipo, documento)), eq(s.gestor.ativo, true)))
    .limit(1);
  return g ?? null;
}

/** Conta da gestão que ainda espera o primeiro acesso (quem já concluiu usa o login normal). */
export async function gestorAguardandoPrimeiroAcesso(documento: string) {
  const g = await gestorPorDocumento(documento);
  return g && !g.primeiroAcessoEm && !testeVencido(g.testeAte) ? g : null;
}

export async function enviarCodigoPrimeiroAcessoGestor(g: { id: string; nome: string; email: string }) {
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const d = await db();
  await d.transaction(async tx => {
    await tx
      .update(s.tokenGestor)
      .set({ usadoEm: new Date() })
      .where(and(eq(s.tokenGestor.gestorId, g.id), eq(s.tokenGestor.tipo, 'codigo'), isNull(s.tokenGestor.usadoEm)));
    await tx.insert(s.tokenGestor).values({
      tokenHash: hashCodigo(g.id, codigo),
      gestorId: g.id,
      tipo: 'codigo',
      expiraEm: new Date(Date.now() + CODIGO_MIN * 60_000)
    });
    await enfileirarCodigo(g.email, g.nome, codigo, 'primeiro_acesso', CODIGO_MIN, tx, 'gestao');
    await auditar(
      {
        atorTipo: 'gestor',
        atorId: g.id,
        acao: 'solicitar_codigo',
        entidade: 'gestor',
        entidadeId: g.id,
        detalhes: { finalidade: 'primeiro_acesso' }
      },
      tx
    );
  });
}

export async function consumirCodigoPrimeiroAcessoGestor(gestorId: string, codigo: string): Promise<boolean> {
  if (codigo.length !== 6) return false;
  const d = await db();
  const usados = await d
    .update(s.tokenGestor)
    .set({ usadoEm: new Date() })
    .where(
      and(
        eq(s.tokenGestor.tokenHash, hashCodigo(gestorId, codigo)),
        eq(s.tokenGestor.tipo, 'codigo'),
        isNull(s.tokenGestor.usadoEm),
        gt(s.tokenGestor.expiraEm, new Date())
      )
    )
    .returning({ h: s.tokenGestor.tokenHash });
  return usados.length > 0;
}

/** Código do e-mail conferido: recomeça o cadastro do zero e segue para o autenticador (se a conta usar) ou para a senha. */
export async function iniciarPrimeiroAcessoGestor(gestorId: string): Promise<never> {
  const d = await db();
  await d
    .update(s.gestor)
    .set({ totpSegredo: null, totpPendente: null, totpAtivadoEm: null, totpUltimoPasso: null })
    .where(eq(s.gestor.id, gestorId));
  await d.delete(s.codigoRecuperacao).where(eq(s.codigoRecuperacao.gestorId, gestorId));
  const [g] = await d
    .select({ usuario: s.gestor.usuario, perfil: s.gestor.perfil })
    .from(s.gestor)
    .where(eq(s.gestor.id, gestorId))
    .limit(1);
  await encerrarTodasSessoes('gestor', gestorId);
  await encerrarSessao('gestor');
  await iniciarSessao('gestor', gestorId, 'senha');
  await auditar({
    atorTipo: 'gestor',
    atorId: gestorId,
    acao: 'primeiro_acesso_codigo_ok',
    entidade: 'gestor',
    entidadeId: gestorId
  });
  redirect(g && gestorUsaDuasEtapas(g) ? '/gestao/primeiro-acesso/autenticador' : '/gestao/primeiro-acesso/senha');
}

/* ---------------- Esqueci minha senha (contas da gestão) ---------------- */

const hashCodigoSenha = (gestorId: string, codigo: string) => sha256(`gestor-senha:${gestorId}:${codigo}`);

/** Conta ativa da gestão, já com o primeiro acesso concluído, com esse usuário. */
export async function gestorAtivoPorUsuario(usuario: string) {
  const d = await db();
  const [g] = await d
    .select()
    .from(s.gestor)
    .where(and(eq(s.gestor.usuario, usuario), eq(s.gestor.ativo, true)))
    .limit(1);
  return g && g.primeiroAcessoEm && !g.testeAte ? g : null;
}

/** Código de 6 dígitos (10 min) para criar uma nova senha; invalida os anteriores. */
export async function enviarCodigoSenhaGestor(g: { id: string; nome: string; email: string }) {
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const d = await db();
  await d.transaction(async tx => {
    await tx
      .update(s.tokenGestor)
      .set({ usadoEm: new Date() })
      .where(and(eq(s.tokenGestor.gestorId, g.id), eq(s.tokenGestor.tipo, 'senha'), isNull(s.tokenGestor.usadoEm)));
    await tx.insert(s.tokenGestor).values({
      tokenHash: hashCodigoSenha(g.id, codigo),
      gestorId: g.id,
      tipo: 'senha',
      expiraEm: new Date(Date.now() + CODIGO_MIN * 60_000)
    });
    await enfileirarCodigo(g.email, g.nome, codigo, 'redefinir_senha', CODIGO_MIN, tx, 'gestao');
    await auditar(
      {
        atorTipo: 'gestor',
        atorId: g.id,
        acao: 'solicitar_codigo',
        entidade: 'gestor',
        entidadeId: g.id,
        detalhes: { finalidade: 'redefinir_senha' }
      },
      tx
    );
  });
}

export async function consumirCodigoSenhaGestor(gestorId: string, codigo: string): Promise<boolean> {
  if (codigo.length !== 6) return false;
  const d = await db();
  const usados = await d
    .update(s.tokenGestor)
    .set({ usadoEm: new Date() })
    .where(
      and(
        eq(s.tokenGestor.tokenHash, hashCodigoSenha(gestorId, codigo)),
        eq(s.tokenGestor.tipo, 'senha'),
        isNull(s.tokenGestor.usadoEm),
        gt(s.tokenGestor.expiraEm, new Date())
      )
    )
    .returning({ h: s.tokenGestor.tokenHash });
  return usados.length > 0;
}

/* -------- mesma pessoa nas duas áreas (aviso na tela final do primeiro acesso) -------- */

/** O servidor também tem conta da gestão, com o mesmo CPF, ainda sem o primeiro acesso? */
export async function gestaoAguardandoDoServidor(servidorId: string): Promise<boolean> {
  const d = await db();
  const [sv] = await d
    .select({ cpf: s.servidor.cpfCifrado })
    .from(s.servidor)
    .where(eq(s.servidor.id, servidorId))
    .limit(1);
  const cpf = sv?.cpf ? decifrarOuNulo(sv.cpf, 'cpf servidor') : null;
  return Boolean(cpf && (await gestorAguardandoPrimeiroAcesso(cpf)));
}

/** A conta da gestão (cadastrada com CPF) também tem conta no portal ainda sem o primeiro acesso? */
export async function portalAguardandoDoGestor(gestorId: string): Promise<boolean> {
  const d = await db();
  const [g] = await d
    .select({ tipo: s.gestor.documentoTipo, doc: s.gestor.documentoCifrado })
    .from(s.gestor)
    .where(eq(s.gestor.id, gestorId))
    .limit(1);
  const cpf = g?.tipo === 'cpf' && g.doc ? decifrarOuNulo(g.doc, 'documento gestor') : null;
  if (!cpf) return false;
  const [r] = await d
    .select({ id: s.servidor.id })
    .from(s.servidor)
    .innerJoin(s.usuarioPortal, eq(s.usuarioPortal.servidorId, s.servidor.id))
    .where(
      and(eq(s.servidor.cpfHash, hashCpf(cpf)), eq(s.servidor.ativo, true), isNull(s.usuarioPortal.primeiroAcessoEm))
    )
    .limit(1);
  return Boolean(r);
}
