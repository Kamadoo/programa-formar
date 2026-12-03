import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CircleCheck } from 'lucide-react';
import { gestorAtual, gestorParcial, servidorAtual } from '@/lib/auth/sessao';
import { MoldeAcesso } from '../MoldeAcesso';
import { FormEntrar } from './FormEntrar';

export const metadata: Metadata = { title: 'Entrar' };

/** Entrada única: servidores e gestão usam usuário + senha; cada um segue para a própria área. */
export default async function Page({ searchParams }: PageProps<'/entrar'>) {
  if (await gestorAtual()) redirect('/gestao');
  const gp = await gestorParcial();
  if (gp?.duasEtapas && gp.cadastroConcluido) redirect('/gestao/verificacao');
  if (await servidorAtual()) redirect('/portal');
  const { senha } = await searchParams;
  return (
    <MoldeAcesso
      geral
      titulo="Entrar"
      subtitulo="Use o usuário e a senha do Programa Formar."
      rodape={<Link href="/validar">Validar um certificado</Link>}
    >
      {senha === 'ok' ? (
        <p className="aviso aviso-ok" role="status">
          <CircleCheck size={18} aria-hidden="true" /> Senha salva. Entre com seu usuário e a nova senha.
        </p>
      ) : null}
      <FormEntrar />
    </MoldeAcesso>
  );
}
