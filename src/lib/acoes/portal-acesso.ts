'use server';

/**
 * Acesso do servidor ao portal (mesmo modelo do Oficineiro+):
 * - Primeiro acesso: CPF → código no e-mail institucional → senha → usuário gerado automaticamente.
 *   A mesma tela atende as contas da gestão (CPF ou CNPJ): se o documento for de uma conta da gestão
 *   aguardando o primeiro acesso, o código vai para ela (src/lib/auth/primeiro-acesso-gestor.ts).
 *   Quem tem as duas contas com o mesmo CPF ativa uma de cada vez: primeiro o portal, depois a gestão.
 * - Login: usuário + senha (sem aplicativo autenticador: o site só abre na rede interna).
 * - O CPF só é usado para ativar a conta e para lembrar o usuário; nunca para entrar.
 * - Esqueci minha senha: usuário → código no e-mail → nova senha. Vale para o portal e para a gestão (usuário .gestao).
 * As respostas dos pedidos de código são sempre iguais, para não revelar quem está cadastrado.
 */
import { randomInt } from 'node:crypto';
import { redirect } from 'next/navigation';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { falha, sucesso, type Resultado } from '@/lib/acao';
import { auditar } from '@/lib/auditoria';
import { hashCpf, hashDocumento, sha256 } from '@/lib/cripto';
import { avisarSenhaAlterada, enfileirarCodigo, enviarTexto, site } from '@/lib/email';
import { textoLembrarUsuario } from '@/lib/email-textos';
import {
  documentoValido,
  normalizarDocumento,
  somenteDigitos,
  tipoDocumento,
  usuarioCandidato,
  usuarioValido
} from '@/lib/dominio/regras';
import {
  consumirCodigoPrimeiroAcessoGestor,
  consumirCodigoSenhaGestor,
  enviarCodigoPrimeiroAcessoGestor,
  enviarCodigoSenhaGestor,
  gestorAtivoPorUsuario,
  gestorAguardandoPrimeiroAcesso,
  gestorPorDocumento,
  iniciarPrimeiroAcessoGestor
} from '@/lib/auth/primeiro-acesso-gestor';
import { gerarHashSenha, problemaSenha } from '@/lib/auth/senha';
import { bloqueadoAte, limparFalhas, registrarFalha, tempoMinimo } from '@/lib/auth/limite';
import {
  concluirSegundaEtapa,
  encerrarSessao,
  encerrarTodasSessoes,
  iniciarSessao,
  servidorParcial
} from '@/lib/auth/sessao';

const MSG_BLOQUEIO = 'Muitas tentativas sem sucesso. Aguarde alguns minutos e tente de novo.';
const CODIGO_MIN = 10;
const MSG_CODIGO_ENVIADO =
  'Se os dados estiverem cadastrados no Programa Formar, você receberá um código no e-mail da sua conta em instantes. Ele vale por 10 minutos.';
const MSG_DOCUMENTO = 'Digite o CPF (11 números) ou o CNPJ (14 caracteres) completo.';

type Finalidade = 'primeiro_acesso' | 'redefinir_senha';

/* ----------------------------- apoio ------------------------------ */

const hashCodigo = (servidorId: string, codigo: string) => sha256(`${servidorId}:${codigo}`);

async function contaPorCpf(cpf: string) {
  const d = await db();
  const [r] = await d
    .select({ sv: s.servidor, conta: s.usuarioPortal })
    .from(s.servidor)
    .innerJoin(s.usuarioPortal, eq(s.usuarioPortal.servidorId, s.servidor.id))
    .where(and(eq(s.servidor.cpfHash, hashCpf(cpf)), eq(s.servidor.ativo, true)))
    .limit(1);
  return r ?? null;
}

async function contaPorUsuario(usuario: string) {
  const d = await db();
  const [r] = await d
    .select({ sv: s.servidor, conta: s.usuarioPortal })
    .from(s.usuarioPortal)
    .innerJoin(s.servidor, eq(s.servidor.id, s.usuarioPortal.servidorId))
    .where(and(eq(s.usuarioPortal.usuario, usuario), eq(s.servidor.ativo, true)))
    .limit(1);
  return r ?? null;
}

