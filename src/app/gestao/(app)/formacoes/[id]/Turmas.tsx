'use client';

import { useRef } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { apagarTurma, salvarTurma } from '@/lib/acoes/gestao';
import { BotaoEnviar, FormAcao } from '@/components/FormAcao';
import { HORARIO_PADRAO, horarioTexto, NOME_TURMA_UNICA } from '@/lib/dominio/regras';

type Turma = { id: string; nome: string; horaInicio: string; horaFim: string; vinculados: number };

/** Nome, início e fim (iguais no formulário de nova turma e na edição). */
function CamposTurma({ prefixo, t, erros }: { prefixo: string; t?: Turma; erros?: Record<string, string> }) {
  return (
    <>
      <div className="campo">
        <label htmlFor={`${prefixo}-nome`}>Turma</label>
        <input
          id={`${prefixo}-nome`}
          name="nome"
          className="entrada"
          defaultValue={t?.nome}
          required
          maxLength={40}
          aria-invalid={Boolean(erros?.nome)}
          placeholder="Ex.: Manhã"
        />
      </div>
      <div className="campo">
        <label htmlFor={`${prefixo}-ini`}>Início</label>
        <input
          id={`${prefixo}-ini`}
          name="horaInicio"
          type="time"
          className="entrada num"
          defaultValue={t?.horaInicio ?? HORARIO_PADRAO.inicio}
          required
          aria-invalid={Boolean(erros?.horaInicio)}
        />
      </div>
      <div className="campo">
        <label htmlFor={`${prefixo}-fim`}>Término</label>
        <input
          id={`${prefixo}-fim`}
          name="horaFim"
          type="time"
          className="entrada num"
          defaultValue={t?.horaFim ?? HORARIO_PADRAO.fim}
          required
          aria-invalid={Boolean(erros?.horaFim)}
        />
      </div>
    </>
  );
}

function EditarTurma({ formacaoId, t }: { formacaoId: string; t: Turma }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className="botao botao-fantasma botao-icone"
        onClick={() => ref.current?.showModal()}
        aria-label={`Editar turma ${t.nome}`}
      >
        <Pencil size={16} aria-hidden="true" />
      </button>
      <dialog ref={ref} className="dialogo" aria-labelledby={`tu-${t.id}`}>
        <FormAcao acao={salvarTurma} className="pilha g14" aoSalvar={() => ref.current?.close()}>
          {r => (
            <>
              <div className="linha entre">
                <h2 id={`tu-${t.id}`} className="titulo-secao">
                  Editar turma
                </h2>
                <button
                  type="button"
                  className="botao botao-fantasma botao-icone"
                  onClick={() => ref.current?.close()}
                  aria-label="Fechar"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              <p className="pequeno texto-3">
                Certificados já emitidos guardam o horário da emissão. O horário novo vale para as telas e para os
                próximos certificados.
              </p>
              <input type="hidden" name="formacaoId" value={formacaoId} />
              <input type="hidden" name="turmaId" value={t.id} />
              <CamposTurma prefixo={`ed-tu-${t.id}`} t={t} erros={r?.erros} />
              {r?.ok ? null : r ? <p className="erro-campo">{r.mensagem}</p> : null}
              <div className="linha entre">
                <button type="button" className="botao" onClick={() => ref.current?.close()}>
                  Fechar
                </button>
                <BotaoEnviar rotuloCarregando="Salvando…">Salvar</BotaoEnviar>
              </div>
            </>
          )}
        </FormAcao>
      </dialog>
    </>
  );
}

export function Turmas({ formacaoId, turmas }: { formacaoId: string; turmas: Turma[] }) {
  const varias = turmas.length > 1;
  return (
    <section className="cartao" aria-labelledby="t-turmas">
      <div className="cartao-cabeca">
        <div className="pilha g6">
          <h2 id="t-turmas" className="titulo-secao">
            Turmas e horários
          </h2>
          <p className="pequeno texto-3">
            Os mesmos encontros, em turnos diferentes. O certificado traz só os dias na frente; o horário da turma de
            cada servidor aparece nos quadros de encontros do verso.
          </p>
        </div>
      </div>
      {varias && turmas.some(t => t.nome === NOME_TURMA_UNICA) ? (
        <p className="cartao-corpo aviso aviso-alerta pequeno">
          A formação tem mais de uma turma: renomeie a “{NOME_TURMA_UNICA}” (ex.: Manhã) para identificar o turno.
        </p>
      ) : null}
      <div className="tabela-rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th scope="col">Turma</th>
              <th scope="col">Horário dos encontros</th>
              <th scope="col" className="direita">
                Vinculados
              </th>
              <th scope="col">
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {turmas.map(t => (
              <tr key={t.id}>
                <td>
                  <strong>{t.nome}</strong>
                </td>
                <td className="num">{horarioTexto(t.horaInicio, t.horaFim)}</td>
                <td className="num direita">{t.vinculados}</td>
                <td className="direita sem-quebra">
                  <EditarTurma formacaoId={formacaoId} t={t} />
                  {varias && !t.vinculados ? (
                    <FormAcao acao={apagarTurma} confirmar={`Remover a turma “${t.nome}”?`}>
                      <input type="hidden" name="formacaoId" value={formacaoId} />
                      <input type="hidden" name="turmaId" value={t.id} />
                      <BotaoEnviar className="botao botao-fantasma botao-icone" aria-label={`Remover turma ${t.nome}`}>
                        <Trash2 size={16} aria-hidden="true" />
                      </BotaoEnviar>
                    </FormAcao>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="cartao-corpo borda-topo">
        <FormAcao acao={salvarTurma} limparAoSalvar rotulo="Adicionar turma">
          {r => (
            <div className="form-turma">
              <input type="hidden" name="formacaoId" value={formacaoId} />
              <CamposTurma prefixo="tu" erros={r?.ok ? undefined : r?.erros} />
              <BotaoEnviar className="botao" rotuloCarregando="Adicionando…">
                <Plus size={16} aria-hidden="true" /> Adicionar turma
              </BotaoEnviar>
            </div>
          )}
        </FormAcao>
      </div>
    </section>
  );
}
