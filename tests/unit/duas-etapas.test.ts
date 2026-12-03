import { afterEach, describe, expect, it, vi } from 'vitest';
import { gestorUsaDuasEtapas } from '@/lib/auth/duas-etapas';

const admin = { usuario: 'responsavel.gestao', perfil: 'admin' };
const outroAdmin = { usuario: 'maria.souza.gestao', perfil: 'admin' };
const gestor = { usuario: 'ana.formadora.gestao', perfil: 'gestor_nucleo' };

describe('gestorUsaDuasEtapas', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('sem DUAS_ETAPAS: só administradores usam o aplicativo', () => {
    vi.stubEnv('DUAS_ETAPAS', undefined);
    expect(gestorUsaDuasEtapas(admin)).toBe(true);
    expect(gestorUsaDuasEtapas(gestor)).toBe(false);
  });

  it('com DUAS_ETAPAS: só os usuários listados (sem diferenciar maiúsculas e espaços)', () => {
    vi.stubEnv('DUAS_ETAPAS', ' Responsavel.Gestao , outro.gestao');
    expect(gestorUsaDuasEtapas(admin)).toBe(true);
    expect(gestorUsaDuasEtapas(outroAdmin)).toBe(false);
    expect(gestorUsaDuasEtapas(gestor)).toBe(false);
  });

  it('DUAS_ETAPAS vazia desliga para todos', () => {
    vi.stubEnv('DUAS_ETAPAS', '');
    expect(gestorUsaDuasEtapas(admin)).toBe(false);
  });
});