const lerUsuario = (form: FormData) =>
  String(form.get('usuario') ?? '')
    .trim()
    .toLowerCase()
    .slice(0, 40);
const lerCpf = (form: FormData) => somenteDigitos(String(form.get('cpf') ?? '').slice(0, 20));
const lerDocumento = (form: FormData) => normalizarDocumento(String(form.get('documento') ?? '').slice(0, 24));
const lerCodigo = (form: FormData) => somenteDigitos(String(form.get('codigo') ?? '').slice(0, 12));
const testeVencido = (ate: Date | null) => Boolean(ate && ate.getTime() < Date.now());

/** Gera um código de 6 dígitos (10 min), invalida os anteriores da mesma finalidade e envia por e-mail. */
async function enviarCodigo(
  sv: { id: string; nomeCompleto: string; emailInstitucional: string },
  finalidade: Finalidade
) {
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const d = await db();
  await d.transaction(async tx => {
    await tx
      .update(s.tokenAcesso)
      .set({ usadoEm: new Date() })
      .where(
        and(
          eq(s.tokenAcesso.servidorId, sv.id),
          eq(s.tokenAcesso.finalidade, finalidade),
          isNull(s.tokenAcesso.usadoEm)
        )
      );
    await tx.insert(s.tokenAcesso).values({
      tokenHash: hashCodigo(sv.id, codigo),
      servidorId: sv.id,
      finalidade,
      expiraEm: new Date(Date.now() + CODIGO_MIN * 60_000)
    });
    await enfileirarCodigo(sv.emailInstitucional, sv.nomeCompleto, codigo, finalidade, CODIGO_MIN, tx);
    await auditar(
      {
        atorTipo: 'servidor',
        atorId: sv.id,
        acao: 'solicitar_codigo',
        entidade: 'usuario_portal',
        detalhes: { finalidade }
      },
      tx
    );
  });
}

/** Confere e consome o código do e-mail. Erros contam no bloqueio por servidor. */
async function consumirCodigo(servidorId: string, codigo: string, finalidade: Finalidade): Promise<boolean> {
  if (codigo.length !== 6) return false;
  const d = await db();
  const usados = await d
    .update(s.tokenAcesso)
    .set({ usadoEm: new Date() })
    .where(
      and(
        eq(s.tokenAcesso.tokenHash, hashCodigo(servidorId, codigo)),
        eq(s.tokenAcesso.finalidade, finalidade),
        isNull(s.tokenAcesso.usadoEm),
        gt(s.tokenAcesso.expiraEm, new Date())
      )
    )
    .returning({ h: s.tokenAcesso.tokenHash });
  return usados.length > 0;
}

/** Usuário automático: maria.silva, maria.silva2… (único). */
async function garantirUsuario(servidorId: string, nomeCompleto: string, atual: string | null): Promise<string> {
  if (atual) return atual;
  const d = await db();
  for (let n = 1; n < 1000; n++) {
    const candidato = usuarioCandidato(nomeCompleto, n);
    const [ja] = await d
      .select({ id: s.usuarioPortal.servidorId })
      .from(s.usuarioPortal)
      .where(eq(s.usuarioPortal.usuario, candidato))
      .limit(1);
    if (ja) continue;
    // O login é único para as duas áreas: o usuário também não pode existir na gestão.
    const [gestao] = await d.select({ id: s.gestor.id }).from(s.gestor).where(eq(s.gestor.usuario, candidato)).limit(1);
    if (gestao) continue;
    try {
      await d.update(s.usuarioPortal).set({ usuario: candidato }).where(eq(s.usuarioPortal.servidorId, servidorId));
      return candidato;
    } catch {
      // Outro cadastro pegou o mesmo nome ao mesmo tempo: tenta o próximo.
    }
  }
  throw new Error('Não foi possível gerar o usuário.');
}

