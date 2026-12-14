import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { PDFFont, PDFImage, PDFPage } from 'pdf-lib';
import type { DadosCertificado } from '@/components/certificado/CertificadoPreview';
import { dataBR, gradeEncontros, horasTexto, rotuloEncontro, trechoDias } from '@/lib/dominio/regras';
import { cor, documentoVazio, quebrar } from './base';

/*
 * Modelo oficial enviado pela SEMED (modelo de duas páginas com datas e horários, 10/12/2026): a arte de fundo traz a moldura,
 * o brasão, o título, as assinaturas eletrônicas e a marca da Prefeitura. Aqui entram só os textos variáveis,
 * nas posições do modelo. As medidas abaixo estão em pontos do slide original (1440 × 1018,5) e são convertidas
 * para A4 paisagem.
 */
const L = 841.89;
const A = 595.28;
const K = L / 1440;
const x = (m: number) => m * K;
const y = (m: number) => A - m * K;
const t = (tam: number) => tam * K;

const TEXTO = cor('#231f20');
const ROSA = cor('#fd0081');
const CINZA = cor('#6e6a6b');
/** Recuo interno das caixas de texto do modelo (2 pt). */
const INS = 2;
/** Espaçamento entre linhas dos parágrafos longos do modelo (164,478%). */
const ESPACO = 1.64478;

// Caminhos literais: o build inclui só estes arquivos no pacote do servidor.
const arquivos = {
  frente: () => readFile(path.join(process.cwd(), 'assets', 'certificado', 'frente.jpg')),
  verso: () => readFile(path.join(process.cwd(), 'assets', 'certificado', 'verso.jpg')),
  // Arimo = mesmas medidas da Arial, a fonte do modelo (licença livre, assets/fontes/LICENSE-Arimo.txt).
  regular: () => readFile(path.join(process.cwd(), 'assets', 'fontes', 'arimo-regular.ttf')),
  bold: () => readFile(path.join(process.cwd(), 'assets', 'fontes', 'arimo-bold.ttf'))
};
type Fontes = { regular: PDFFont; bold: PDFFont };

/** Linha de base da 1ª linha de uma caixa do modelo (topo em pontos do modelo). */
function base(topo: number, tam: number, espaco = 1) {
  return topo + INS + tam * 1.2 * (espaco - 1) + tam * 0.905;
}

/** Texto centralizado em cx (medidas do modelo); devolve a quantidade de linhas usadas. */
function centro(
  page: PDFPage,
  texto: string,
  o: {
    topo: number;
    cx: number;
    largura: number;
    tam: number;
    fonte: PDFFont;
    cor?: ReturnType<typeof cor>;
    espaco?: number;
    maxLinhas?: number;
  }
) {
  let tam = o.tam;
  let linhas = quebrar(texto, o.fonte, t(tam), x(o.largura - 2 * INS));
  // Como no modelo (ajuste automático do PowerPoint): se não couber nas linhas da caixa, a fonte diminui.
  while (o.maxLinhas && linhas.length > o.maxLinhas && tam > o.tam * 0.6) {
    tam -= 0.25;
    linhas = quebrar(texto, o.fonte, t(tam), x(o.largura - 2 * INS));
  }
  const passo = tam * 1.2 * (o.espaco ?? 1);
  let b = base(o.topo, tam, o.espaco);
  for (const l of linhas) {
    const w = o.fonte.widthOfTextAtSize(l, t(tam));
    page.drawText(l, { x: x(o.cx) - w / 2, y: y(b), size: t(tam), font: o.fonte, color: o.cor ?? TEXTO });
    b += passo;
  }
  return linhas.length;
}

