'use client';

import Link from 'next/link';
import { startTransition, useActionState, useRef, useState } from 'react';
import { ArrowRight, Download, FileSpreadsheet, Loader2, UserPlus, Users, X } from 'lucide-react';
import { processarPlanilha, type ResultadoImportacao } from '@/lib/acoes/importacao';
import { processarPlanilhaGestores, type ResultadoImportacaoGestores } from '@/lib/acoes/importacao-gestores';
import { useAvisar } from '@/components/Avisos';

type Tipo = 'servidores' | 'gestao';

const TIPOS: Record<Tipo, { rotulo: string; modelo: string; colunas: string; regra: string }> = {
  servidores: {
    rotulo: 'Servidores',
    modelo: '/gestao/admin/servidores/modelo',
    colunas:
      'Nome completo, CPF e E-mail institucional (contas do portal do servidor). Função (ou Perfil), Lotação e Matrícula são opcionais. Todos os cargos na mesma planilha.',
    regra: 'Quem já está na base (mesmo CPF) é atualizado; ninguém é apagado.'
  },
  gestao: {
    rotulo: 'Gestão',
    modelo: '/gestao/admin/gestores/modelo',
    colunas:
      'Nome completo, CPF ou CNPJ e E-mail. Todas as contas são de gestor do núcleo de formação (nunca administrador).',
    regra: 'Contas que já existem (mesmo documento ou e-mail) não são alteradas. Até 300 por arquivo.'
  }
};

type Linha = {
  n: number;
  nome: string;
  email: string;
  documento: string;
  detalhe: string;
  situacao: 'novo' | 'atualizar' | 'igual' | 'erro';
  erro?: string | null;
  nota?: string;
};

const SITUACAO: Record<Linha['situacao'], [string, string]> = {
  novo: ['Nova conta', 'chip chip-info'],
  atualizar: ['Atualizar', 'chip chip-alerta'],
  igual: ['Sem mudança', 'chip'],
  erro: ['Erro', 'chip chip-erro']
};

type Resultado = {
  ok: boolean;
  mensagem: string;
  etapa: 'previa' | 'concluida' | 'erro';
  arquivo?: string;
  novos: number;
  atualizar: number;
  iguais: number;
  erros: number;
  avisos: number;
  linhas: Linha[];
} | null;

function deServidores(r: ResultadoImportacao): Resultado {
  if (!r) return null;
  return {
    ok: r.ok,
    mensagem: r.mensagem,
    etapa: r.etapa,
    arquivo: r.arquivo,
    novos: r.resumo?.novos ?? 0,
    atualizar: r.resumo?.atualizar ?? 0,
    iguais: r.resumo?.iguais ?? 0,
    erros: r.resumo?.erros ?? 0,
    avisos: r.resumo?.avisos ?? 0,
    linhas: (r.linhas ?? []).map(l => ({
      n: l.n,
      nome: l.nome,
      email: l.email,
      documento: l.cpfMascara,
      detalhe: [l.funcao, l.lotacao, l.matricula ? `Mat. ${l.matricula}` : ''].filter(Boolean).join(' · '),
      situacao: l.situacao,
      erro: l.erro,
      nota: [l.mudancas?.length ? `Muda: ${l.mudancas.join(', ')}` : '', l.aviso ?? ''].filter(Boolean).join(' · ')
    }))
  };
}

function deGestao(r: ResultadoImportacaoGestores): Resultado {
  if (!r) return null;
  return {
    ok: r.ok,
    mensagem: r.mensagem,
    etapa: r.etapa,
    arquivo: r.arquivo,
    novos: r.resumo?.novos ?? 0,
    atualizar: 0,
    iguais: 0,
    erros: r.resumo?.erros ?? 0,
    avisos: r.resumo?.avisos ?? 0,
    linhas: (r.linhas ?? []).map(l => ({
      n: l.n,
      nome: l.nome,
      email: l.email,
      documento:
        l.tipo && l.documentoMascara !== '—' ? `${l.documentoMascara} ${l.tipo.toUpperCase()}` : l.documentoMascara,
      detalhe: 'Gestor do núcleo',
      situacao: l.situacao === 'erro' ? 'erro' : 'novo',
      erro: l.erro,
      nota: l.aviso ?? ''
    }))
  };
}

/**
 * Criação de contas em lote (só administrador), no mesmo fluxo para servidores e gestão:
 * modelo → planilha → prévia → criar. Nunca envia e-mail: o convite sai depois, pela aba Convites.
 */