/* -------------------------- primeiro acesso -------------------------- */

/** Servidor com esse CPF que ainda não concluiu o primeiro acesso. */
async function servidorAguardandoPrimeiroAcesso(cpf: string) {
  const r = await contaPorCpf(cpf);
  // Só quem foi vinculado a alguma formação tem conta; quem já concluiu o cadastro usa o login normal.
  return r && !r.conta.primeiroAcessoEm && !testeVencido(r.sv.testeAte) ? r : null;
}

/** Passo 1: CPF ou CNPJ → código no e-mail da conta (portal ou gestão). */
export async function pedirCodigoPrimeiroAcesso(_: Resultado, form: FormData): Promise<Resultado> {
  const documento = lerDocumento(form);
  const tipo = tipoDocumento(documento);
  if (!tipo) return falha(MSG_DOCUMENTO, { documento: MSG_DOCUMENTO });
  if (!documentoValido(tipo, documento)) {
    const m = tipo === 'cpf' ? 'CPF inválido. Confira os números.' : 'CNPJ inválido. Confira os caracteres.';
    return falha(m, { documento: m });
  }
  const chave = 'pedido:' + hashDocumento(tipo, documento);
  if (await bloqueadoAte(chave)) return falha(MSG_BLOQUEIO);
  // Conta como "falha" para limitar quantos e-mails podem ser pedidos em sequência.
  await registrarFalha(chave);
  await tempoMinimo(800, async () => {
    // Mesmo CPF nas duas áreas: ativa o portal primeiro; a tela final avisa da conta da gestão.
    const r = tipo === 'cpf' ? await servidorAguardandoPrimeiroAcesso(documento) : null;
    if (r) return enviarCodigo(r.sv, 'primeiro_acesso');
    const g = await gestorAguardandoPrimeiroAcesso(documento);
    if (g) await enviarCodigoPrimeiroAcessoGestor(g);
  });
  return sucesso(MSG_CODIGO_ENVIADO);
}

export async function confirmarPrimeiroAcesso(_: Resultado, form: FormData): Promise<Resultado> {
  const documento = lerDocumento(form);
  const codigo = lerCodigo(form);
  const tipo = tipoDocumento(documento);
  if (!tipo || codigo.length !== 6) return falha('Digite o código de 6 números que chegou no seu e-mail.');
  const chave = 'codigo:' + hashDocumento(tipo, documento);
  if (await bloqueadoAte(chave)) return falha(MSG_BLOQUEIO);
  // O código é de uma conta só (o hash leva o id dela): confere no portal e, se não for de lá, na gestão.
  const r = tipo === 'cpf' ? await servidorAguardandoPrimeiroAcesso(documento) : null;
  if (r && (await consumirCodigo(r.sv.id, codigo, 'primeiro_acesso'))) {
    await limparFalhas(chave);
    return iniciarPrimeiroAcessoServidor(r.sv.id, r.sv.nomeCompleto, r.conta.usuario);
  }
  const g = await gestorAguardandoPrimeiroAcesso(documento);
  if (g && (await consumirCodigoPrimeiroAcessoGestor(g.id, codigo))) {
    await limparFalhas(chave);
    await encerrarSessao('servidor');
    return iniciarPrimeiroAcessoGestor(g.id);
  }
  await registrarFalha(chave);
  return falha('Código incorreto ou vencido. Confira o e-mail ou peça um novo código.');
}

async function iniciarPrimeiroAcessoServidor(
  servidorId: string,
  nomeCompleto: string,
  usuario: string | null
): Promise<never> {
  // Recomeça o cadastro do zero (pode ter ficado pela metade em outra tentativa).
  const d = await db();
  await d
    .update(s.usuarioPortal)
    .set({ senhaHash: null, totpSegredo: null, totpPendente: null, totpAtivadoEm: null, totpUltimoPasso: null })
    .where(eq(s.usuarioPortal.servidorId, servidorId));
  await d.delete(s.codigoRecuperacaoServidor).where(eq(s.codigoRecuperacaoServidor.servidorId, servidorId));
  await garantirUsuario(servidorId, nomeCompleto, usuario);
  await encerrarSessao('gestor');
  await encerrarSessao('servidor');
  await iniciarSessao('servidor', servidorId, 'senha');
  await auditar({
    atorTipo: 'servidor',
    atorId: servidorId,
    acao: 'primeiro_acesso_codigo_ok',
    entidade: 'usuario_portal'
  });
  redirect('/primeiro-acesso/senha');
}