function frente(page: PDFPage, d: DadosCertificado, f: Fontes, fundo: PDFImage) {
  page.drawImage(fundo, { x: 0, y: 0, width: L, height: A });
  const cx = 709.5;
  centro(page, 'A Prefeitura de Serra Clara, por meio da Secretaria Municipal de Educação, certifica que', {
    topo: 296.25,
    cx,
    largura: 1049.06,
    tam: 21.75,
    fonte: f.regular,
    espaco: ESPACO,
    maxLinhas: 1
  });
  centro(page, d.nome, { topo: 390.75, cx, largura: 1070.85, tam: 25.5, fonte: f.bold, maxLinhas: 1 });
  page.drawRectangle({ x: x(222.75), y: y(423 + 0.75), width: x(973.5), height: x(0.75), color: TEXTO });
  centro(page, textoCorpo(d), {
    topo: 461.25,
    cx,
    largura: 1049.06,
    tam: 21.75,
    fonte: f.regular,
    espaco: ESPACO,
    maxLinhas: 2
  });
  centro(page, `${d.cidade}, ${d.dataExtenso}.`, {
    topo: 603,
    cx,
    largura: 1120.35,
    tam: 21.75,
    fonte: f.regular,
    maxLinhas: 1
  });
}

/** Parágrafo principal da frente (com os dias dos encontros, sem turno nem horário). */
function textoCorpo(d: DadosCertificado) {
  const dias = trechoDias(d.datasEncontros);
  return `participou do treinamento “${d.formacao}”, realizado pela Secretaria Municipal de Educação${dias ? ` ${dias}` : ''}, totalizando ${horasTexto(d.cargaCumprida)} horas de participação.`;
}

type Bloco = { titulo: string[]; itens: string[][] };

/* Bloco "ENCONTROS" do verso (medidas do modelo). */
const ENC = {
  tituloTopo: 692.9,
  topo: 728.3,
  x0: 182.25,
  largura: 1126.65,
  vao: 23.7,
  altura: 98.4,
  alturaDuasLinhas: 72,
  vaoLinhas: 10,
  limite: 895
};

/** Retângulo de cantos arredondados (o modelo usa 10% do lado menor). */
function caixa(page: PDFPage, xm: number, topo: number, w: number, h: number) {
  const r = Math.min(w, h) * 0.1;
  const [X, Y, W, H, R] = [x(xm), y(topo), x(w), x(h), x(r)];
  const p = `M ${R} 0 H ${W - R} Q ${W} 0 ${W} ${R} V ${H - R} Q ${W} ${H} ${W - R} ${H} H ${R} Q 0 ${H} 0 ${H - R} V ${R} Q 0 0 ${R} 0 Z`;
  page.drawSvgPath(p, { x: X, y: Y, color: cor('#ffffff'), borderColor: ROSA, borderWidth: x(1) });
}

