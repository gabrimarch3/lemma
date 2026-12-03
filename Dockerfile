# Lemma — immagine per Dokploy (o qualsiasi host Docker).
# Node 22 esegue direttamente il TypeScript (type stripping): nessun passo di build.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src/ ./src/
COPY public/ ./public/
COPY locales/ ./locales/
COPY guide/ ./guide/
# Nessun dato nel container: account e segreti stanno in PostgreSQL (DATABASE_URL).
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
# Le migrazioni del database partono da sole all'avvio.
CMD ["node", "src/main.ts"]
