import type { Metadata } from 'next';
import { trocarSenhaServidor } from '@/lib/acoes/conta';
import { exigirServidor } from '@/lib/auth/sessao';
import { FormTrocarSenha } from '@/components/FormTrocarSenha';

export const metadata: Metadata = { title: 'Minha conta' };

export default async function Conta() {
  const s = await exigirServidor();
  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <p className="sobretitulo">Minha conta</p>
          <h1 className="titulo-pagina">{s.nome}</h1>
          <p className="texto-3">
            {s.usuario ? (
              <>
                Usuário <strong className="mono">{s.usuario}</strong>
              </>
            ) : (
              s.matricula && `Matrícula ${s.matricula}`
            )}
            {s.lotacao ? ` · ${s.lotacao}` : ''}
          </p>
        </div>
      </div>
      <section className="cartao cartao-corpo pilha g14 largura-form" aria-labelledby="t-senha">
        <h2 id="t-senha" className="titulo-secao">
          Trocar senha
        </h2>
        <p className="pequeno texto-3">Trocar a senha encerra as sessões abertas em outros aparelhos.</p>
        <FormTrocarSenha acao={trocarSenhaServidor} usuario={s.usuario ?? s.matricula ?? ''} />
      </section>
      <p className="pequeno texto-3">
        Seus dados (nome, matrícula, e-mail e lotação) vêm da base da Secretaria de Educação. Para corrigir, fale com o
        núcleo de formação.
      </p>
    </>
  );
}
