# Banco local não conecta

## Sintoma

Uma destas situações:

- `GET /health` responde `503` com `DB_UNAVAILABLE`.
- Ao subir, a API mostra `Não consegui conectar no banco (ECONNREFUSED)`.
- O MySQL não liga, e o log (`mysql-local/mysqld.log`) termina com `The innodb_system data file 'ibdata1' must be writable` ou `Aborting`.

## Causa provável

1. **O MySQL local está desligado.** Ele não é um serviço do Windows, então não liga sozinho com o computador.
2. **Ele foi ligado de novo antes de terminar de desligar.** O processo antigo ainda segura os arquivos de dados (`ibdata1`), e o novo desiste.
3. **O `.env` da raiz está sem as variáveis `DB_*`** ou com valores errados.

## Como resolver

Os caminhos abaixo são os do MySQL local montado em 02/12/2026 (`C:\Users\Usuario\DEVHUB\mysql-local`, versão 8.4.9). Veja a montagem em [apps/api/db/README.md](../../apps/api/db/README.md#banco-local-desenvolvimento).

1. Veja se ele está ligado:

   ```bash
   C:/Users/Usuario/DEVHUB/mysql-local/mysql-8.4.9-winx64/bin/mysqladmin.exe -u root -h 127.0.0.1 ping
   ```

   `mysqld is alive` = ligado (pule para o passo 4).

2. Se não estiver, confira que não sobrou nenhum `mysqld` desligando. O comando abaixo não deve listar nada:

   ```bash
   tasklist | grep -i mysqld
   ```

   Se listar, espere alguns segundos até sumir. A última linha do `mysqld.log` precisa ser `MySQL Server - end`.

3. Ligue o MySQL num terminal que vai ficar aberto:

   ```bash
   C:/Users/Usuario/DEVHUB/mysql-local/mysql-8.4.9-winx64/bin/mysqld.exe --defaults-file="C:/Users/Usuario/DEVHUB/mysql-local/my.ini"
   ```

   Ele está pronto quando o `mysqld.log` mostra `ready for connections`.

4. Confira o `.env` da raiz: `DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_NAME=danidev`, `DB_USER` e `DB_PASSWORD` preenchidos.

5. Chame `http://127.0.0.1:3000/health` de novo. A API reconecta sozinha, sem precisar reiniciar.

Para **desligar** o MySQL com segurança, sem corromper os dados:

```bash
C:/Users/Usuario/DEVHUB/mysql-local/mysql-8.4.9-winx64/bin/mysqladmin.exe -u root -h 127.0.0.1 shutdown
```
