import 'server-only';
import type { DadosCertificado } from '@/components/certificado/CertificadoPreview';
import { env } from '@/lib/env';
import { hojeISO } from './datas';
import { cargaCumprida, conteudoDosEncontros, dataBR, dataExtenso, horarioTexto, parseConteudo } from './regras';
import type { DetalheFormacao, LinhaParticipante } from './servico';

const ASSINATURAS_PADRAO = [
  { nome: 'Secretário(a) Municipal de Educação', cargo: 'Secretaria Municipal de Educação' },
  { nome: 'Prefeito(a) de Serra Clara', cargo: 'Prefeitura de Serra Clara' }
];

/** Monta as variáveis do certificado de um participante (ou um exemplo, sem participante). */
export function dadosCertificado(det: DetalheFormacao, p?: LinhaParticipante | null): DadosCertificado {
  const f = det.formacao;
  const n = det.totalEncontros;
  const presencas = p ? p.totalPresencas : n;
  const dataIso = p?.certificado?.dataEmissao ?? det.encontros.at(-1)?.data ?? hojeISO();
  // Datas e horário: os gravados na emissão; sem eles (certificado antigo ou prévia), os atuais da formação.
  const turma = p?.turma ?? det.turmas[0];
  const agenda = p?.certificado?.agenda ?? {
    datas: det.encontros.map(e => e.data),
    horaInicio: turma?.horaInicio ?? '',
    horaFim: turma?.horaFim ?? ''
  };
  return {
    nome: p?.nome ?? 'Nome Completo do Servidor',
    formacao: f.titulo,
    cargaTotal: det.cargaCertificado,
    cargaCumprida: p ? p.cargaCumprida : det.cargaCertificado,
    cargaPresencial: f.cargaPresencialH,
    cargaEstudo: f.cargaEstudoH,
    presencialCumprida: cargaCumprida(f.cargaPresencialH, presencas, n),
    estudoCumprida: cargaCumprida(f.cargaEstudoH, presencas, n),
    cidade: det.modelo?.cidade ?? 'Serra Clara',
    dataExtenso: dataExtenso(dataIso),
    dataEmissaoBR: dataBR(dataIso),
    assinaturas: det.modelo?.assinaturas ?? ASSINATURAS_PADRAO,
    modulos: modulosDaFormacao(det),
    datasEncontros: agenda.datas,
    horario: agenda.horaInicio && agenda.horaFim ? horarioTexto(agenda.horaInicio, agenda.horaFim) : '',
    codigo: p?.certificado?.codigo ?? `PNL-${dataIso.slice(0, 4)}-${f.prefixoCodigo}-0000-XXXXX`,
    urlValidacao: new URL('/validar', env().SITE_URL).host + '/validar'
  };
}

/** Verso do certificado: montado a partir dos encontros; o texto antigo só vale para formação sem encontros. */
export function modulosDaFormacao(det: DetalheFormacao) {
  const f = det.formacao;
  if (!det.encontros.length) return parseConteudo(f.conteudoProgramatico);
  return conteudoDosEncontros(
    det.encontros.map(e => ({
      modulo: e.modulo,
      topico: e.topico,
      cargaH: e.cargaH == null ? null : Number(e.cargaH)
    })),
    f.cargaPresencialH + f.cargaEstudoH
  );
}