function encontros(page: PDFPage, d: DadosCertificado, f: Fontes) {
  const n = d.datasEncontros.length;
  if (!n) return;
  page.drawText('ENCONTROS', {
    x: x(177.1 + 7.2),
    y: y(ENC.tituloTopo + 3.6 + 17.25 * 0.905),
    size: t(17.25),
    font: f.bold,
    color: ROSA
  });
  const g = gradeEncontros(n);
  if (g.modo === 'lista') {
    // Mais de 10 encontros: lista compacta em 2 colunas ("E1 · 03/08/2026 · 08:00 às 12:00").
    const passo = Math.min(24.4, (ENC.limite - ENC.topo) / g.porColuna);
    const tam = Math.min(14.25, passo * 0.58);
    d.datasEncontros.forEach((data, i) => {
      const c = i < g.porColuna ? 0 : 1;
      const linha = c ? i - g.porColuna : i;
      const texto = [`E${i + 1}`, dataBR(data), d.horario].filter(Boolean).join(' · ');
      page.drawText(texto, {
        x: x([182.25, 746.25][c] + INS),
        y: y(ENC.topo + linha * passo + tam * 0.905 + 2),
        size: t(tam),
        font: f.regular,
        color: TEXTO
      });
    });
    return;
  }
  const w = (ENC.largura - (g.porLinha - 1) * ENC.vao) / g.porLinha;
  const h = g.linhas > 1 ? ENC.alturaDuasLinhas : ENC.altura;
  // Três linhas centralizadas: "1º ENCONTRO" (12 negrito, rosa), data (17,25 negrito) e horário (14,25).
  const linhas = [
    { tam: 12, fonte: f.bold, cor: ROSA, depois: 3 },
    { tam: 17.25, fonte: f.bold, cor: TEXTO, depois: 3 },
    { tam: 14.25, fonte: f.regular, cor: TEXTO, depois: 0 }
  ];
  d.datasEncontros.forEach((data, i) => {
    const lin = Math.floor(i / g.porLinha);
    const col = i % g.porLinha;
    const bx = ENC.x0 + col * (w + ENC.vao);
    const by = ENC.topo + lin * (h + ENC.vaoLinhas);
    caixa(page, bx, by, w, h);
    const textos = [rotuloEncontro(i + 1), dataBR(data), d.horario];
    const usadas = linhas.filter((_, k) => textos[k]);
    const alt = usadas.reduce((tt, l, k) => tt + l.tam * 1.2 + (k < usadas.length - 1 ? l.depois : 0), 0);
    let topo = by + (h - alt) / 2;
    linhas.forEach((l, k) => {
      if (!textos[k]) return;
      let tam = l.tam;
      while (l.fonte.widthOfTextAtSize(textos[k], t(tam)) > x(w - 14.4) && tam > 8) tam -= 0.25;
      const larg = l.fonte.widthOfTextAtSize(textos[k], t(tam));
      page.drawText(textos[k], {
        x: x(bx + w / 2) - larg / 2,
        y: y(topo + l.tam * 0.1 + tam * 0.905),
        size: t(tam),
        font: l.fonte,
        color: l.cor
      });
      topo += l.tam * 1.2 + l.depois;
    });
  });
}

