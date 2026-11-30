'use server';

import { revalidatePath } from 'next/cache';
import { auditar } from '@/lib/auditoria';
import { exigirAdmin } from '@/lib/auth/sessao';
import { analisarPlanilhaGestores, criarContasGestao, type LinhaPreviaGestor } from '@/lib/dominio/importacao-gestores';

export type ResultadoImportacaoGestores = {
  ok: boolean;
  mensagem: string;
  t: number;
  etapa: 'previa' | 'concluida' | 'erro';
  arquivo?: string;
  resumo?: { novos: number; erros: number; avisos: number };
  linhas?: LinhaPreviaGestor[];
} | null;

const erro = (mensagem: string): ResultadoImportacaoGestores => ({ ok: false, mensagem, t: Date.now(), etapa: 'erro' });

/** Só o administrador. Analisa a planilha (modo "previa") ou cria as contas (modo "criar"); o arquivo é reenviado no segundo passo. */
export async function processarPlanilhaGestores(
  _: ResultadoImportacaoGestores,
  form: FormData
): Promise<ResultadoImportacaoGestores> {
  const adm = await exigirAdmin();
  const arquivo = form.get('arquivo');
  if (!(arquivo instanceof File) || !arquivo.size) return erro('Escolha a planilha.');
  let analise;
  try {
    analise = await analisarPlanilhaGestores(arquivo);
  } catch (e) {
    return erro('Não foi possível ler a planilha: ' + (e instanceof Error ? e.message : 'arquivo inválido.'));
  }
  const resumo = {
    novos: analise.validas.length,
    erros: analise.linhas.filter(l => l.situacao === 'erro').length,
    avisos: analise.linhas.filter(l => l.aviso).length
  };

  if (form.get('modo') !== 'criar') {
    return {
      ok: true,
      mensagem: 'Planilha conferida. Revise e confirme a criação das contas.',
      t: Date.now(),
      etapa: 'previa',
      arquivo: analise.arquivo,
      resumo,
      linhas: analise.linhas
    };
  }

  if (!resumo.novos) return erro('Nada para criar: todas as linhas têm erro ou já são contas da gestão.');
  const r = await criarContasGestao(analise, adm.id);
  await auditar({
    atorTipo: 'gestor',
    atorId: adm.id,
    acao: 'importar_gestores',
    entidade: 'gestor',
    detalhes: {
      arquivo: analise.arquivo,
      criadas: r.criadas.length,
      usuarios: r.criadas.map(c => c.usuario),
      falhas: r.falhas,
      ignoradasComErro: resumo.erros
    }
  });
  revalidatePath('/gestao/admin/gestores');
  const fora = resumo.erros + r.falhas;
  return {
    ok: true,
    mensagem: `${r.criadas.length} conta(s) da gestão criada(s); nenhum e-mail foi enviado. Envie o convite quando quiser, pela aba Convites.${fora ? ` ${fora} linha(s) ficaram de fora.` : ''}`,
    t: Date.now(),
    etapa: 'concluida',
    resumo
  };
}
