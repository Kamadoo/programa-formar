/**
 * Textos dos e-mails simples (os que não têm modelo HTML próprio em email-modelos.ts).
 * Funções puras: o envio (enfileirarEmail) e a prévia em /dev/emails?modelos=1 usam as mesmas,
 * para a prévia nunca ficar diferente do que sai de verdade.
 */
import { primeiroNome } from '@/lib/dominio/regras';
import { INSTITUCIONAL } from '@/lib/institucional';

/** Dúvidas e avisos vão para o e-mail de atendimento do Programa Formar. */
const CONTATO = INSTITUCIONAL.emailAtendimento;

export type Texto = { assunto: string; texto: string };

const url = (site: string, caminho: string) => new URL(caminho, site).toString();

/** Convite da gestão (conta nova) ou aviso de acesso zerado pela administração. */
export function textoConviteGestor(
  o: { nome: string; usuario: string; motivo: 'novo' | 'zerado' },
  site: string
): Texto {
  return {
    assunto:
      o.motivo === 'novo'
        ? 'Programa Formar: seu acesso à gestão'
        : 'Programa Formar: refaça o primeiro acesso à gestão',
    texto: `Olá, ${primeiroNome(o.nome)}.\n\n${o.motivo === 'novo' ? 'Você recebeu acesso à gestão de formações do Programa Formar.' : 'A administração do Programa Formar zerou o acesso da sua conta na gestão (senha). Para voltar a entrar, refaça o primeiro acesso.'}\n\nSeu usuário de acesso é: ${o.usuario}\nGuarde-o: é com ele (e não com o e-mail nem com o documento) que você entra na gestão.\n\nPara ativar o acesso:\n1. Abra ${url(site, '/primeiro-acesso')}\n2. Informe o CPF ou o CNPJ cadastrado na sua conta.\n3. Digite o código que chegará neste e-mail.\n4. Crie sua senha.\n\nSe você não esperava este e-mail, escreva para ${CONTATO}.`
  };
}

/** Administração zerou o acesso de um servidor ao portal. */
export function textoAcessoPortalZerado(o: { nome: string }, site: string): Texto {
  return {
    assunto: 'Programa Formar: seu acesso ao portal foi redefinido',
    texto: `Olá, ${primeiroNome(o.nome)}.

A administração do Programa Formar redefiniu seu acesso ao portal do servidor, a seu pedido ou por segurança.
Para voltar a entrar, faça o primeiro acesso de novo em ${url(site, '/primeiro-acesso')} — você vai precisar do seu CPF e deste e-mail. Seu usuário continua o mesmo.

Se você não pediu isso, escreva para ${CONTATO}.`
  };
}

/** Vai para o e-mail ANTIGO quando a administração troca o e-mail de uma conta. */
export function textoEmailAlterado(o: { nome: string; mascaraNovo: string }): Texto {
  return {
    assunto: 'Programa Formar: o e-mail da sua conta foi alterado',
    texto: `Olá, ${primeiroNome(o.nome)}.\n\nA administração do Programa Formar alterou o e-mail cadastrado na sua conta para ${o.mascaraNovo}. A partir de agora, códigos e avisos vão para o novo endereço.\n\nSe você não pediu essa mudança, escreva para ${CONTATO}.`
  };
}

/**
 * Servidor vinculado a uma formação. A última parte muda conforme a situação da conta:
 * já ativa, ainda sem primeiro acesso, ou sem CPF cadastrado (acesso só depois do cadastro).
 */
export function textoVinculo(
  o: { nome: string; titulo: string; situacao: 'ativo' | 'primeiro_acesso' | 'sem_cpf'; turma?: string },
  site: string
): Texto {
  const instrucao =
    o.situacao === 'ativo'
      ? `Entre no portal com seu usuário e sua senha: ${url(site, '/entrar')}`
      : o.situacao === 'sem_cpf'
        ? 'Seu acesso ao portal será liberado assim que seu cadastro for concluído pela SEMED. Depois disso, você receberá o convite de primeiro acesso.'
        : `Como é seu primeiro acesso, ative sua conta em ${url(site, '/primeiro-acesso')} — você vai precisar do seu CPF e deste e-mail.`;
  return {
    assunto: 'Programa Formar: você foi vinculado(a) a uma formação',
    texto: `Olá, ${primeiroNome(o.nome)}.\n\nVocê foi vinculado(a) à formação "${o.titulo}".${o.turma ? `\nSua turma: ${o.turma}.` : ''}\nNo portal do servidor você acompanha sua frequência e, ao final, baixa o certificado.\n\n${instrucao}`
  };
}

