import type { Metadata } from 'next';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { dataBR, dataHoraBR } from '@/lib/dominio/datas';
import { lerFiltrosConvite, MAX_CONVITES_POR_ENVIO, ROTULO_SITUACAO } from '@/lib/dominio/convites-filtros';
import { listarPendentes, opcoesFiltros, POR_PAGINA_CONVITES } from '@/lib/dominio/convites';
import { contarPendentesGestao, listarPendentesGestao } from '@/lib/dominio/convites-gestao';
import { CriarContasEmLote } from '@/components/CriarContasEmLote';
import { ListaConvites, type LinhaConvite } from './Componentes';

export const metadata: Metadata = { title: 'Convites de primeiro acesso' };

export default async function Convites({ searchParams }: PageProps<'/gestao/admin/convites'>) {
  const f = lerFiltrosConvite(await searchParams);
  const gestao = f.tipo === 'gestao';
  // Os dois totais aparecem nas abas; só a lista do tipo escolhido é carregada.
  const [servidores, opcoes, totalGestao, listaGestao] = await Promise.all([
    listarPendentes(
      gestao ? { ...f, q: '', lotacao: '', funcao: '', convite: 'todos', criacao: 'qualquer', pagina: 1 } : f
    ),
    opcoesFiltros(),
    contarPendentesGestao(),
    gestao ? listarPendentesGestao(f) : null
  ]);
  const totalPendentes = gestao ? totalGestao : servidores.totalPendentes;
  const total = listaGestao ? listaGestao.total : servidores.total;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA_CONVITES));
  const filtrado = Boolean(f.q || f.lotacao || f.funcao || f.convite !== 'todos' || f.criacao !== 'qualquer');
  const base = gestao ? '/gestao/admin/convites?tipo=gestao' : '/gestao/admin/convites';
  const url = (p: number) =>
    `?${new URLSearchParams({
      ...(gestao ? { tipo: 'gestao' } : {}),
      ...(f.q ? { q: f.q } : {}),
      ...(f.lotacao ? { lotacao: f.lotacao } : {}),
      ...(f.funcao ? { funcao: f.funcao } : {}),
      ...(f.convite !== 'todos' ? { convite: f.convite } : {}),
      ...(f.criacao !== 'qualquer' ? { criacao: f.criacao } : {}),
      p: String(p)
    })}`;

  const comum = (l: {
    situacao: keyof typeof ROTULO_SITUACAO;
    envios: number;
    ultimoEnvio: Date | null;
    criadoEm: Date;
  }) => ({
    criadoEm: dataBR(l.criadoEm),
    situacao: l.situacao,
    rotuloSituacao: ROTULO_SITUACAO[l.situacao],
    envios: l.envios,
    ultimoEnvio: l.ultimoEnvio ? dataHoraBR(l.ultimoEnvio) : null
  });
  const linhas: LinhaConvite[] = listaGestao
    ? listaGestao.lista.map(l => ({
        ...comum(l),
        id: l.id,
        nome: l.nome,
        email: l.email,
        detalhe: `Usuário ${l.usuario}`,
        bloqueio: !l.emailValido ? 'E-mail inválido' : !l.temDocumento ? 'Falta CPF/CNPJ' : null
      }))
    : servidores.lista.map(l => ({
        ...comum(l),
        id: l.id,
        nome: l.nome,
        email: l.email,
        detalhe: [l.matricula ? `Mat. ${l.matricula}` : '', l.funcao, l.lotacao].filter(Boolean).join(' · '),
        bloqueio: l.emailValido ? null : 'E-mail inválido'
      }));

  return (
    <section className="cartao" aria-labelledby="t-convites">
      <div className="cartao-cabeca">
        <div className="pilha g6">
          <h2 id="t-convites" className="titulo-secao">
            Contas que aguardam o primeiro acesso · <span className="num">{totalPendentes}</span>
          </h2>
          <p className="pequeno texto-3">
            {gestao
              ? 'Contas da gestão (gestor do núcleo) que ainda não fizeram o primeiro acesso.'
              : 'Servidores ativos da base que ainda não ativaram o portal. O envio libera o acesso ao portal de quem ainda não tinha.'}{' '}
            Marque as pessoas e envie o convite: criar contas nunca envia e-mail. Até {MAX_CONVITES_POR_ENVIO} por vez.
          </p>
        </div>
        <CriarContasEmLote tipoInicial={f.tipo} />
      </div>
      <nav className="cartao-corpo" aria-label="Tipo de conta">
        <div className="segmentado">
          <Link href="/gestao/admin/convites" aria-current={!gestao ? 'true' : undefined}>
            Servidores · <span className="num">{servidores.totalPendentes}</span>
          </Link>
          <Link href="/gestao/admin/convites?tipo=gestao" aria-current={gestao ? 'true' : undefined}>
            Gestão · <span className="num">{totalGestao}</span>
          </Link>
        </div>
      </nav>
      <form className="cartao-corpo filtros" role="search" aria-label="Filtrar contas">
        {gestao ? <input type="hidden" name="tipo" value="gestao" /> : null}
        <div className="campo cresce">
          <label htmlFor="c-q">Buscar</label>
          <div className="com-icone">
            <Search size={18} aria-hidden="true" />
            <input
              id="c-q"
              name="q"
              type="search"
              className="entrada"
              defaultValue={f.q}
              placeholder={gestao ? 'Nome, e-mail ou usuário' : 'Nome, e-mail, matrícula ou CPF completo'}
              maxLength={80}
            />
          </div>
        </div>
        {gestao ? null : (
          <>
            <div className="campo">
              <label htmlFor="c-lot">Lotação</label>
              <select id="c-lot" name="lotacao" className="entrada" defaultValue={f.lotacao}>
                <option value="">Todas as lotações</option>
                {opcoes.lotacoes.temVazio ? <option value="-">Sem lotação</option> : null}
                {opcoes.lotacoes.valores.map(v => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div className="campo">
              <label htmlFor="c-fun">Função</label>
              <select id="c-fun" name="funcao" className="entrada" defaultValue={f.funcao}>
                <option value="">Todas as funções</option>
                {opcoes.funcoes.temVazio ? <option value="-">Sem função</option> : null}
                {opcoes.funcoes.valores.map(v => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
        <div className="campo">
          <label htmlFor="c-conv">Convite</label>
          <select id="c-conv" name="convite" className="entrada" defaultValue={f.convite}>
            <option value="todos">Todos os convites</option>
            <option value="nunca">Nunca enviado</option>
            <option value="enviado">Já enviado</option>
            <option value="enviado7">Enviado há mais de 7 dias</option>
            <option value="na_fila">Na fila de envio</option>
            <option value="falhou">Falha no envio</option>
          </select>
        </div>
        <div className="campo">
          <label htmlFor="c-cri">{gestao ? 'Conta criada' : 'Na base desde'}</label>
          <select id="c-cri" name="criacao" className="entrada" defaultValue={f.criacao}>
            <option value="qualquer">Qualquer data</option>
            <option value="7">Últimos 7 dias</option>
            <option value="30">Últimos 30 dias</option>
            <option value="mais30">Há mais de 30 dias</option>
          </select>
        </div>
        <div className="linha g6">
          <button type="submit" className="botao">
            Filtrar
          </button>
          {filtrado ? (
            <Link href={base} className="botao botao-fantasma">
              Limpar filtros
            </Link>
          ) : null}
        </div>
      </form>
      {linhas.length ? (
        <ListaConvites key={f.tipo} linhas={linhas} total={total} tipo={f.tipo} />
      ) : (
        <p className="cartao-corpo texto-3">
          {totalPendentes ? 'Nenhuma conta com esses filtros.' : 'Nenhuma conta aguardando o primeiro acesso.'}
        </p>
      )}
      {paginas > 1 ? (
        <nav className="paginacao" aria-label="Páginas">
          {f.pagina > 1 ? <Link href={url(f.pagina - 1)}>Anterior</Link> : <span aria-hidden="true" />}
          <span className="pequeno texto-3">
            Página {f.pagina} de {paginas}
          </span>
          {f.pagina < paginas ? <Link href={url(f.pagina + 1)}>Próxima</Link> : <span aria-hidden="true" />}
        </nav>
      ) : null}
    </section>
  );
}
