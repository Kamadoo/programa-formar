import { exigirGestor } from '@/lib/auth/sessao';
import { auditar } from '@/lib/auditoria';
import { obterFormacao } from '@/lib/dominio/servico';
import { gerarListaPresenca } from '@/lib/pdf/lista-presenca';
import { respostaPdf } from '@/lib/pdf/resposta';
import { semAcentos } from '@/lib/dominio/regras';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request, ctx: RouteContext<'/gestao/formacoes/[id]/lista-presenca'>) {
  const g = await exigirGestor();
  const { id } = await ctx.params;
  if (!UUID.test(id)) return new Response('Não encontrado', { status: 404 });
  const det = await obterFormacao(id);
  if (!det) return new Response('Não encontrado', { status: 404 });
  // ?turma=<id>: só a lista daquela turma (filtro da tela de presença).
  const turma = new URL(req.url).searchParams.get('turma');
  const t = turma && UUID.test(turma) ? det.turmas.find(x => x.id === turma) : undefined;
  const bytes = await gerarListaPresenca(det, t?.id ?? null);
  await auditar({ atorTipo: 'gestor', atorId: g.id, acao: 'imprimir_lista', entidade: 'formacao', entidadeId: id });
  return respostaPdf(
    bytes,
    `Lista_presenca_${det.formacao.tituloCurto.replace(/\s+/g, '')}${t ? `_${semAcentos(t.nome).replace(/\s+/g, '')}` : ''}.pdf`,
    false
  );
}
