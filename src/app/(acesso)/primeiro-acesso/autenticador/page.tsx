import { redirect } from 'next/navigation';

/** O portal não usa mais o aplicativo autenticador (02/12/2026): o primeiro acesso vai do e-mail direto para a senha. */
export default function Page() {
  redirect('/primeiro-acesso/senha');
}
