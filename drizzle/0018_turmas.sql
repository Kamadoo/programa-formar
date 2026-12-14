CREATE TABLE "turma" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"formacao_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"hora_inicio" text NOT NULL,
	"hora_fim" text NOT NULL,
	"ordem" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "turma_horas_ck" CHECK ("turma"."hora_inicio" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and "turma"."hora_fim" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and "turma"."hora_inicio" < "turma"."hora_fim")
);
--> statement-breakpoint
ALTER TABLE "turma" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "certificado" ADD COLUMN "agenda" jsonb;--> statement-breakpoint
ALTER TABLE "participacao" ADD COLUMN "turma_id" uuid;--> statement-breakpoint
ALTER TABLE "turma" ADD CONSTRAINT "turma_formacao_id_formacao_id_fk" FOREIGN KEY ("formacao_id") REFERENCES "public"."formacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "turma_formacao_idx" ON "turma" USING btree ("formacao_id");--> statement-breakpoint
-- Formações existentes recebem uma "Turma única" no horário padrão (Manhã 07:00 às 11:00); o gestor ajusta na tela.
INSERT INTO "turma" ("formacao_id", "nome", "hora_inicio", "hora_fim", "ordem") SELECT "id", 'Turma única', '07:00', '11:00', 1 FROM "formacao";--> statement-breakpoint
UPDATE "participacao" p SET "turma_id" = t."id" FROM "turma" t WHERE t."formacao_id" = p."formacao_id";--> statement-breakpoint
ALTER TABLE "participacao" ALTER COLUMN "turma_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "participacao" ADD CONSTRAINT "participacao_turma_id_turma_id_fk" FOREIGN KEY ("turma_id") REFERENCES "public"."turma"("id") ON DELETE no action ON UPDATE no action;
