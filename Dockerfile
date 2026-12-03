# Lemma — immagine per Dokploy (o qualsiasi host Docker). Nessuna dipendenza npm.
FROM node:22-alpine
WORKDIR /app
COPY prototype/ ./
ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data
# Account dei clienti: monta un volume persistente su /data, altrimenti si perdono a ogni deploy.
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "server.js"]
