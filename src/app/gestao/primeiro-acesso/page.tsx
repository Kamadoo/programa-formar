import { redirect } from 'next/navigation';

/** O primeiro acesso da gestão é a mesma tela do portal; este endereço fica para os convites já enviados. */
export default function Page() {
  redirect('/primeiro-acesso');
}
