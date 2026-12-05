FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=5000 \
    DB_SSL_MODE=verify-full \
    PRESCRIPTION_STORAGE_DIR=/var/lib/medimate/prescriptions \
    ENABLE_LOCAL_PRESCRIPTION_UPLOAD=false \
    ENABLE_PRESCRIPTION_UPLOAD=false

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=node:node src ./src
COPY --chown=node:node database/migrations ./database/migrations
RUN install -d -m 700 -o node -g node /var/lib/medimate/prescriptions

USER node

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:5000/api/health').then((response) => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
