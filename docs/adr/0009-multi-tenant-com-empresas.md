# ADR 0009 - Multi-tenant com empresas, papel por empresa e empresa ativa na sessão

## Status
Aceito. Muda as permissões do [ADR 0003](0003-marketplace-jogos-com-dono.md) (o `admin` passa a ser por empresa) e a sessão do [ADR 0004](0004-autenticacao-sessao-no-banco.md) (guarda a empresa ativa).

## Contexto
Até aqui a STAYVILE era uma plataforma só: todo usuário via todos os jogos, e o papel (`member` ou `admin`) ficava em `users.role`. As empresas estavam em "Fora do escopo do MVP" no `rotas.md`.

Em 03/12/2026 a modelagem foi avaliada no curso, com estes pontos descontados:

- `users` tinha `role`, em vez de seguir a estrutura de vínculo entre usuário e empresa.
- Não havia tabela de empresas, e **o sistema precisa ser multi-tenant**: cada empresa tem a sua base, separada das outras.

Na STAYVILE, uma empresa é uma locadora, um clube ou uma loja que usa a plataforma. Cada empresa tem os seus membros, anúncios, aluguéis, mensalidades e compras. A mesma pessoa pode participar de mais de uma empresa, com papéis diferentes em cada uma.

## Decisão

### 1. Banco único, com `company_id` nas tabelas de dados
Todas as empresas ficam no mesmo banco. As tabelas de dados (`games`, `loans`, `loan_payments`, `purchases`) ganham a coluna `company_id`, e **toda consulta da API filtra pela empresa ativa**.

Ficam fora da separação:

- **`users`**: a conta é da pessoa, não da empresa. O e-mail continua único no sistema todo, e a mesma senha serve para todas as empresas.
- **`genres`**: são os 19 gêneros do RAWG, um catálogo de referência igual para todos.

### 2. `company_users`: vínculo N:N, com o papel em cada empresa
`company_users (company_id, user_id, role)` liga pessoas e empresas, e `role` (`member` ou `admin`) sai de `users`. Ana pode ser `admin` da Locadora Pixel e `member` do Clube do Cartucho.

- Sair de uma empresa preenche `company_users.deleted_at`, sem apagar a linha, porque os aluguéis e as compras antigos continuam apontando para o vínculo. Quem volta para a empresa reaproveita a mesma linha.
- **A empresa nunca fica sem admin.** O último admin não sai nem perde o papel.

### 3. O banco garante que os dados não se misturam entre empresas
As FKs entre tabelas de dados são compostas e levam o `company_id` junto:

- `games (company_id, owner_id)` → `company_users (company_id, user_id)`: só um membro da empresa anuncia nela.
- `loans (company_id, game_id)` → `games (company_id, id)`: só se aluga jogo da mesma empresa.
- O mesmo padrão vale para quem alugou, quem comprou, quem marcou o pagamento e para o aluguel de onde veio cada pagamento e cada compra.

Assim, mesmo com um erro na API, o banco recusa um aluguel na empresa A de um jogo da empresa B (`ERROR 1452`). O `testes.sql` tem esses casos.

### 4. A empresa ativa fica na sessão
- O login recebe `company_id` (opcional). Quem tem uma empresa só entra direto nela, e quem tem várias escolhe depois. `PUT /auth/company` troca a empresa ativa sem sair da conta.
- `sessions.company_id` guarda a empresa ativa, e a FK `(company_id, user_id)` → `company_users` garante que ela é uma empresa da pessoa.
- As rotas continuam `/games`, `/loans`, `/purchases`, sem a empresa no caminho: a empresa vem da sessão.
- As rotas da empresa (membros, jogos, aluguéis) exigem uma empresa ativa. Sem ela, a resposta é `403 NO_ACTIVE_COMPANY`.

## Alternativas consideradas
- **Um banco por empresa**
  - Prós: separação total. Um erro de filtro não vaza dados, e dá para fazer backup e apagar uma empresa inteira.
  - Contras: cada empresa nova exige criar banco e rodar o schema, toda mudança de schema roda em todos os bancos, e a API precisa de uma conexão por empresa. O usuário do serviço no EasyPanel não tem permissão para criar bancos. É desproporcional para o projeto.
- **Um usuário pertence a uma só empresa** (`users.company_id`)
  - Prós: mais simples, sem tabela de vínculo e sem escolha de empresa no login.
  - Contras: quem participa de duas empresas precisaria de duas contas com e-mails diferentes, e a avaliação pede a estrutura de vínculo entre usuário e empresa.
- **Empresa no caminho da rota** (`/companies/:id/games`)
  - Prós: a URL mostra a empresa, e dá para usar várias empresas ao mesmo tempo em abas diferentes.
  - Contras: toda rota repete o `company_id` e precisa conferir o vínculo. Com a empresa na sessão, a checagem fica num middleware só, e os caminhos do `rotas.md` não mudam.

## Consequências
- As rotas novas são `/companies` e `/members`, mais o `PUT /auth/company`. As de usuários mudam, porque `users` não tem mais papel. A pessoa cuida só da própria conta (`/users/me`), e o admin cuida dos membros da empresa ativa (`/members`).
- A suspensão por falta de pagamento passa a ser **por empresa**: quem está com aluguel atrasado na empresa A continua alugando normalmente na empresa B.
- Um registro de outra empresa responde `404`, não `403`, para não revelar que existe.
- Toda consulta nova precisa filtrar por `company_id`. As FKs compostas pegam o erro na gravação, mas não na leitura. Os testes de cada rota precisam ter um caso com duas empresas.
- Ainda não existe "admin da plataforma", acima das empresas. Criar empresa é aberto a qualquer usuário logado, que vira o primeiro admin dela.