/** Certificado emitido (ou reemitido depois de uma correção de presença). */
export function textoCertificado(
  o: {
    nome: string;
    titulo: string;
    horas: number | string;
    codigo: string;
    reemitido: boolean;
    /** Por que foi reemitido (padrão: correção de presença). */
    motivo?: 'presenca' | 'turma';
  },
  site: string
): Texto {
  return {
    assunto: o.reemitido
      ? 'Programa Formar: certificado atualizado'
      : 'Programa Formar: seu certificado está disponível',
    texto: `Olá, ${primeiroNome(o.nome)}.\n\n${o.reemitido ? `Seu certificado foi reemitido após ${o.motivo === 'turma' ? 'a troca da sua turma (horário)' : 'uma correção de presença'}` : 'Seu certificado já está disponível'}: "${o.titulo}" (${o.horas}h).\nBaixe no portal do servidor: ${url(site, '/portal/certificados')}\n\nCódigo de validação: ${o.codigo}`
  };
}

/** Conferência recusou o certificado (frequência abaixo do mínimo). */
export function textoCertificadoRecusado(
  o: { nome: string; titulo: string; motivo?: string | null },
  site: string
): Texto {
  return {
    assunto: 'Programa Formar: situação do seu certificado',
    texto: `Olá, ${primeiroNome(o.nome)}.\n\nApós conferência, o certificado da formação "${o.titulo}" não foi emitido por frequência abaixo do mínimo.${o.motivo ? `\nObservação do núcleo de formação: ${o.motivo}` : ''}\n\nDúvidas? Escreva para ${CONTATO}.\n${url(site, '/portal')}`
  };
}

/** "Esqueci o usuário": um e-mail por conta (portal e, se houver, gestão). */
export function textoLembrarUsuario(
  o: { nome: string; usuario: string; area: 'portal' | 'gestao' },
  site: string
): Texto {
  return o.area === 'gestao'
    ? {
        assunto: 'Programa Formar: seu usuário da gestão',
        texto: `Olá, ${primeiroNome(o.nome)}.\n\nSeu usuário na gestão de formações é: ${o.usuario}\n\nEntre em: ${url(site, '/entrar')}\n\nSe você não pediu esta mensagem, ignore-a.`
      }
    : {
        assunto: 'Programa Formar: seu usuário',
        texto: `Olá, ${primeiroNome(o.nome)}.\n\nSeu usuário no portal do servidor é: ${o.usuario}\n\nEntre em: ${url(site, '/entrar')}\n\nSe você não pediu esta mensagem, ignore-a.`
      };
}

/** Aviso único da troca dos usuários da gestão para o padrão ".gestao" (scripts/usuario-gestao.ts). */
export function textoUsuarioGestaoMudou(
  o: { nome: string; antigo: string; novo: string; ativado: boolean },
  site: string
): Texto {
  const comoEntrar = o.ativado
    ? 'Sua senha continua a mesma: só o usuário mudou.'
    : `Se você ainda não ativou a conta, faça o primeiro acesso em ${url(site, '/primeiro-acesso')} e depois entre com o usuário novo.`;
  return {
    assunto: 'Programa Formar: seu usuário da gestão mudou',
    texto: `Olá, ${primeiroNome(o.nome)}.\n\nPara separar as contas da gestão das contas do portal do servidor, os usuários da gestão passaram a terminar em ".gestao".\n\nUsuário antigo: ${o.antigo}\nUsuário novo: ${o.novo}\n\n${comoEntrar}\n\nEntre em: ${url(site, '/entrar')}\n\nSe tiver dúvida, escreva para ${CONTATO}.`
  };
}
