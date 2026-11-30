/**
 * Leitura e validação da planilha de contas da gestão (funções puras, testadas).
 * Colunas reconhecidas pelo nome do cabeçalho, sem acento e sem diferenciar maiúsculas.
 * Toda conta criada por aqui é de gestor do núcleo; administradores só pelo terminal do servidor.
 */
import { emailInstitucional, type LinhaBruta } from './planilha-servidores';
import {
  documentoValido,
  mascararDocumento,
  normalizarBusca,
  normalizarDocumento,
  tipoDocumento,
  type TipoDocumento
} from './regras';

export const MAX_LINHAS_GESTAO = 300;

export type LinhaGestorValidada = {
  n: number; // número da linha na planilha (cabeçalho = 1)
  nome: string;
  documento: string; // normalizado (nunca sai para o navegador)
  tipo: TipoDocumento | null;
  documentoMascara: string;
  email: string;
  erro: string | null;
  aviso: string | null;
};

const COLUNAS = {
  nome: /^(nome|nome completo)/,
  documento: /^(cpf|cnpj|documento)/,
  email: /(e-?mail|email)/
};

export type MapaColunasGestao = Partial<Record<keyof typeof COLUNAS, string>>;

export function mapearColunasGestao(cabecalhos: string[]): { mapa: MapaColunasGestao; faltando: string[] } {
  const mapa: MapaColunasGestao = {};
  for (const [campo, re] of Object.entries(COLUNAS) as [keyof typeof COLUNAS, RegExp][]) {
    const achada = cabecalhos.find(c => re.test(normalizarBusca(c)));
    if (achada) mapa[campo] = achada;
  }
  const nomes = { nome: 'Nome completo', documento: 'CPF ou CNPJ', email: 'E-mail' } as const;
  const faltando = (['nome', 'documento', 'email'] as const).filter(c => !mapa[c]).map(c => nomes[c]);
  return { mapa, faltando };
}

const texto = (v: unknown) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim();

/** Planilhas costumam transformar CPF/CNPJ só de números em número e perder os zeros à esquerda. */
function lerDocumento(v: unknown): string {
  if (typeof v === 'number') {
    const d = v.toFixed(0);
    return d.length <= 11 ? d.padStart(11, '0') : d.padStart(14, '0');
  }
  return normalizarDocumento(String(v ?? ''));
}

export function validarLinhasGestao(linhas: LinhaBruta[], mapa: MapaColunasGestao): LinhaGestorValidada[] {
  const vistosDoc = new Map<string, number>();
  const vistosEmail = new Map<string, number>();
  return linhas.map((r, i) => {
    const n = i + 2;
    const nome = texto(r[mapa.nome!]);
    const documento = lerDocumento(r[mapa.documento!]);
    const tipo = tipoDocumento(documento);
    const email = texto(r[mapa.email!]).toLowerCase();

    let erro: string | null = null;
    if (nome.length < 3 || nome.length > 120) erro = 'Nome inválido';
    else if (!tipo) erro = 'CPF ou CNPJ inválido: o CPF tem 11 números e o CNPJ, 14 caracteres';
    else if (!documentoValido(tipo, documento)) erro = tipo === 'cpf' ? 'CPF inválido' : 'CNPJ inválido';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) erro = 'E-mail inválido';
    else if (vistosDoc.has(documento)) erro = `Documento repetido na linha ${vistosDoc.get(documento)}`;
    else if (vistosEmail.has(email)) erro = `E-mail repetido na linha ${vistosEmail.get(email)}`;

    if (!erro) {
      vistosDoc.set(documento, n);
      vistosEmail.set(email, n);
    }
    const aviso = !erro && !emailInstitucional(email) ? 'E-mail fora do domínio institucional' : null;
    return {
      n,
      nome,
      documento,
      tipo,
      documentoMascara: tipo && documentoValido(tipo, documento) ? mascararDocumento(tipo, documento) : '—',
      email,
      erro,
      aviso
    };
  });
}