export async function definirSenhaPrimeiroAcesso(_: Resultado, form: FormData): Promise<Resultado> {
  const p = await servidorParcial();
  if (!p) redirect('/primeiro-acesso');
  if (p.cadastroConcluido) redirect('/entrar');
  const senha = String(form.get('senha') ?? '');
  const problema = problemaSenha(senha);
  if (problema) return falha(problema, { senha: problema });
  if (senha !== String(form.get('confirmacao') ?? ''))
    return falha('As senhas não são iguais.', { confirmacao: 'As senhas não são iguais.' });
  const agora = new Date();
  const d = await db();
  await d
    .update(s.usuarioPortal)
    .set({
      senhaHash: await gerarHashSenha(senha),
      senhaAlteradaEm: agora,
      primeiroAcessoEm: agora,
      ultimoLoginEm: agora
    })
    .where(eq(s.usuarioPortal.servidorId, p.id));
  await auditar({ atorTipo: 'servidor', atorId: p.id, acao: 'primeiro_acesso_concluido', entidade: 'usuario_portal' });
  await concluirSegundaEtapa(p.id, 'servidor');
  redirect('/primeiro-acesso/pronto');
}

/* ------------------------------- login ------------------------------- */

export async function cancelarAcessoServidor() {
  await encerrarSessao('servidor');
  redirect('/entrar');
}

export async function sairPortal() {
  await encerrarSessao('servidor');
  redirect('/entrar');
}

/* ------------------------- esqueci a senha / usuário ------------------------- */

export async function pedirCodigoSenha(_: Resultado, form: FormData): Promise<Resultado> {
  const usuario = lerUsuario(form);
  if (!usuarioValido(usuario))
    return falha('Digite seu usuário (por exemplo, maria.silva).', { usuario: 'Digite seu usuário.' });
  const chave = 'pedido-senha:' + usuario;
  if (await bloqueadoAte(chave)) return falha(MSG_BLOQUEIO);
  await registrarFalha(chave);
  await tempoMinimo(800, async () => {
    const g = await gestorAtivoPorUsuario(usuario);
    if (g) return enviarCodigoSenhaGestor(g);
    const r = await contaPorUsuario(usuario);
    if (!r || !r.conta.primeiroAcessoEm || r.sv.testeAte) return;
    await enviarCodigo(r.sv, 'redefinir_senha');
  });
  return sucesso(MSG_CODIGO_ENVIADO);
}

export async function redefinirSenhaComCodigo(_: Resultado, form: FormData): Promise<Resultado> {
  const usuario = lerUsuario(form);
  const codigo = lerCodigo(form);
  const senha = String(form.get('senha') ?? '');
  const problema = problemaSenha(senha);
  if (problema) return falha(problema, { senha: problema });
  if (senha !== String(form.get('confirmacao') ?? ''))
    return falha('As senhas não são iguais.', { confirmacao: 'As senhas não são iguais.' });
  const g = usuarioValido(usuario) ? await gestorAtivoPorUsuario(usuario) : null;
  if (g) return redefinirSenhaGestor(g, codigo, senha);
  const r = usuarioValido(usuario) ? await contaPorUsuario(usuario) : null;
  const chave = 'codigo:' + (r?.sv.id ?? usuario);
  if (await bloqueadoAte(chave)) return falha(MSG_BLOQUEIO);
  const ok = r?.conta.primeiroAcessoEm ? await consumirCodigo(r.sv.id, codigo, 'redefinir_senha') : false;
  if (!ok || !r) {
    await registrarFalha(chave);
    return falha('Código incorreto ou vencido. Confira o e-mail ou peça um novo código.', {
      codigo: 'Código incorreto ou vencido.'
    });
  }
  await limparFalhas(chave);
  const d = await db();
  await d
    .update(s.usuarioPortal)
    .set({ senhaHash: await gerarHashSenha(senha), senhaAlteradaEm: new Date() })
    .where(eq(s.usuarioPortal.servidorId, r.sv.id));
  await auditar({ atorTipo: 'servidor', atorId: r.sv.id, acao: 'redefinir_senha', entidade: 'usuario_portal' });
  await avisarSenhaAlterada(r.sv.emailInstitucional, r.sv.nomeCompleto, 'portal');
  await encerrarTodasSessoes('servidor', r.sv.id);
  await encerrarSessao('servidor');
  redirect('/entrar?senha=ok');
}

