-- Carga do certificado volta a ser a total (presencial + estudo), como pede a SEMED: presenças × total ÷ nº de encontros.
-- Desfaz o recálculo da 0018 nos certificados ativos de formações com horas de estudo; o código de validação não muda.
UPDATE "certificado" c SET "carga_cumprida_h" = round((f."carga_presencial_h" + f."carga_estudo_h") * x.pres::numeric / x.n)::int
FROM "participacao" p
JOIN "formacao" f ON f."id" = p."formacao_id"
CROSS JOIN LATERAL (
  SELECT
    (SELECT count(*) FROM "encontro" e WHERE e."formacao_id" = f."id") AS n,
    (SELECT count(*) FROM "presenca" pr JOIN "encontro" e ON e."id" = pr."encontro_id"
      WHERE pr."participacao_id" = p."id" AND pr."presente" AND e."realizado") AS pres
) x
WHERE c."participacao_id" = p."id" AND c."revogado_em" IS NULL AND f."carga_estudo_h" > 0 AND x.n > 0;
