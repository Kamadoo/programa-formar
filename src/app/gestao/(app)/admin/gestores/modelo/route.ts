import { exigirAdmin } from '@/lib/auth/sessao';
import { planilhaModeloGestores } from '@/lib/dominio/importacao-gestores';

export async function GET() {
  await exigirAdmin();
  const buf = await planilhaModeloGestores();
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="modelo-contas-gestao.xlsx"',
      'Cache-Control': 'private, no-store'
    }
  });
}
