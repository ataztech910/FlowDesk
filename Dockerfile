FROM node:26-bookworm-slim
WORKDIR /app
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY --chown=node:node server ./server
RUN mkdir -p /app/.flowdesk-data && chown node:node /app/.flowdesk-data
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4312 AGENT_RUNTIME=api-key
USER node
EXPOSE 4312
CMD ["node", "server/server.mjs"]
