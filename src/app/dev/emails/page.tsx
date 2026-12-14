import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { desc } from 'drizzle-orm';
import { db, schema } from '@/db';
import { dataHoraBR } from '@/lib/dominio/datas';
import { env } from '@/lib/env';
import { emailCodigo, emailConvite, emailSenhaAlterada, htmlDeTexto } from '@/lib/email-modelos';
import {
  textoAcessoPortalZerado,
  textoCertificado,
  textoCertificadoRecusado,
  textoConviteGestor,
  textoEmailAlterado,
  textoLembrarUsuario,
  textoUsuarioGestaoMudou,
  textoVinculo
} from '@/lib/email-textos';

export const metadata: Metadata = { title: 'Caixa de saída (dev)' };

type Item = { id: string; assunto: string; para: string; quando: string; texto: string; html: string | null };

/** Prévia isolada: o HTML do e-mail roda num iframe sem scripts (sandbox), como num cliente de e-mail. */
function Mensagem({ e }: { e: Item }) {
  return (
    <article className="cartao">
      <div className="cartao-cabeca">
        <div className="pilha g6">
          <h2 className="titulo-secao">{e.assunto}</h2>
          <p className="pequeno texto-3">
            Para {e.para} · {e.quando}
          </p>
        </div>
      </div>
      {e.html ? (
        <iframe title={`Prévia: ${e.assunto}`} srcDoc={e.html} sandbox="" className="email-previa" loading="lazy" />
      ) : null}
      <details className="cartao-corpo">
        <summary className="pequeno">Versão em texto puro</summary>
        <pre className="email-texto">{e.texto}</pre>
      </details>
    </article>
  );
}

