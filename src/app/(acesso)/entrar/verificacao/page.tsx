import { redirect } from 'next/navigation';

/** O portal não usa mais o código do aplicativo no login (02/12/2026). */
export default function Page() {
  redirect('/entrar');
}
