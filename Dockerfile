# Oficiální LTS image; alpine varianta drží image malý.
FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

# Nejdřív jen manifesty, aby se vrstva s dependencies cachovala.
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=node:node server.js ./
COPY --chown=node:node src ./src
COPY --chown=node:node public ./public

# Aplikace žádná data na disk nezapisuje, není třeba root oprávnění.
USER node

EXPOSE 3000

# Node má vestavěný fetch, není třeba instalovat curl.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health/ready').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

# Exec forma => Node dostává SIGTERM/SIGINT přímo (PID 1 v kontejneru).
CMD ["node", "server.js"]
