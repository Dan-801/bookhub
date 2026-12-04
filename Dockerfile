# Imagem da STAYVILE para o EasyPanel: a API e o site, que a API serve no mesmo endereço.
#
# Fica na raiz do repositório porque precisa das duas pastas: apps/api e apps/web.
# A configuração (banco, chave do RAWG) chega pelas variáveis do serviço no EasyPanel,
# nunca pela imagem. Ver docs/runbooks/deploy-easypanel.md.

FROM node:24-alpine

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000

WORKDIR /app/apps/api

# Primeiro só as dependências: enquanto o package-lock não muda, o build reaproveita esta camada.
COPY apps/api/package.json apps/api/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Só o que roda em produção: sem testes, sem scripts de banco e sem o script senha-dev.
COPY apps/api/src ./src
COPY apps/web/index.html /app/apps/web/index.html
COPY apps/web/css /app/apps/web/css
COPY apps/web/js /app/apps/web/js

# Os arquivos ficam do root e só de leitura para o processo, que roda sem ser root.
USER node
EXPOSE 3000

# Direto no node (sem npm) para o SIGTERM do deploy chegar na API, que fecha o pool com calma.
CMD ["node", "src/server.js"]
