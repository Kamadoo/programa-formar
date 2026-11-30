'use server';

import { redirect } from 'next/navigation';
import type { Resultado } from '@/lib/acao';
import { encerrarSessao } from '@/lib/auth/sessao';
import { entrarComUsuario } from '@/lib/auth/entrada';

/** Login único da gestão e do portal: ver `entrarComUsuario`. */
export async function entrar(_: Resultado, form: FormData): Promise<Resultado> {
  return entrarComUsuario(form);
}

export async function sairGestao() {
  await encerrarSessao('gestor');
  redirect('/entrar');
}
