import 'server-only';
import ExcelJS from 'exceljs';
import { inArray } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { cifrar, hashDocumento, tokenAleatorio } from '@/lib/cripto';
import { gerarHashSenha } from '@/lib/auth/senha';
import { usuarioLivreGestor } from '@/lib/auth/usuario-gestor';
import { lerPlanilha, TAMANHO_MAX } from './importacao';
import {
  mapearColunasGestao,
  MAX_LINHAS_GESTAO,
  validarLinhasGestao,
  type LinhaGestorValidada
} from './planilha-gestores';

export type SituacaoGestor = 'novo' | 'erro';
export type LinhaPreviaGestor = Omit<LinhaGestorValidada, 'documento'> & { situacao: SituacaoGestor };
export type AnaliseGestores = { arquivo: string; linhas: LinhaPreviaGestor[]; validas: LinhaGestorValidada[] };

/** Lê, valida e compara com as contas atuais. Não grava nada. Contas que já existem não são alteradas. */
export async function analisarPlanilhaGestores(arquivo: File): Promise<AnaliseGestores> {
  if (arquivo.size === 0) throw new Error('O arquivo está vazio.');
  if (arquivo.size > TAMANHO_MAX) throw new Error('O arquivo passa de 3 MB.');
  const { cabecalhos, linhas } = await lerPlanilha(arquivo);
  const { mapa, faltando } = mapearColunasGestao(cabecalhos);
  if (faltando.length) throw new Error(`Faltam as colunas: ${faltando.join(', ')}. Use o modelo.`);
  if (!linhas.length) throw new Error('A planilha não tem contas.');
  if (linhas.length > MAX_LINHAS_GESTAO) throw new Error(`Envie no máximo ${MAX_LINHAS_GESTAO} contas por vez.`);

  const validadas = validarLinhasGestao(linhas, mapa);
  const ok = validadas.filter(l => !l.erro);
  const d = await db();
  const hashes = ok.map(l => hashDocumento(l.tipo!, l.documento));
  const emails = ok.map(l => l.email);
  const docsUsados = new Set(
    ok.length
      ? (
          await d.select({ h: s.gestor.documentoHash }).from(s.gestor).where(inArray(s.gestor.documentoHash, hashes))
        ).map(r => r.h)
      : []
  );
  const emailsUsados = new Set(
    ok.length
      ? (await d.select({ e: s.gestor.email }).from(s.gestor).where(inArray(s.gestor.email, emails))).map(r => r.e)
      : []
  );

  const validas: LinhaGestorValidada[] = [];
  const previa: LinhaPreviaGestor[] = validadas.map(l => {
    const { documento, ...semDoc } = l;
    if (l.erro) return { ...semDoc, situacao: 'erro' };
    if (docsUsados.has(hashDocumento(l.tipo!, documento)))
      return { ...semDoc, erro: 'Já existe uma conta da gestão com esse documento', aviso: null, situacao: 'erro' };
    if (emailsUsados.has(l.email))
      return { ...semDoc, erro: 'Já existe uma conta com esse e-mail', aviso: null, situacao: 'erro' };
    validas.push(l);
    return { ...semDoc, situacao: 'novo' };
  });
  return { arquivo: arquivo.name, linhas: previa, validas };
}

/**
 * Cria as contas (sempre gestor do núcleo, nunca administrador) SEM enviar e-mail: o convite de primeiro acesso
 * é enviado depois, à mão, pelo administrador (aba Convites, ou Contas da gestão → Gerenciar → Enviar convite).
 * Uma linha que falhar no banco (ex.: conta criada por outra pessoa no meio do caminho) não impede as demais.
 */
export async function criarContasGestao(a: AnaliseGestores, adminId: string) {
  const d = await db();
  const criadas: { id: string; usuario: string }[] = [];
  let falhas = 0;
  for (const l of a.validas) {
    try {
      const usuario = await usuarioLivreGestor(l.nome);
      const [g] = await d
        .insert(s.gestor)
        .values({
          nome: l.nome,
          email: l.email,
          usuario,
          // Senha inutilizável até a pessoa criar a dela no primeiro acesso.
          senhaHash: await gerarHashSenha(tokenAleatorio(48)),
          documentoTipo: l.tipo!,
          documentoHash: hashDocumento(l.tipo!, l.documento),
          documentoCifrado: cifrar(l.documento),
          perfil: 'gestor_nucleo',
          criadoPor: adminId
        })
        .returning({ id: s.gestor.id });
      criadas.push({ id: g.id, usuario });
    } catch {
      falhas++;
    }
  }
  return { criadas, falhas };
}

/** Planilha modelo, com a coluna do documento em formato texto (preserva zeros à esquerda). */
export async function planilhaModeloGestores(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Programa Formar';
  const ws = wb.addWorksheet('Contas da gestão');
  ws.columns = [
    { header: 'Nome completo', key: 'nome', width: 38 },
    { header: 'CPF ou CNPJ', key: 'documento', width: 22 },
    { header: 'E-mail', key: 'email', width: 40 }
  ];
  ws.getRow(1).font = { bold: true };
  ws.getColumn('B').numFmt = '@';
  ws.addRow({
    nome: 'Exemplo da Silva (apague esta linha)',
    documento: '529.982.247-25',
    email: 'exemplo.silva@edu.serraclara.example'
  });
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
