import 'server-only';
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { enviarConviteGestor } from '@/lib/convite-gestor';
import { emailConvidavel, situacaoDoEmail, type FiltrosConvite, type SituacaoConvite } from './convites-filtros';
import { POR_PAGINA_CONVITES, type ResumoEnvio } from './convites';

/**
 * Situação do último convite de cada conta da gestão (mesma regra dos servidores).
 * `gestor.id` vai escrito por extenso: numa consulta de uma tabela só, o Drizzle omite o nome da tabela e o
 * "id" ficaria ambíguo dentro da subconsulta.
 */
const situacaoSql = sql<SituacaoConvite>`coalesce((
  select case
    when e.id is null or e.enviado_em is not null then 'enviado'
    when e.desistiu_em is not null then 'falhou'
    else 'na_fila' end
  from convite_gestor c left join email_saida e on e.id = c.email_id
  where c.gestor_id = gestor.id
  order by c.criado_em desc limit 1), 'nunca')`;
const ultimoSql = sql<Date | null>`(select max(c.criado_em) from convite_gestor c where c.gestor_id = gestor.id)`;
const enviosSql = sql<number>`(select count(*)::int from convite_gestor c where c.gestor_id = gestor.id)`;

/** Gestores do núcleo ativos, fora das contas de teste, que ainda não concluíram o primeiro acesso. */
function pendentes(): SQL {
  return and(
    eq(s.gestor.perfil, 'gestor_nucleo'),
    eq(s.gestor.ativo, true),
    isNull(s.gestor.testeAte),
    isNull(s.gestor.primeiroAcessoEm)
  )!;
}

function condicoes(f: FiltrosConvite): SQL {
  const cond: SQL[] = [pendentes()];
  if (f.q.length >= 2) {
    const termo = f.q.replace(/[%_\\]/g, '');
    cond.push(
      or(
        ilike(s.gestor.nome, `%${termo}%`),
        ilike(s.gestor.email, `%${termo}%`),
        ilike(s.gestor.usuario, `%${termo}%`)
      )!
    );
  }
  if (f.convite === 'enviado7') cond.push(sql`${situacaoSql} = 'enviado' and ${ultimoSql} < now() - interval '7 days'`);
  else if (f.convite !== 'todos') cond.push(sql`${situacaoSql} = ${f.convite}`);
  if (f.criacao === '7') cond.push(sql`${s.gestor.criadoEm} >= now() - interval '7 days'`);
  else if (f.criacao === '30') cond.push(sql`${s.gestor.criadoEm} >= now() - interval '30 days'`);
  else if (f.criacao === 'mais30') cond.push(sql`${s.gestor.criadoEm} < now() - interval '30 days'`);
  return and(...cond)!;
}

export type ContaGestaoPendente = {
  id: string;
  nome: string;
  email: string;
  usuario: string;
  temDocumento: boolean;
  criadoEm: Date;
  situacao: SituacaoConvite;
  envios: number;
  ultimoEnvio: Date | null;
  emailValido: boolean;
};

export async function contarPendentesGestao() {
  const d = await db();
  const [{ total }] = await d
    .select({ total: sql<number>`count(*)::int` })
    .from(s.gestor)
    .where(pendentes());
  return total;
}

/** Lista paginada das contas da gestão que aguardam o primeiro acesso. */
export async function listarPendentesGestao(f: FiltrosConvite) {
  const d = await db();
  const onde = condicoes(f);
  const [{ total }] = await d
    .select({ total: sql<number>`count(*)::int` })
    .from(s.gestor)
    .where(onde);
  const linhas = await d
    .select({
      id: s.gestor.id,
      nome: s.gestor.nome,
      email: s.gestor.email,
      usuario: s.gestor.usuario,
      documentoHash: s.gestor.documentoHash,
      criadoEm: s.gestor.criadoEm,
      situacao: situacaoSql,
      envios: enviosSql,
      ultimoEnvio: ultimoSql
    })
    .from(s.gestor)
    .where(onde)
    .orderBy(asc(s.gestor.nome))
    .limit(POR_PAGINA_CONVITES)
    .offset((f.pagina - 1) * POR_PAGINA_CONVITES);
  const lista: ContaGestaoPendente[] = linhas.map(({ documentoHash, ...l }) => ({
    ...l,
    temDocumento: Boolean(documentoHash),
    ultimoEnvio: l.ultimoEnvio ? new Date(l.ultimoEnvio) : null,
    emailValido: emailConvidavel(l.email)
  }));
  return { lista, total };
}

