# Imagem do app para a VPS. A Vercel não usa este arquivo.
#
# As NEXT_PUBLIC_* são embutidas no build: a imagem de teste e a de produção
# são diferentes. Os segredos entram só na execução, pelo compose.
FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

FROM base AS build
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_FIREBASE_API_KEY
ARG NEXT_PUBLIC_FIREBASE_APP_ID
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
ARG NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID
ARG NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
ARG NEXT_PUBLIC_FIREBASE_VAPID_KEY
# ARG vale como variável de ambiente nos RUN deste estágio.
# Sem estas duas o build passa e o site sai quebrado: melhor falhar aqui.
RUN test -n "$NEXT_PUBLIC_SUPABASE_URL" && test -n "$NEXT_PUBLIC_SUPABASE_ANON_KEY"
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Identifica a versão: quem está com a aba aberta é recarregado ao navegar depois
# de uma troca, em vez de pedir arquivos que não existem mais.
RUN BUILD_STANDALONE=1 NEXT_DEPLOYMENT_ID="v$(date -u +%Y%m%d%H%M%S)" npm run build

FROM base AS run
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
