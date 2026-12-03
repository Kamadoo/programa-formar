import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, CircleCheck, Info } from 'lucide-react';
import { gestorAtual } from '@/lib/auth/sessao';
import { portalAguardandoDoGestor } from '@/lib/auth/primeiro-acesso-gestor';
import { gestorUsaDuasEtapas } from '@/lib/auth/duas-etapas';
import { MoldeAcesso } from '@/app/(acesso)/MoldeAcesso';
import css from '@/app/(acesso)/acesso.module.css';

export const metadata: Metadata = { title: 'Acesso ativado · Gestão' };

export default async function Page() {
  const g = await gestorAtual();
  if (!g) redirect('/entrar');
  const temPortal = await portalAguardandoDoGestor(g.id);
  const duas = gestorUsaDuasEtapas(g);
  return (
    <MoldeAcesso
      gestao
      etapa={duas ? 'Passo 4 de 4 · Pronto' : 'Passo 3 de 3 · Pronto'}
      titulo="Acesso ativado"
      subtitulo="Anote seu usuário: é com ele que você vai entrar daqui para a frente."
    >
      <div className={css.usuarioGerado} role="status">
        <CircleCheck size={20} aria-hidden="true" />
        <div>
          <p className="pequeno texto-3">Seu usuário</p>
          <p className={`mono ${css.usuarioValor}`}>{g.usuario}</p>
        </div>
      </div>
      <ul className="pilha g6 pequeno texto-2">
        <li>Para entrar: usuário + senha{duas ? ' + código do aplicativo autenticador' : ''}.</li>
        <li>O usuário também aparece em Minha conta.</li>
      </ul>
      {temPortal ? (
        <p className="aviso" role="note">
          <Info size={18} aria-hidden="true" /> Você também tem uma conta no portal do servidor. Para ativá-la, saia da
          gestão e faça o primeiro acesso de novo com o mesmo CPF. As duas contas têm usuários diferentes.
        </p>
      ) : null}
      <Link href="/gestao" className="botao botao-primario botao-largo botao-alto">
        Ir para a gestão <ArrowRight size={18} aria-hidden="true" />
      </Link>
    </MoldeAcesso>
  );
}
