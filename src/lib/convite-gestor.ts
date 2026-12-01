import 'server-only';
import { eq, sql } from 'drizzle-orm';
import { db, schema as s, type Tx } from '@/db';
import { enviarTexto, site } from '@/lib/email';
import { textoConviteGestor } from '@/lib/email-textos';

type Alvo = { id: string; nome: string; email: string; usuario: string };

/**
 * Convite da gestão: o primeiro acesso é feito em /primeiro-acesso (a mesma tela do portal) com o CPF ou CNPJ cadastrado
 * (código no e-mail → autenticador → senha), igual ao portal do servidor.
 * Cada envio fica registrado em `convite_gestor`, para a tela mostrar quando o convite saiu.
 */
export async function enviarConviteGestor(g: Alvo, motivo: 'novo' | 'zerado', adminId: string, tx?: Tx) {
  const alvo = tx ?? (await db());
  const emailId = await enviarTexto(
    g.email,
    textoConviteGestor({ nome: g.nome, usuario: g.usuario, motivo }, site()),
    tx
  );
  const [{ n }] = await alvo
    .select({ n: sql<number>`count(*)::int` })
    .from(s.conviteGestor)
    .where(eq(s.conviteGestor.gestorId, g.id));
  await alvo.insert(s.conviteGestor).values({ gestorId: g.id, enviadoPor: adminId, emailId, reenvio: n > 0 });
}