/** Nova senha de uma conta da gestão (o autenticador, se a conta usar, continua o mesmo). */
async function redefinirSenhaGestor(
  g: { id: string; nome: string; email: string },
  codigo: string,
  senha: string
): Promise<Resultado> {
  const chave = 'codigo-gestor:' + g.id;
  if (await bloqueadoAte(chave)) return falha(MSG_BLOQUEIO);
  if (!(await consumirCodigoSenhaGestor(g.id, codigo))) {
    await registrarFalha(chave);
    return falha('Código incorreto ou vencido. Confira o e-mail ou peça um novo código.', {
      codigo: 'Código incorreto ou vencido.'
    });
  }
  await limparFalhas(chave);
  const d = await db();
  await d
    .update(s.gestor)
    .set({ senhaHash: await gerarHashSenha(senha), senhaAlteradaEm: new Date() })
    .where(eq(s.gestor.id, g.id));
  await auditar({ atorTipo: 'gestor', atorId: g.id, acao: 'redefinir_senha', entidade: 'gestor', entidadeId: g.id });
  await avisarSenhaAlterada(g.email, g.nome, 'gestao');
  await encerrarTodasSessoes('gestor', g.id);
  await encerrarSessao('gestor');
  redirect('/entrar?senha=ok');
}

/** Envia o usuário para o e-mail institucional de quem informar o CPF. */
export async function lembrarUsuario(_: Resultado, form: FormData): Promise<Resultado> {
  const cpf = lerCpf(form);
  if (cpf.length !== 11)
    return falha('Digite o CPF completo (11 números).', { cpf: 'Digite o CPF completo (11 números).' });
  const chave = 'pedido:' + hashCpf(cpf);
  if (await bloqueadoAte(chave)) return falha(MSG_BLOQUEIO);
  await registrarFalha(chave);
  await tempoMinimo(800, async () => {
    // Quem também tem conta da gestão com esse CPF recebe o usuário de lá (no e-mail da conta da gestão).
    const g = await gestorPorDocumento(cpf);
    if (g?.primeiroAcessoEm) {
      await enviarTexto(g.email, textoLembrarUsuario({ nome: g.nome, usuario: g.usuario, area: 'gestao' }, site()));
      await auditar({
        atorTipo: 'gestor',
        atorId: g.id,
        acao: 'lembrar_usuario',
        entidade: 'gestor',
        entidadeId: g.id
      });
    }
    const r = await contaPorCpf(cpf);
    if (!r?.conta.usuario || !r.conta.primeiroAcessoEm) return;
    await enviarTexto(
      r.sv.emailInstitucional,
      textoLembrarUsuario({ nome: r.sv.nomeCompleto, usuario: r.conta.usuario, area: 'portal' }, site())
    );
    await auditar({ atorTipo: 'servidor', atorId: r.sv.id, acao: 'lembrar_usuario', entidade: 'usuario_portal' });
  });
  return sucesso(
    'Se o CPF estiver cadastrado e o primeiro acesso já tiver sido feito, enviamos seu usuário para o e-mail institucional.'
  );
}
