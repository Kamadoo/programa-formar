import { describe, expect, it } from 'vitest';
import { lerCsv } from '@/lib/dominio/planilha-servidores';
import { mapearColunasGestao, validarLinhasGestao } from '@/lib/dominio/planilha-gestores';

const CSV = `﻿Nome completo;CPF ou CNPJ;E-mail
Ana Gestora;529.982.247-25;ana.gestora@edu.serraclara.example
Empresa Parceira;11.222.333/0001-81;contato@parceira.com.br
Bruno Repetido;52998224725;bruno@edu.serraclara.example
Carla;123;carla@edu.serraclara.example
Davi Souza;12.ABC.345/01DE-35;ANA.GESTORA@edu.serraclara.example
`;

describe('planilha de contas da gestão', () => {
  it('reconhece as colunas e aponta as que faltam', () => {
    const { cabecalhos } = lerCsv(CSV);
    expect(mapearColunasGestao(cabecalhos).faltando).toEqual([]);
    expect(mapearColunasGestao(['Nome', 'Matrícula']).faltando).toEqual(['CPF ou CNPJ', 'E-mail']);
  });

  it('valida CPF, CNPJ (inclusive alfanumérico) e repetições', () => {
    const { cabecalhos, linhas } = lerCsv(CSV);
    const v = validarLinhasGestao(linhas, mapearColunasGestao(cabecalhos).mapa);
    expect(v[0]).toMatchObject({ erro: null, tipo: 'cpf', documentoMascara: '***.982.247-**' });
    expect(v[1]).toMatchObject({ erro: null, tipo: 'cnpj' });
    expect(v[1].aviso).toMatch(/domínio/);
    expect(v[2].erro).toBe('Documento repetido na linha 2');
    expect(v[3].erro).toMatch(/11 números/);
    expect(v[4].erro).toBe('E-mail repetido na linha 2');
  });

  it('recupera zeros à esquerda quando o Excel transforma o CPF em número', () => {
    const v = validarLinhasGestao([{ N: 'Teste Zero', D: 6338137033, E: 'teste@edu.serraclara.example' }], {
      nome: 'N',
      documento: 'D',
      email: 'E'
    });
    expect(v[0].documento).toBe('06338137033');
  });
});