/** Último convite de cada conta da gestão (para a tela Contas da gestão). */
export async function ultimosConvitesGestao(): Promise<Map<string, { situacao: SituacaoConvite; em: Date }>> {
  const d = await db();
  const linhas = await d
    .select({
      gestorId: s.conviteGestor.gestorId,
      criadoEm: s.conviteGestor.criadoEm,
      filaId: s.emailSaida.id,
      enviadoEm: s.emailSaida.enviadoEm,
      desistiuEm: s.emailSaida.desistiuEm
    })
    .from(s.conviteGestor)
    .leftJoin(s.emailSaida, eq(s.emailSaida.id, s.conviteGestor.emailId))
    .orderBy(desc(s.conviteGestor.criadoEm));
  const mapa = new Map<string, { situacao: SituacaoConvite; em: Date }>();
  for (const l of linhas) {
    if (mapa.has(l.gestorId)) continue;
    mapa.set(l.gestorId, {
      situacao: situacaoDoEmail({ existe: Boolean(l.filaId), enviadoEm: l.enviadoEm, desistiuEm: l.desistiuEm }),
      em: l.criadoEm
    });
  }
  return mapa;
}

/**
 * Envia o convite de primeiro acesso às contas da gestão escolhidas. Mesmas regras dos servidores:
 * quem já recebeu só recebe de novo com `reenviar`; convite ainda na fila nunca é repetido.
 */
export async function enviarConvitesGestao(adminId: string, ids: string[], reenviar: boolean): Promise<ResumoEnvio> {
  const unicos = [...new Set(ids)];
  const d = await db();
  return d.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('formar_convites_gestao'))`);
    const pessoas = await tx
      .select({
        id: s.gestor.id,
        nome: s.gestor.nome,
        email: s.gestor.email,
        usuario: s.gestor.usuario,
        perfil: s.gestor.perfil,
        ativo: s.gestor.ativo,
        testeAte: s.gestor.testeAte,
        primeiroAcessoEm: s.gestor.primeiroAcessoEm,
        documentoHash: s.gestor.documentoHash
      })
      .from(s.gestor)
      .where(inArray(s.gestor.id, unicos));
    const anteriores = await tx
      .select({
        gestorId: s.conviteGestor.gestorId,
        filaId: s.emailSaida.id,
        enviadoEm: s.emailSaida.enviadoEm,
        desistiuEm: s.emailSaida.desistiuEm
      })
      .from(s.conviteGestor)
      .leftJoin(s.emailSaida, eq(s.emailSaida.id, s.conviteGestor.emailId))
      .where(inArray(s.conviteGestor.gestorId, unicos))
      .orderBy(desc(s.conviteGestor.criadoEm));
    const situacoes = new Map<string, SituacaoConvite[]>();
    for (const a of anteriores) {
      const sit = situacaoDoEmail({ existe: Boolean(a.filaId), enviadoEm: a.enviadoEm, desistiuEm: a.desistiuEm });
      situacoes.set(a.gestorId, [...(situacoes.get(a.gestorId) ?? []), sit]);
    }

    const r: ResumoEnvio = { enviados: 0, jaEnviados: 0, naFila: 0, indisponiveis: 0 };
    for (const id of unicos) {
      const p = pessoas.find(x => x.id === id);
      if (
        !p ||
        p.perfil !== 'gestor_nucleo' ||
        !p.ativo ||
        p.testeAte ||
        p.primeiroAcessoEm ||
        !p.documentoHash ||
        !emailConvidavel(p.email)
      ) {
        r.indisponiveis++;
        continue;
      }
      const sits = situacoes.get(id) ?? [];
      if (sits[0] === 'na_fila') {
        r.naFila++;
        continue;
      }
      if (sits.includes('enviado') && !reenviar) {
        r.jaEnviados++;
        continue;
      }
      await enviarConviteGestor(p, 'novo', adminId, tx);
      r.enviados++;
    }
    return r;
  });
}