function verso(page: PDFPage, d: DadosCertificado, f: Fontes, fundo: PDFImage) {
  page.drawImage(fundo, { x: 0, y: 0, width: L, height: A });
  centro(page, 'CONTEÚDO PROGRAMÁTICO', { topo: 165, cx: 720, largura: 1265.55, tam: 36, fonte: f.bold });
  // Nome do curso numa linha, como no modelo (diminui a fonte se for longo).
  centro(page, d.formacao, {
    topo: 240,
    cx: 720,
    largura: 1265.55,
    tam: 21.75,
    fonte: f.bold,
    cor: ROSA,
    maxLinhas: 1
  });
  const desce = 0;
  page.drawRectangle({ x: x(596.25), y: y(296.25 + desce + 2.25), width: x(247.5), height: x(2.25), color: ROSA });

  // Grade do modelo: módulos 1, 2 e 3 à esquerda, 4, 5 e 6 à direita. Mais de 6: divide ao meio e aperta.
  const mods = d.modulos;
  const porColuna = mods.length <= 6 ? 3 : Math.ceil(mods.length / 2);
  const topo0 = 330 + desce;
  // Sem encontros (formação antiga), o conteúdo pode descer até o rodapé; com eles, para antes do bloco ENCONTROS.
  const limite = d.datasEncontros.length ? 680 : 895;
  const colX = [182.25, 746.25];
  const larg = 562.65;
  // Passo entre módulos do modelo (3 por coluna); com mais módulos, o passo encolhe para caber.
  const passo = Math.min(103.125, (limite - topo0) / porColuna);

  const montar = (e: number): Bloco[] =>
    mods.map((m, i) => ({
      titulo: quebrar(
        `${i + 1}. ${m.titulo}${m.cargaH ? ` — ${horasTexto(m.cargaH)}h` : ''}`,
        f.bold,
        t(17.25 * e),
        x(larg - 2 * INS)
      ),
      itens: m.itens.map((it, j) => {
        const h = m.cargasItens?.[j];
        return quebrar(`• ${it}${h ? ` (${horasTexto(h)}h)` : ''}`, f.regular, t(14.25 * e), x(larg - 22.5 - 2 * INS));
      })
    }));
  const altura = (b: Bloco, e: number) => (b.titulo.length * 27.56 + b.itens.flat().length * 27.375) * e;

  // Reduz tudo junto (até 70%) quando o conteúdo não cabe na página.
  let e = 1;
  let blocos = montar(e);
  const fimColuna = (bl: Bloco[], esc: number) => {
    const fins = [topo0, topo0];
    bl.forEach((b, i) => {
      const c = i < porColuna ? 0 : 1;
      const linha = c ? i - porColuna : i;
      const inicio = Math.max(topo0 + linha * passo * esc, fins[c] + (linha ? 22 * esc : 0));
      fins[c] = inicio + altura(b, esc);
    });
    return Math.max(...fins);
  };
  while (fimColuna(blocos, e) > limite && e > 0.7) {
    e -= 0.05;
    blocos = montar(e);
  }

  const fins = [topo0, topo0];
  blocos.forEach((b, i) => {
    const c = i < porColuna ? 0 : 1;
    const linha = c ? i - porColuna : i;
    let topo = Math.max(topo0 + linha * passo * e, fins[c] + (linha ? 22 * e : 0));
    for (const l of b.titulo) {
      if (topo + 27.56 * e > limite) return;
      page.drawText(l, {
        x: x(colX[c] + INS),
        y: y(base(topo, 17.25 * e)),
        size: t(17.25 * e),
        font: f.bold,
        color: ROSA
      });
      topo += 27.56 * e;
    }
    for (const it of b.itens)
      for (const l of it) {
        if (topo + 27.375 * e > limite) return;
        page.drawText(l, {
          x: x(colX[c] + 22.5 + INS),
          y: y(base(topo, 14.25 * e)),
          size: t(14.25 * e),
          font: f.regular,
          color: TEXTO
        });
        topo += 27.375 * e;
      }
    fins[c] = topo;
  });

  encontros(page, d, f);

  // Rodapé: carga executada (esquerda) e emissão + código (direita).
  page.drawText(`Carga horária total executada: ${horasTexto(d.cargaCumprida)} horas`, {
    x: x(182.25 + INS),
    y: y(base(911.25, 17.25)),
    size: t(17.25),
    font: f.bold,
    color: TEXTO
  });
  const emissao = `Emitido eletronicamente em ${d.dataEmissaoBR} · Código de validação: ${d.codigo}`;
  let tam = 12;
  while (f.regular.widthOfTextAtSize(emissao, t(tam)) > x(1305 - 791.04) && tam > 9) tam -= 0.25;
  page.drawText(emissao, { x: x(791.04 + INS), y: y(base(914.25, tam)), size: t(tam), font: f.regular, color: CINZA });
}

let cacheArquivos: Promise<Record<keyof typeof arquivos, Uint8Array>> | null = null;

/** PDF A4 paisagem, frente e verso, no modelo oficial. */
export async function gerarPdfCertificado(d: DadosCertificado): Promise<Uint8Array> {
  const doc = await documentoVazio(`Certificado — ${d.formacao} — ${d.nome}`);
  doc.setSubject(`Código de validação ${d.codigo}`);
  cacheArquivos ??= Promise.all([arquivos.frente(), arquivos.verso(), arquivos.regular(), arquivos.bold()]).then(
    ([frente, verso, regular, bold]) => ({
      frente,
      verso,
      regular,
      bold
    })
  );
  const b = await cacheArquivos.catch(e => {
    cacheArquivos = null;
    throw e;
  });
  const fontes: Fontes = {
    regular: await doc.embedFont(b.regular, { subset: true }),
    bold: await doc.embedFont(b.bold, { subset: true })
  };
  frente(doc.addPage([L, A]), d, fontes, await doc.embedJpg(b.frente));
  verso(doc.addPage([L, A]), d, fontes, await doc.embedJpg(b.verso));
  return doc.save();
}
