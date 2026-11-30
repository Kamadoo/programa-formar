CREATE TABLE "convite_gestor" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gestor_id" uuid NOT NULL,
	"enviado_por" uuid,
	"email_id" uuid,
	"reenvio" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "convite_gestor" ADD CONSTRAINT "convite_gestor_gestor_id_gestor_id_fk" FOREIGN KEY ("gestor_id") REFERENCES "public"."gestor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "convite_gestor" ADD CONSTRAINT "convite_gestor_enviado_por_gestor_id_fk" FOREIGN KEY ("enviado_por") REFERENCES "public"."gestor"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "convite_gestor_idx" ON "convite_gestor" USING btree ("gestor_id","criado_em");--> statement-breakpoint
ALTER TABLE "convite_gestor" ENABLE ROW LEVEL SECURITY;