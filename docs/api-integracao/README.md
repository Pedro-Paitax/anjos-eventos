# API de Integração (Muse)

API REST para sistemas externos consultarem e criarem dados do ERP Anjos Eventos. O primeiro cliente é o Muse. O Paperclip terá API própria e independente, sem depender desta.

- Especificação: [`openapi.json`](openapi.json) (OpenAPI 3.1). O app também a serve em `GET <URL base>/openapi.json`, sem autenticação, porque o arquivo só descreve contratos e usa exemplos fictícios.
- Código: `src/lib/integracao/` (regras) e `src/app/api/integracao/v1/` (rotas). Migração: `drizzle/0017_integracao_api.sql`.
- Decisões: `docs/DECISOES.md`, seção "API de integração (Muse)".

## 1. URL base

```
https://api.techstartsummit.com.br/api/integracao/v1
```

O hostname fixo depende do domínio na Cloudflare (seção 5). Até isso ser configurado, a URL vale só no ambiente de teste local: `http://127.0.0.1:3099/api/integracao/v1`.

## 2. Operações e escopos

| operationId | Método e caminho | Escopo |
|---|---|---|
| `listarEmpresas` | GET `/empresas` | qualquer token válido |
| `listarClientes` | GET `/clientes?busca=` | `clientes:ler` |
| `listarEventos` | GET `/eventos?de=&ate=&empresaId=&status=&cliente=` | `eventos:ler` |
| `obterEvento` | GET `/eventos/{id}` | `eventos:ler` |
| `criarEvento` | POST `/eventos` | `eventos:escrever` (+ `eventos:confirmar` se `status = confirmado`) |
| `obterAgenda` | GET `/agenda?de=&ate=` | `agenda:ler` |
| `consultarDisponibilidade` | GET `/disponibilidade?data=` | `agenda:ler` |
| `listarOrcamentos` | GET `/orcamentos?status=` | `orcamentos:ler` |
| `obterOrcamento` | GET `/orcamentos/{id}` | `orcamentos:ler` |
| `criarOrcamento` | POST `/orcamentos` | `orcamentos:escrever` |

Os escopos de leitura e de escrita são independentes. Um token só de escrita não lê, e um token só de leitura não grava. Os `operationId` fazem parte do contrato: mudá-los exige uma `/v2`.

### Regras que a API respeita (as mesmas do ERP)

- **Orçamento** nasce sempre em `Simulação`. Aceitar, recusar e converter em evento continuam sendo feitos por uma pessoa, na tela. A API não gera contrato.
- **Evento** é criado com o `status` enviado. `orcado` é uma pré-reserva que aparece na agenda e não bloqueia a data. `confirmado` exige `eventos:confirmar` e data livre para a empresa. No Buffet Senhor Churrasco, um evento confirmado entra no lembrete de 7 dias e, quando houver equipe escalada, na Ordem de Ação.
- **Valores do Buffet Senhor Churrasco** saem do mesmo motor da confirmação de orçamento (`montarValoresEvento`): meia de criança, garçons, deslocamento, equipe e valor total. Nas outras empresas, `valor`/`valorNegociado` é o total negociado.
- **Disponibilidade:** a data está indisponível quando já existe evento confirmado da mesma empresa no mesmo dia.
- **Clientes:** o ERP não tem cadastro de clientes (decisão de 2026-12-11). `GET /clientes` agrupa, pelo nome normalizado, os nomes gravados em eventos e orçamentos. Não há `POST /clientes`: o cliente passa a existir quando um evento ou orçamento é criado com o nome dele.
- **Duplicidade:** responde 409 `duplicado` com o id existente nos dois casos abaixo:
  - evento do mesmo cliente, na mesma empresa e no mesmo dia, que não esteja cancelado;
  - orçamento idêntico ainda em Simulação.
- **Dados internos** ficam fora das respostas: custos de copeira/assador, margens, chave Pix e caminho do contrato.

## 3. Protocolo

- `Authorization: Bearer anj_<prefixo>_<segredo>` em todas as chamadas.
- **POST:** envie `Content-Type: application/json` e `Idempotency-Key`. Use um valor novo por operação (um UUID, por exemplo) e reutilize-o nas novas tentativas da mesma operação.
  - A repetição com o mesmo corpo devolve exatamente a resposta original, com o cabeçalho `Idempotent-Replayed: true`.
  - A mesma chave com corpo diferente dá 422.
  - Respostas de erro não ficam guardadas: depois de corrigir o corpo, pode repetir a mesma chave.
- **Erros:** sempre no formato `{ "erro": { "codigo", "mensagem", "detalhes"? } }`. Decida pelo `codigo`.
- **Limites:** 120 requisições/min por token, 30 escritas/min por token, 300/min por IP e corpo de até 64 KB. Acima disso a API responde 429 com `Retry-After`.
- **Datas:** `dataEvento` vai como `AAAA-MM-DDTHH:MM`, no horário de Curitiba e sem fuso. Valores em reais, com até 2 casas.

## 4. Exemplos (dados fictícios)

```bash
URL=https://api.techstartsummit.com.br/api/integracao/v1
TOKEN=anj_...            # do cofre do Muse; nunca em código ou log

curl -s "$URL/disponibilidade?data=2027-03-20" -H "Authorization: Bearer $TOKEN"

curl -s -X POST "$URL/eventos" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"empresaId":1,"cliente":"Mariana Exemplo da Silva","status":"orcado",
       "dataEvento":"2027-03-20T12:00","telefone":"+55 41 90000-0001",
       "qtdAdultos":80,"qtdCriancasAte5":6,"qtdCriancas5a10":10,"precoPessoa":89.9}'

curl -s -X POST "$URL/orcamentos" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"empresaId":2,"clienteNome":"Carlos e Ana Exemplo","qtdAdultos":120,"valorNegociado":6500}'
```

