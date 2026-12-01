import 'server-only';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { usuarioCandidatoGestao } from '@/lib/dominio/regras';

/**
 * Usuário de login da gestão: a regra do portal com ".gestao" no fim (maria.silva.gestao, maria.silva.gestao2…).
 * Único entre gestão e portal, porque as duas áreas entram pela mesma tela.
 * Gerado ao criar a conta (convite do administrador, `npm run admin`, seed e contas de teste) e não muda depois.
 */
export async function usuarioLivreGestor(nome: string): Promise<string> {
  const d = await db();
  for (let n = 1; n < 1000; n++) {
    const candidato = usuarioCandidatoGestao(nome, n);
    const [ja] = await d.select({ id: s.gestor.id }).from(s.gestor).where(eq(s.gestor.usuario, candidato)).limit(1);
    if (ja) continue;
    // O login é único para as duas áreas: o usuário também não pode existir no portal do servidor.
    const [portal] = await d
      .select({ id: s.usuarioPortal.servidorId })
      .from(s.usuarioPortal)
      .where(eq(s.usuarioPortal.usuario, candidato))
      .limit(1);
    if (!portal) return candidato;
  }
  throw new Error('Não foi possível gerar o usuário.');
}
