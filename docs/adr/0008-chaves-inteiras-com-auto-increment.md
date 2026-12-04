# ADR 0008 - Chaves inteiras com AUTO_INCREMENT

## Status
Aceito. Substitui o [ADR 0001](0001-uuid-ou-serial-nas-chaves.md) e a parte do UUID do [ADR 0002](0002-mysql-como-banco.md).

## Contexto
O ADR 0001 escolheu UUID para todas as chaves, e o ADR 0002 definiu o formato `CHAR(36)`. O argumento era não revelar quantos registros existem e não facilitar a tentativa de ids vizinhos nas URLs (`/loans/13`, `/loans/14`).

Em 03/12/2026 a modelagem foi avaliada no curso, e um dos pontos descontados foi "usar UUID em vez de `id`". O padrão pedido é a chave inteira com autoincremento. A reestruturação multi-tenant ([ADR 0009](0009-multi-tenant-com-empresas.md)) já obriga a recriar todas as tabelas, então trocar o tipo das chaves agora custa pouco.

Na prática, o UUID também pesava:

- Cada chave ocupa 36 bytes e se repete em toda FK e todo índice. Com o `company_id` entrando em várias chaves compostas, isso aumentaria.
- Valores aleatórios espalham os registros pelo índice, o que deixa a inserção e o JOIN mais lentos.
- É ruim de ler e de digitar ao conferir o banco à mão (`testes.sql`, DBeaver).

## Decisão
Todas as tabelas usam **`id INT UNSIGNED NOT NULL AUTO_INCREMENT`** como chave primária, e as FKs são `INT UNSIGNED`. A exceção é `game_genres`, que continua com a chave composta `(game_id, genre_id)`: é só uma ligação, sem dados próprios.

- O banco gera o `id`. A API lê o número gerado no resultado do `INSERT` (`insertId`).
- Um `id` no caminho precisa ser um inteiro maior que 0. Qualquer outra coisa (`abc`, `0`, `-1`, `1.5`) retorna `400`.
- `INT UNSIGNED` vai até cerca de 4 bilhões, muito acima do volume do projeto. O mysql2 devolve esse tipo como `number` do JavaScript, sem perder precisão.

## Alternativas consideradas
- **Manter o UUID** (justificar no ADR)
  - Prós: nada muda na API e o argumento do ADR 0001 continua valendo.
  - Contras: vai contra o padrão pedido pela avaliação e mantém o custo de espaço e de leitura.
- **`id` inteiro na chave e uma coluna `uuid` pública** (o inteiro só dentro do banco, o UUID nas URLs)
  - Prós: JOIN leve e URL sem número sequencial.
  - Contras: duas identidades por registro, e toda rota precisa traduzir o `uuid` para o `id`. É mais complexidade do que o projeto precisa.
- **`BIGINT`**
  - Prós: limite praticamente infinito.
  - Contras: o dobro do espaço, e o mysql2 pode devolver texto em vez de número para valores grandes. O `INT UNSIGNED` sobra para o volume previsto.

## Consequências
- Mais simples de ler, conferir e testar: `WHERE id = 3` no lugar de um UUID de 36 caracteres. O seed usa ids fixos, e as consultas do `testes.sql` ficam legíveis.
- Os ids nas URLs são sequenciais: dá para estimar quantos registros existem e tentar o vizinho. **Quem protege os dados é a checagem de permissão**, como já era com o UUID. Toda rota confere que o registro é da empresa ativa e que o usuário tem acesso. Um registro de outra empresa responde `404`, para não revelar que existe.
- O id só existe depois do `INSERT`. Quando um registro depende de outro na mesma operação (empresa e o primeiro admin), a API grava os dois numa transação e usa o `insertId` do primeiro.
- O ADR 0001 fica como histórico. Este ADR também substitui a parte do UUID do ADR 0002: `CHAR(36)`, `DEFAULT (UUID())` e UUID v4 gerado pela API.
