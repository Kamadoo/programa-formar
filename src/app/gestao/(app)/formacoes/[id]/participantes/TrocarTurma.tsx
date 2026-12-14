'use client';

import { useState } from 'react';
import { mudarTurma } from '@/lib/acoes/gestao';
import { BotaoEnviar, FormAcao } from '@/components/FormAcao';

type Turma = { id: string; nome: string; horaInicio: string; horaFim: string };

/**
 * Turma do participante, com troca (o botão aparece quando outra turma é escolhida).
 * Quem usa passa `key` = turma atual: depois da troca o componente remonta com a turma nova.
 */
export function TrocarTurma({
  formacaoId,
  participacaoId,
  nome,
  atual,
  turmas,
  temCertificado
}: {
  formacaoId: string;
  participacaoId: string;
  nome: string;
  atual: string;
  turmas: Turma[];
  temCertificado: boolean;
}) {
  const [escolhida, setEscolhida] = useState(atual);
  const nova = turmas.find(t => t.id === escolhida);
  return (
    <FormAcao
      acao={mudarTurma}
      className="linha g6 sem-quebra"
      confirmar={
        temCertificado && nova
          ? `Trocar ${nome} para a turma ${nova.nome}? O certificado já emitido será reemitido com o horário novo (novo código de validação).`
          : undefined
      }
    >
      <input type="hidden" name="formacaoId" value={formacaoId} />
      <input type="hidden" name="participacaoId" value={participacaoId} />
      <label htmlFor={`turma-${participacaoId}`} className="sr-only">
        Turma de {nome}
      </label>
      <select
        id={`turma-${participacaoId}`}
        name="turmaId"
        className="entrada entrada-pequena"
        value={escolhida}
        onChange={e => setEscolhida(e.target.value)}
      >
        {turmas.map(t => (
          <option key={t.id} value={t.id}>
            {t.nome} · {t.horaInicio}–{t.horaFim}
          </option>
        ))}
      </select>
      {escolhida !== atual ? (
        <BotaoEnviar className="botao botao-pequeno" rotuloCarregando="Trocando…">
          Trocar
        </BotaoEnviar>
      ) : null}
    </FormAcao>
  );
}
