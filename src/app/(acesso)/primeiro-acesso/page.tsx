import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { gestorAtual, servidorAtual } from '@/lib/auth/sessao';
import { MoldeAcesso } from '../MoldeAcesso';
import { FormPrimeiroAcesso } from './FormPrimeiroAcesso';

export const metadata: Metadata = { title: 'Primeiro acesso' };

export default async function Page() {
  if (await servidorAtual()) redirect('/portal');
  if (await gestorAtual()) redirect('/gestao');
  return (
    <MoldeAcesso
      etapa="Passo 1 de 4 · Confirmar e-mail"
      titulo="Ative seu acesso"
      subtitulo="Informe seu CPF (ou o CNPJ, se a sua conta da gestão foi cadastrada com ele). Enviaremos um código para o e-mail da sua conta. O documento serve só para esta ativação: depois você entra com seu usuário."
      rodape={
        <Link href="/entrar">
          <ArrowLeft size={14} aria-hidden="true" /> Já tenho acesso
        </Link>
      }
    >
      <FormPrimeiroAcesso />
    </MoldeAcesso>
  );
}
