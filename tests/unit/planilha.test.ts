import { describe, expect, it } from 'vitest';
import { lerCsv, mapearColunas, validarLinhas } from '@/lib/dominio/planilha-servidores';

const CSV = `﻿Nome completo;CPF;Matrícula;E-mail institucional;Função;Lotação
Ana Teste;529.982.247-25;00458;ana.teste@edu.serraclara.example;Professora;EM Exemplo
"Bruno; com ponto e vírgula";52998224725;00500;bruno@edu.serraclara.example;;
Carla;111.111.111-11;00600;carla@edu.serraclara.example;;
Davi Souza;168.995.350-09;00700;davi@gmail.com;;
`;

describe('planilha de servidores', () => {
  it('lê CSV com ; aspas e BOM, e reconhece as colunas', () => {
    const { cabecalhos, linhas } = lerCsv(CSV);
    expect(cabecalhos[0]).toBe('Nome completo');
    expect(linhas).toHaveLength(4);
    expect(linhas[1]['Nome completo']).toBe('Bruno; com ponto e vírgula');
    const { mapa, faltando } = mapearColunas(cabecalhos);
    expect(faltando).toEqual([]);
    expect(mapa.lotacao).toBe('Lotação');
  });

  it('valida CPF, repetição e avisa e-mail de fora', () => {
    const { cabecalhos, linhas } = lerCsv(CSV);
    const v = validarLinhas(linhas, mapearColunas(cabecalhos).mapa);
    expect(v[0].erro).toBeNull();
    expect(v[0].cpfMascara).toBe('***.982.247-**');
    expect(v[1].erro).toBe('CPF repetido na linha 2');
    expect(v[2].erro).toBe('CPF inválido');
    expect(v[3].erro).toBeNull();
    expect(v[3].aviso).toMatch(/domínio/);
  });

  it('acusa colunas obrigatórias que faltam', () => {
    expect(mapearColunas(['Nome', 'CPF']).faltando).toEqual(['email']);
  });

  it('recupera zeros à esquerda perdidos pelo Excel', () => {
    const v = validarLinhas([{ n: 'Eva Lima', c: 52998224725, m: 458, e: 'eva@edu.serraclara.example' }], {
      nome: 'n',
      cpf: 'c',
      matricula: 'm',
      email: 'e'
    });
    expect(v[0].cpf).toBe('52998224725');
    expect(v[0].matricula).toBe('458');
  });

  it('aceita planilha sem matrícula, lê Perfil como função e reconhece subdomínios da SEMED', () => {
    const { cabecalhos, linhas } = lerCsv(
      'Nome completo;CPF;E-mail institucional;Lotação;Perfil\nZé Teste;529.982.247-25;21415@prof.serraclara.example;EM X;Professor\n'
    );
    const { mapa, faltando } = mapearColunas(cabecalhos);
    expect(faltando).toEqual([]);
    const [l] = validarLinhas(linhas, mapa);
    expect(l).toMatchObject({ erro: null, aviso: null, matricula: null, funcao: 'Professor' });
  });

  it('aceita CPF em branco (pendente) sem acusar repetição entre linhas vazias', () => {
    const { cabecalhos, linhas } = lerCsv(
      [
        'Nome completo;CPF;E-mail institucional',
        'Zé Teste;;ze@prof.serraclara.example',
        'Lia Teste;;lia@prof.serraclara.example',
        'Rui Teste;123;rui@prof.serraclara.example'
      ].join('\n') + '\n'
    );
    const v = validarLinhas(linhas, mapearColunas(cabecalhos).mapa);
    expect(v[0]).toMatchObject({ erro: null, cpf: '', cpfMascara: 'Pendente' });
    expect(v[0].aviso).toMatch(/CPF pendente/);
    expect(v[1].erro).toBeNull();
    expect(v[2].erro).toBe('CPF inválido');
  });

  it('aceita os três domínios institucionais e avisa os demais', () => {
    const { cabecalhos, linhas } = lerCsv(
      'Nome completo;CPF;E-mail institucional\nAna Um;529.982.247-25;ana@edu.serraclara.example\n' +
        'Bia Dois;111.444.777-35;bia@prefeitura.serraclara.example\nCaio Tres;123.456.789-09;caio@prefeitura.serraclara.example.com\n'
    );
    const v = validarLinhas(linhas, mapearColunas(cabecalhos).mapa);
    expect(v.map(l => l.aviso)).toEqual([null, null, expect.stringMatching(/domínio/)]);
  });
});
