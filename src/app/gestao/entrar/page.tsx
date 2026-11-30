import { redirect } from 'next/navigation';

/** O login da gestão foi unificado com o do servidor em /entrar. Endereço mantido para links antigos. */
export default async function Page({ searchParams }: PageProps<'/gestao/entrar'>) {
  const { senha } = await searchParams;
  redirect(senha === 'ok' ? '/entrar?senha=ok' : '/entrar');
}