/** Só em desenvolvimento: mostra os e-mails que seriam enviados (e, com ?modelos=1, os modelos com dados de exemplo). */
export default async function Emails({ searchParams }: PageProps<'/dev/emails'>) {
  if (process.env.NODE_ENV !== 'development') notFound();
  const { modelos } = await searchParams;
  const site = env().SITE_URL;
  let itens: Item[];
  if (modelos) {
    // Todos os e-mails que o site envia, com dados de exemplo. Os textos vêm das mesmas funções do envio.
    const simples = (grupo: string, t: { assunto: string; texto: string }) => ({
      grupo,
      ...t,
      html: htmlDeTexto(t.assunto, t.texto, site)
    });
    const ex = [
      {
        grupo: 'Portal · primeiro acesso (código)',
        ...emailCodigo({ nome: 'Maria', codigo: '387366', finalidade: 'primeiro_acesso', minutos: 10, siteUrl: site })
      },
      {
        grupo: 'Gestão · primeiro acesso (código)',
        ...emailCodigo({
          nome: 'Ana',
          codigo: '204518',
          finalidade: 'primeiro_acesso',
          minutos: 10,
          siteUrl: site,
          area: 'gestao'
        })
      },
      {
        grupo: 'Portal · esqueci a senha (código)',
        ...emailCodigo({ nome: 'Maria', codigo: '512904', finalidade: 'redefinir_senha', minutos: 10, siteUrl: site })
      },
      {
        grupo: 'Portal · convite de primeiro acesso (aba Convites)',
        ...emailConvite({ nome: 'Maria', siteUrl: site })
      },
      simples(
        'Gestão · convite (conta nova)',
        textoConviteGestor({ nome: 'Ana Formadora', usuario: 'ana.formadora.gestao', motivo: 'novo' }, site)
      ),
      simples(
        'Gestão · acesso zerado pela administração',
        textoConviteGestor({ nome: 'Ana Formadora', usuario: 'ana.formadora.gestao', motivo: 'zerado' }, site)
      ),
      simples('Portal · acesso zerado pela administração', textoAcessoPortalZerado({ nome: 'Maria Silva' }, site)),
      {
        grupo: 'Portal · senha alterada',
        ...emailSenhaAlterada({ nome: 'Maria', quando: new Date(), siteUrl: site, area: 'portal' })
      },
      {
        grupo: 'Gestão · senha alterada',
        ...emailSenhaAlterada({ nome: 'Ana', quando: new Date(), siteUrl: site, area: 'gestao' })
      },
      simples(
        'Portal · esqueci o usuário',
        textoLembrarUsuario({ nome: 'Maria Silva', usuario: 'maria.silva', area: 'portal' }, site)
      ),
      simples(
        'Gestão · esqueci o usuário',
        textoLembrarUsuario({ nome: 'Ana Formadora', usuario: 'ana.formadora.gestao', area: 'gestao' }, site)
      ),
      simples(
        'Conta · e-mail alterado (vai para o endereço antigo)',
        textoEmailAlterado({ nome: 'Maria Silva', mascaraNovo: 'ma*********@exemplo.gov.br' })
      ),
      simples(
        'Formação · vinculado (primeiro acesso pendente)',
        textoVinculo(
          { nome: 'Maria Silva', titulo: 'Alfabetização nos anos iniciais', situacao: 'primeiro_acesso' },
          site
        )
      ),
      simples(
        'Formação · vinculado (conta já ativa)',
        textoVinculo(
          {
            nome: 'Maria Silva',
            titulo: 'Alfabetização nos anos iniciais',
            situacao: 'ativo',
            turma: 'Turma da manhã · 07:00 às 11:00'
          },
          site
        )
      ),
      simples(
        'Formação · vinculado (sem CPF cadastrado)',
        textoVinculo({ nome: 'Maria Silva', titulo: 'Alfabetização nos anos iniciais', situacao: 'sem_cpf' }, site)
      ),
      simples(
        'Certificado · disponível',
        textoCertificado(
          {
            nome: 'Maria Silva',
            titulo: 'Alfabetização nos anos iniciais',
            horas: 40,
            codigo: 'PSC-2026-ALFANOS-0001-7K3Q',
            reemitido: false
          },
          site
        )
      ),
      simples(
        'Certificado · reemitido após correção',
        textoCertificado(
          {
            nome: 'Maria Silva',
            titulo: 'Alfabetização nos anos iniciais',
            horas: 40,
            codigo: 'PSC-2026-ALFANOS-0001-7K3Q',
            reemitido: true
          },
          site
        )
      ),
      simples(
        'Certificado · recusado na conferência',
        textoCertificadoRecusado(
          { nome: 'Maria Silva', titulo: 'Alfabetização nos anos iniciais', motivo: 'Faltou a 3 dos 5 encontros.' },
          site
        )
      ),
      simples(
        'Gestão · usuário mudou para .gestao (aviso único)',
        textoUsuarioGestaoMudou(
          { nome: 'Ana Formadora', antigo: 'ana.formadora', novo: 'ana.formadora.gestao', ativado: true },
          site
        )
      )
    ];
    itens = ex.map((m, i) => ({
      id: String(i),
      assunto: m.assunto,
      para: 'exemplo@edu.serraclara.example',
      quando: `${i + 1}. ${m.grupo}`,
      texto: m.texto,
      html: m.html
    }));
  } else {
    const d = await db();
    const emails = await d.select().from(schema.emailSaida).orderBy(desc(schema.emailSaida.criadoEm)).limit(50);
    itens = emails.map(e => ({
      id: e.id,
      assunto: e.assunto,
      para: e.para,
      quando: dataHoraBR(e.criadoEm),
      texto: e.texto,
      html: e.html
    }));
  }
  return (
    <main id="conteudo" className="container container-estreito pagina">
      <div className="pilha g6">
        <p className="sobretitulo">Desenvolvimento</p>
        <h1 className="titulo-pagina">{modelos ? 'Modelos de e-mail' : 'Caixa de saída'}</h1>
        <p className="texto-3">
          {modelos
            ? 'Todos os e-mails que o site envia, com dados de exemplo. '
            : 'E-mails que seriam enviados. Nada sai da máquina em desenvolvimento. '}
          <Link href={modelos ? '/dev/emails' : '/dev/emails?modelos=1'}>
            {modelos ? 'Ver a caixa de saída' : 'Ver os modelos'}
          </Link>
        </p>
      </div>
      {itens.length ? itens.map(e => <Mensagem key={e.id} e={e} />) : <p className="vazio">Nenhum e-mail ainda.</p>}
    </main>
  );
}
