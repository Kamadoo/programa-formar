import 'server-only';
import { eq, sql } from 'drizzle-orm';
import { db, schema as s, type Tx } from '@/db';
import { enfileirarEmail, link } from '@/lib/email';
import { primeiroNome } from '@/lib/dominio/regras';

type Alvo = { id: string; nome: string; email: string; usuario: string };

/**
 * Convite da gestão: o primeiro acesso é feito em /primeiro-acesso (a mesma tela do portal) com o CPF ou CNPJ cadastrado
 * (código no e-mail → autenticador → senha), igual ao portal do servidor.
 * Cada envio fica registrado em `convite_gestor`, para a tela mostrar quando o convite saiu.
 */
export async function enviarConviteGestor(g: Alvo, motivo: 'novo' | 'zerado', adminId: string, tx?: Tx) {
  const alvo = tx ?? (await db());
  const emailId = await enfileirarEmail(
    g.email,
    motivo === 'novo' ? 'Programa Formar: seu acesso à gestão' : 'Programa Formar: refaça o primeiro acesso à gestão',
    `Olá, ${primeiroNome(g.nome)}.\n\n${motivo === 'novo' ? 'Você recebeu acesso à gestão de formações do Programa Formar.' : 'A administração do Programa Formar zerou o acesso da sua conta na gestão (senha e aplicativo autenticador). Para voltar a entrar, refaça o primeiro acesso.'}\n\nSeu usuário de acesso é: ${g.usuario}\nGuarde-o: é com ele (e não com o e-mail nem com o documento) que você entra na gestão.\n\nPara ativar o acesso:\n1. Abra ${link('/primeiro-acesso')}\n2. Informe o CPF ou o CNPJ cadastrado na sua conta.\n3. Digite o código que chegará neste e-mail.\n4. Cadastre o aplicativo autenticador no celular e crie sua senha.\n\nSe você não esperava este e-mail, avise o núcleo de formação da SEMED.`,
    tx
  );
  const [{ n }] = await alvo
    .select({ n: sql<number>`count(*)::int` })
    .from(s.conviteGestor)
    .where(eq(s.conviteGestor.gestorId, g.id));
  await alvo.insert(s.conviteGestor).values({ gestorId: g.id, enviadoPor: adminId, emailId, reenvio: n > 0 });
}
