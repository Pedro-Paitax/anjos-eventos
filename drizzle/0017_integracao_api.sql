CREATE TABLE "integracao_auditoria" (
	"id" serial PRIMARY KEY NOT NULL,
	"token_id" integer,
	"metodo" text NOT NULL,
	"rota" text NOT NULL,
	"operation_id" text,
	"status_http" integer NOT NULL,
	"ip" text,
	"idempotency_key" text,
	"recurso_tipo" text,
	"recurso_id" integer,
	"detalhe" jsonb,
	"duracao_ms" integer,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "integracao_idempotencia" (
	"id" serial PRIMARY KEY NOT NULL,
	"token_id" integer NOT NULL,
	"chave" text NOT NULL,
	"operacao" text NOT NULL,
	"hash_corpo" text NOT NULL,
	"status_http" integer,
	"resposta" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "integracao_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"sistema" text NOT NULL,
	"prefixo" text NOT NULL,
	"hash_segredo" text NOT NULL,
	"escopos" text[] NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"expira_em" timestamp with time zone,
	"revogado_em" timestamp with time zone,
	"ultimo_uso_em" timestamp with time zone,
	"substituido_por" integer,
	CONSTRAINT "integracao_tokens_prefixo_unique" UNIQUE("prefixo"),
	CONSTRAINT "integracao_tokens_escopos_check" CHECK (cardinality("integracao_tokens"."escopos") > 0)
);
--> statement-breakpoint
ALTER TABLE "integracao_auditoria" ADD CONSTRAINT "integracao_auditoria_token_id_integracao_tokens_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."integracao_tokens"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integracao_idempotencia" ADD CONSTRAINT "integracao_idempotencia_token_id_integracao_tokens_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."integracao_tokens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_integracao_auditoria_criado_em" ON "integracao_auditoria" USING btree ("criado_em");--> statement-breakpoint
CREATE INDEX "idx_integracao_auditoria_token" ON "integracao_auditoria" USING btree ("token_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_integracao_idempotencia_token_chave" ON "integracao_idempotencia" USING btree ("token_id","chave");