Há mais exemplos, de corpo e de resposta, em cada operação do `openapi.json`.

## 5. Ambiente de teste (sem tocar em produção)

Não existe staging: o `.env` aponta para produção. O teste usa um Postgres **descartável e local**. Este caminho foi validado no Windows do Pedro, onde o encaminhamento de portas do Docker Desktop não responde.

```bash
# 1. Banco descartável (binários do PostgreSQL 18 já instalados)
initdb -D "$TEMP/pg-teste" -U teste --auth=trust -E UTF8 --locale=C
pg_ctl -D "$TEMP/pg-teste" -o "-p 5437 -c listen_addresses=127.0.0.1" -l "$TEMP/pg-teste.log" start
createdb -h 127.0.0.1 -p 5437 -U teste anjos_api_teste
export PGCLIENTENCODING=UTF8   # obrigatório no Windows: sem isso os enums com acento ficam corrompidos
for f in drizzle/0*.sql; do psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 5437 -U teste -d anjos_api_teste -f "$f"; done
psql -h 127.0.0.1 -p 5437 -U teste -d anjos_api_teste -c \
  "INSERT INTO empresas (nome) VALUES ('Buffet Senhor Churrasco'),('Anjos Cerimonial'),('Em Plena Natureza Chácara de Eventos')"

# 2. Credencial de teste (o token sai uma única vez no stdout; guarde no cofre do Muse de teste)
export DATABASE_URL=postgresql://teste@127.0.0.1:5437/anjos_api_teste
npx tsx scripts/integracao-token.ts criar --nome "Muse — teste" --sistema muse \
  --escopos clientes:ler,eventos:ler,agenda:ler,orcamentos:ler,eventos:escrever,orcamentos:escrever \
  --expira-em-dias 30

# 3. App apontando só para o banco de teste
npm run build
DATA_SOURCE=oracle npx next start -H 127.0.0.1 -p 3099

# 4. Testes automáticos de ponta a ponta (apagam e recriam os dados DESTE banco)
TEST_DATABASE_URL=$DATABASE_URL npx vitest run src/app/api/integracao src/lib/integracao
```

O CLI mostra em que banco vai agir (`Banco: host:porta/nome`) antes de gravar. Confira essa linha.

## 6. Publicação pelo Cloudflare Tunnel (ainda não feita)

Usa só o plano gratuito da Cloudflare: nenhum serviço é contratado. Os passos 1, 2 e 6 precisam do Pedro, porque envolvem login na conta Cloudflare, mudança no servidor de produção e mudança no banco.

1. Domínio com DNS na Cloudflare. Escolha o hostname, por exemplo `api.<dominio>`.
2. No servidor Oracle:
   - instale o `cloudflared` pelo repositório oficial da Cloudflare;
   - rode `cloudflared tunnel login` (abre o navegador para o Pedro autorizar);
   - rode `cloudflared tunnel create anjos-integracao`;
   - rode `cloudflared tunnel route dns anjos-integracao api.techstartsummit.com.br`.
3. Copie `deploy/cloudflared/config.example.yml` para `~/.cloudflared/config.yml` e preencha o id do túnel e o hostname. Só `/api/integracao/v1/*` vai para o app; o resto responde 404 na borda.
4. No `ecosystem.config.js` do Oracle (fora do Git), acrescente:
   - `INTEGRACAO_HOST_PUBLICO=api.techstartsummit.com.br`, a segunda barreira do `src/proxy.ts`;
   - `INTEGRACAO_URL_PUBLICA=https://api.techstartsummit.com.br/api/integracao/v1`, a URL que aparece na OpenAPI.
5. Rode `sudo cloudflared service install` para o túnel subir com o servidor.
6. Ordem de produção:
   1. migração 0017, com o SQL mostrado ao Pedro antes (skill `alterar-banco` §2.6);
   2. deploy do app;
   3. túnel;
   4. token de produção, criado com `DATABASE_URL` de produção.

O banco (5432), as telas do ERP, o NocoDB e o worker do WhatsApp **não** passam pelo túnel. Continuam só na Tailscale. A borda da Cloudflare entrega HTTPS, e o trecho cloudflared → app roda dentro do próprio servidor (127.0.0.1).

## 7. Revogação e rotação

```bash
npx tsx scripts/integracao-token.ts listar
npx tsx scripts/integracao-token.ts revogar --id 3                            # para de valer na hora
npx tsx scripts/integracao-token.ts rotacionar --id 3 --convivencia-minutos 1440
```

A rotação cria um token novo com os mesmos escopos e mantém o antigo válido por mais 24 h (o padrão), para o Muse trocar sem parar. Com `--convivencia-minutos 0`, o antigo expira na hora. No banco fica só o hash SHA-256: um token perdido não pode ser recuperado, só substituído.

## 8. Auditoria

Toda requisição gera uma linha em `integracao_auditoria`, inclusive as recusadas. A linha guarda token, rota, operationId, status, IP, Idempotency-Key, recurso criado, corpo dos POST e motivo da recusa. O token nunca é gravado.

```sql
SELECT criado_em, t.sistema, a.metodo, a.rota, a.status_http, a.recurso_tipo, a.recurso_id
  FROM integracao_auditoria a LEFT JOIN integracao_tokens t ON t.id = a.token_id
 ORDER BY a.id DESC LIMIT 50;
```
