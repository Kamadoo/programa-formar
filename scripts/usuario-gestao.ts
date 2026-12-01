/**
 * Passa as contas da gestão criadas antes da regra nova para o usuário terminado em ".gestao"
 * (maria.silva → maria.silva.gestao). Contas novas já nascem assim (usuarioLivreGestor).
 *
 *   npm run usuario-gestao:producao               (só mostra o que vai mudar)
 *   npm run usuario-gestao:producao -- --aplicar  (renomeia e avisa cada pessoa por e-mail)
 *
 * Senha, autenticador e códigos de recuperação continuam os mesmos. Pode rodar de novo: quem já
 * termina em ".gestao" é pulado.
 */
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { auditar } from '@/lib/auditoria';
import { usuarioLivreGestor } from '@/lib/auth/usuario-gestor';
import { enfileirarEmail, link } from '@/lib/email';
import { primeiroNome } from '@/lib/dominio/regras';

const JA_NO_PADRAO = /\.gestao\d*$/;

async function main() {
  const aplicar = process.argv.includes('--aplicar');
  const d = await db();
  const contas = await d.select().from(s.gestor);
  const fora = contas.filter(g => !JA_NO_PADRAO.test(g.usuario));
  if (!fora.length) {
    console.log('Todas as contas da gestão já terminam em .gestao. Nada a fazer.');
    return;
  }
  console.log(`${fora.length} conta(s) da gestão para renomear${aplicar ? '' : ' (simulação; use --aplicar)'}:`);
  for (const g of fora) {
    const novo = await usuarioLivreGestor(g.nome);
    console.log(`  ${g.usuario} → ${novo}${g.ativo ? '' : ' (desativada, sem e-mail)'}`);
    if (!aplicar) continue;
    await d.transaction(async tx => {
      await tx.update(s.gestor).set({ usuario: novo }).where(eq(s.gestor.id, g.id));
      await auditar(
        {
          atorTipo: 'sistema',
          acao: 'renomear_usuario_gestao',
          entidade: 'gestor',
          entidadeId: g.id,
          detalhes: { antes: g.usuario, depois: novo }
        },
        tx
      );
      if (!g.ativo) return;
      const comoEntrar = g.primeiroAcessoEm
        ? 'Sua senha e o aplicativo autenticador continuam os mesmos: só o usuário mudou.'
        : `Se você ainda não ativou a conta, faça o primeiro acesso em ${link('/primeiro-acesso')} e depois entre com o usuário novo.`;
      await enfileirarEmail(
        g.email,
        'Programa Formar: seu usuário da gestão mudou',
        `Olá, ${primeiroNome(g.nome)}.\n\nPara separar as contas da gestão das contas do portal do servidor, os usuários da gestão passaram a terminar em ".gestao".\n\nUsuário antigo: ${g.usuario}\nUsuário novo: ${novo}\n\n${comoEntrar}\n\nEntre em: ${link('/entrar')}\n\nSe tiver dúvida, fale com o núcleo de formação da SEMED.`,
        tx
      );
    });
  }
  if (aplicar) console.log('Pronto. Os avisos saem pela fila de e-mails do site.');
}

main().then(
  () => process.exit(0),
  e => {
    console.error('Erro:', e instanceof Error ? e.message : e);
    process.exit(1);
  }
);