export function CriarContasEmLote({ tipoInicial }: { tipoInicial: Tipo }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [tipo, setTipo] = useState<Tipo>(tipoInicial);
  // A cada abertura o painel recomeça do zero (o arquivo e a prévia não ficam guardados).
  const [rodada, setRodada] = useState(0);
  const fechar = () => ref.current?.close();
  return (
    <>
      <button
        type="button"
        className="botao botao-pequeno"
        aria-haspopup="dialog"
        onClick={() => {
          setTipo(tipoInicial);
          setRodada(r => r + 1);
          ref.current?.showModal();
        }}
      >
        <Users size={15} aria-hidden="true" /> Criar contas em lote
      </button>
      <dialog ref={ref} className="dialogo dialogo-gaveta" aria-labelledby="t-lote">
        <div className="gaveta-cabeca">
          <div>
            <p className="sobretitulo">Administração</p>
            <h2 id="t-lote" className="titulo-secao">
              Criar contas em lote
            </h2>
          </div>
          <button type="button" className="botao botao-fantasma botao-icone" onClick={fechar} aria-label="Fechar">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <PainelLote key={`${tipo}-${rodada}`} tipo={tipo} mudarTipo={setTipo} fechar={fechar} />
      </dialog>
    </>
  );
}

function PainelLote({ tipo, mudarTipo, fechar }: { tipo: Tipo; mudarTipo: (t: Tipo) => void; fechar: () => void }) {
  const avisar = useAvisar();
  const [r, enviar, processando] = useActionState(async (_: Resultado, f: FormData): Promise<Resultado> => {
    const res =
      tipo === 'gestao'
        ? deGestao(await processarPlanilhaGestores(null, f))
        : deServidores(await processarPlanilha(null, f));
    if (res && res.etapa === 'concluida') avisar?.({ ok: true, mensagem: res.mensagem, t: Date.now() });
    return res;
  }, null);
  const [filtro, setFiltro] = useState<'todas' | 'erro'>('todas');
  // O React limpa os campos depois de cada ação; o arquivo fica guardado aqui e é reenviado ao confirmar.
  const arquivo = useRef<File | null>(null);
  const [ultimoModo, setUltimoModo] = useState<'previa' | 'criar'>('previa');
  const info = TIPOS[tipo];

  function mandar(modo: 'previa' | 'criar') {
    if (!arquivo.current) return;
    const fd = new FormData();
    fd.set('arquivo', arquivo.current);
    fd.set('modo', modo === 'criar' ? (tipo === 'gestao' ? 'criar' : 'importar') : 'previa');
    setUltimoModo(modo);
    startTransition(() => enviar(fd));
  }

  const linhas = r?.linhas ?? [];
  const visiveis = filtro === 'erro' ? linhas.filter(l => l.situacao === 'erro') : linhas;
  const aGravar = r ? r.novos + r.atualizar : 0;
  const concluida = r?.etapa === 'concluida';

  return (
    <>
      <div className="gaveta-corpo pilha g14">
        <div className="segmentado" role="group" aria-label="Tipo de conta">
          {(Object.keys(TIPOS) as Tipo[]).map(t => (
            <button key={t} type="button" aria-pressed={tipo === t} disabled={processando} onClick={() => mudarTipo(t)}>
              {TIPOS[t].rotulo}
            </button>
          ))}
        </div>
        <ol className="passos-lote pequeno">
          <li>
            <span>Baixe o modelo e preencha uma pessoa por linha: {info.colunas}</span>
          </li>
          <li>
            <span>Envie a planilha (.xlsx ou .csv). Nada é gravado antes da conferência.</span>
          </li>
          <li>
            <span>
              Confira a prévia e crie as contas. {info.regra} <strong>Nenhum e-mail é enviado</strong>: o convite de
              primeiro acesso sai depois, pela aba Convites.
            </span>
          </li>
        </ol>
        <div className="linha">
          <a href={info.modelo} className="botao" download>
            <Download size={16} aria-hidden="true" /> Baixar modelo
          </a>
          <label className="botao botao-primario" htmlFor={`arquivo-lote-${tipo}`}>
            <FileSpreadsheet size={16} aria-hidden="true" /> Selecionar planilha
          </label>
          <input
            id={`arquivo-lote-${tipo}`}
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            className="sr-only"
            onChange={e => {
              arquivo.current = e.target.files?.[0] ?? null;
              e.target.value = '';
              setFiltro('todas');
              mandar('previa');
            }}
          />
          <span className="pequeno texto-3" aria-live="polite">
            {processando && ultimoModo === 'previa'
              ? 'Conferindo a planilha…'
              : r?.arquivo
                ? `Arquivo: ${r.arquivo}`
                : 'Nenhum arquivo escolhido'}
          </span>
        </div>
        {r && !r.ok ? (
          <p className="aviso aviso-erro" role="alert">
            {r.mensagem}
          </p>
        ) : null}

        {r?.etapa === 'previa' ? (
          <div className="pilha g14">
            <dl className="resumo-import">
              <div>
                <dt>Contas novas</dt>
                <dd>{r.novos}</dd>
              </div>
              {tipo === 'servidores' ? (
                <>
                  <div>
                    <dt>Atualizar</dt>
                    <dd>{r.atualizar}</dd>
                  </div>
                  <div>
                    <dt>Sem mudança</dt>
                    <dd>{r.iguais}</dd>
                  </div>
                </>
              ) : null}
              <div className={r.erros ? 'com-erro' : ''}>
                <dt>Com erro</dt>
                <dd>{r.erros}</dd>
              </div>
            </dl>
            {r.avisos ? (
              <p className="aviso aviso-alerta pequeno">
                {r.avisos} linha(s) com e-mail fora do domínio institucional. Confira antes de criar.
              </p>
            ) : null}
            {r.erros ? (
              <div className="segmentado" role="group" aria-label="Mostrar linhas">
                <button type="button" aria-pressed={filtro === 'todas'} onClick={() => setFiltro('todas')}>
                  Todas
                </button>
                <button type="button" aria-pressed={filtro === 'erro'} onClick={() => setFiltro('erro')}>
                  Só erros
                </button>
              </div>
            ) : null}
            <div className="tabela-rolagem previa-import" tabIndex={0} role="region" aria-label="Prévia das contas">
              <table className="tabela">
                <thead>
                  <tr>
                    <th scope="col">Linha</th>
                    <th scope="col">Nome e e-mail</th>
                    <th scope="col">{tipo === 'gestao' ? 'Documento' : 'CPF'}</th>
                    <th scope="col">{tipo === 'gestao' ? 'Perfil' : 'Função e lotação'}</th>
                    <th scope="col">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.slice(0, 300).map(l => (
                    <tr key={l.n}>
                      <td className="num texto-3">{l.n}</td>
                      <td>
                        <div className="celula-nome">
                          <strong>{l.nome || '—'}</strong>
                          <span className="quebra-livre">{l.email || '—'}</span>
                        </div>
                      </td>
                      <td className="num sem-quebra">{l.documento}</td>
                      <td className="pequeno">{l.detalhe || '—'}</td>
                      <td>
                        <div className="pilha g6">
                          <span className={SITUACAO[l.situacao][1]}>{SITUACAO[l.situacao][0]}</span>
                          {l.erro ? <span className="erro-campo">{l.erro}</span> : null}
                          {l.nota ? <span className="dica">{l.nota}</span> : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {visiveis.length > 300 ? (
              <p className="dica">Mostrando as primeiras 300 de {visiveis.length} linhas.</p>
            ) : null}
            <p className="dica">
              Linhas com erro ficam de fora; corrija na planilha e envie de novo. Os CPFs e CNPJs só são gravados ao
              criar.
            </p>
          </div>
        ) : null}
        {concluida ? (
          <div className="aviso aviso-ok pilha g10" role="status">
            <p>{r.mensagem}</p>
            <Link href={`/gestao/admin/convites?tipo=${tipo}&convite=nunca`} className="link-linha" onClick={fechar}>
              Escolher quem recebe o convite <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        ) : null}
      </div>
      <div className="gaveta-rodape">
        <button type="button" className="botao" onClick={fechar}>
          {concluida ? 'Fechar' : 'Cancelar'}
        </button>
        {r?.etapa === 'previa' ? (
          <button
            type="button"
            className="botao botao-primario"
            disabled={processando || !aGravar}
            aria-busy={processando}
            onClick={() => mandar('criar')}
          >
            {processando && ultimoModo === 'criar' ? (
              <>
                <Loader2 size={16} className="girando" aria-hidden="true" /> Gravando…
              </>
            ) : (
              <>
                <UserPlus size={16} aria-hidden="true" />{' '}
                {!aGravar
                  ? 'Nada novo para gravar'
                  : r.atualizar
                    ? `Criar ${r.novos} e atualizar ${r.atualizar}`
                    : `Criar ${r.novos} conta(s)`}
              </>
            )}
          </button>
        ) : null}
      </div>
    </>
  );
}
