ALTER TABLE "servidor" ALTER COLUMN "cpf_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "servidor" ALTER COLUMN "cpf_cifrado" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "servidor" ALTER COLUMN "cpf_mascara" DROP NOT NULL;