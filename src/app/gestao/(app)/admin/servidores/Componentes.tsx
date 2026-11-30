'use client';

import { useRef } from 'react';
import { Settings2, X } from 'lucide-react';
import { alternarServidor, editarServidor, zerarAcessoPortal } from '@/lib/acoes/admin';
import { BotaoEnviar, FormAcao } from '@/components/FormAcao';

export function AlternarServidor({ id, nome, ativo }: { id: string; nome: string; ativo: boolean }) {
  return (
    <FormAcao
      acao={alternarServidor}
      confirmar={
        ativo ? `Desativar ${nome}? A pessoa perde o acesso ao portal e some da busca de vínculo.` : `Reativar ${nome}?`
      }
      rotuloConfirmar={ativo ? 'Desativar' : 'Reativar'}
      perigo={ativo}
    >
      <input type="hidden" name="servidorId" value={id} />
      <input type="hidden" name="ativo" value={ativo ? '0' : '1'} />
      <BotaoEnviar
        className="botao botao-fantasma botao-pequeno"
        aria-label={`${ativo ? 'Desativar' : 'Reativar'} ${nome}`}
      >
        {ativo ? 'Desativar' : 'Reativar'}
      </BotaoEnviar>
    </FormAcao>
  );
}

/** Para quem perdeu o celular e os códigos de recuperação: refaz o primeiro acesso. */
export function ZerarAcesso({ id, nome }: { id: string; nome: string }) {
  return (
    <FormAcao
      acao={zerarAcessoPortal}
      confirmar={`Zerar o acesso de ${nome} ao portal? A senha e o aplicativo autenticador deixam de valer e a pessoa recebe um e-mail para refazer o primeiro acesso (com CPF e código). Use só depois de confirmar que é mesmo a pessoa pedindo.`}
      rotuloConfirmar="Zerar acesso"
      perigo
    >
      <input type="hidden" name="servidorId" value={id} />
      <BotaoEnviar className="botao botao-fantasma botao-pequeno" aria-label={`Zerar o acesso de ${nome} ao portal`}>
        Zerar acesso
      </BotaoEnviar>
    </FormAcao>
  );
}

export type DadosServidor = {
  id: string;
  nome: string;
  cpf: string | null;
  matricula: string | null;
  email: string;
  funcao: string | null;
  lotacao: string | null;
  ativo: boolean;
  temAcesso: boolean;
  atualizado: string;
};

function Campo({
  id,
  nome,
  rotulo,
  erro,
  dica,
  className,
  ...resto
}: {
  id: string;
  nome: string;
  rotulo: string;
  erro?: string;
  dica?: string;
  className?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const desc = [erro ? `${id}-e` : null, dica ? `${id}-d` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`campo ${className ?? ''}`}>
      <label htmlFor={id}>{rotulo}</label>
      <input id={id} name={nome} className="entrada" aria-invalid={Boolean(erro)} aria-describedby={desc} {...resto} />
      {dica ? (
        <span id={`${id}-d`} className="dica">
          {dica}
        </span>
      ) : null}
      {erro ? (
        <span id={`${id}-e`} className="erro-campo">
          {erro}
        </span>
      ) : null}
    </div>
  );
}

/** Editar dados, zerar o acesso e desativar — numa caixa de diálogo, para a tabela caber na tela. */
export function GerenciarServidor({ sv }: { sv: DadosServidor }) {
  const ref = useRef<HTMLDialogElement>(null);
  const p = `sv-${sv.id}`;
  return (
    <>
      <button
        type="button"
        className="botao botao-pequeno"
        onClick={() => ref.current?.showModal()}
        aria-label={`Gerenciar ${sv.nome}`}
      >
        <Settings2 size={15} aria-hidden="true" /> Gerenciar
      </button>
      <dialog ref={ref} className="dialogo dialogo-largo" aria-labelledby={`${p}-t`}>
        <div className="pilha g18">
          <div className="linha entre">
            <div className="pilha g6">
              <h2 id={`${p}-t`} className="titulo-secao">
                {sv.nome}
              </h2>
              <span className="pequeno texto-3">Atualizado em {sv.atualizado}</span>
            </div>
            <button
              type="button"
              className="botao botao-fantasma botao-icone"
              onClick={() => ref.current?.close()}
              aria-label="Fechar"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <FormAcao
            acao={editarServidor}
            rotulo={`Editar dados de ${sv.nome}`}
            className="pilha g14"
            aoSalvar={() => ref.current?.close()}
          >
            {r => (
              <>
                <input type="hidden" name="servidorId" value={sv.id} />
                <div className="grade-form">
                  <Campo
                    id={`${p}-nome`}
                    nome="nome"
                    rotulo="Nome completo"
                    className="c6"
                    defaultValue={sv.nome}
                    required
                    maxLength={160}
                    autoComplete="off"
                    erro={r?.erros?.nome}
                  />
                  <Campo
                    id={`${p}-email`}
                    nome="email"
                    rotulo="E-mail institucional"
                    type="email"
                    className="c6"
                    defaultValue={sv.email}
                    required
                    maxLength={160}
                    autoComplete="off"
                    erro={r?.erros?.email}
                    dica="Se mudar, o endereço antigo recebe um aviso e os códigos já enviados deixam de valer."
                  />
                  <Campo
                    id={`${p}-mat`}
                    nome="matricula"
                    rotulo="Matrícula"
                    className="c3"
                    defaultValue={sv.matricula ?? ''}
                    inputMode="numeric"
                    maxLength={12}
                    autoComplete="off"
                    erro={r?.erros?.matricula}
                  />
                  <Campo
                    id={`${p}-cpf`}
                    nome="cpf"
                    rotulo={sv.cpf ? 'Corrigir CPF' : 'Cadastrar CPF'}
                    className="c3"
                    inputMode="numeric"
                    maxLength={14}
                    autoComplete="off"
                    placeholder={sv.cpf ?? '000.000.000-00'}
                    erro={r?.erros?.cpf}
                    dica={sv.cpf ? 'Deixe em branco para manter.' : 'CPF pendente: sem ele não há primeiro acesso.'}
                  />
                  <Campo
                    id={`${p}-fun`}
                    nome="funcao"
                    rotulo="Função (opcional)"
                    className="c3"
                    defaultValue={sv.funcao ?? ''}
                    maxLength={160}
                    autoComplete="off"
                    erro={r?.erros?.funcao}
                  />
                  <Campo
                    id={`${p}-lot`}
                    nome="lotacao"
                    rotulo="Lotação (opcional)"
                    className="c3"
                    defaultValue={sv.lotacao ?? ''}
                    maxLength={160}
                    autoComplete="off"
                    erro={r?.erros?.lotacao}
                  />
                </div>
                <div className="linha">
                  <BotaoEnviar className="botao botao-primario" rotuloCarregando="Salvando…">
                    Salvar alterações
                  </BotaoEnviar>
                </div>
              </>
            )}
          </FormAcao>
          <div className="linha g10 separador-topo">
            {sv.temAcesso ? <ZerarAcesso id={sv.id} nome={sv.nome} /> : null}
            <AlternarServidor id={sv.id} nome={sv.nome} ativo={sv.ativo} />
          </div>
        </div>
      </dialog>
    </>
  );
}
