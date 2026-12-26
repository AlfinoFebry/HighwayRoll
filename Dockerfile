FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev --ignore-scripts --no-audit --no-fund
COPY index.html vite.config.js ./
COPY server ./server
COPY src ./src
COPY public ./public
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4173
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules/ws ./node_modules/ws
COPY --from=build /app/dist ./dist
COPY server/index.js server/assets.js server/races.js ./server/
COPY deploy/check.mjs ./deploy/
COPY src/course.js src/simulation.js src/contacts.js src/loadout.js src/frames.js ./src/
USER node
EXPOSE 4173
HEALTHCHECK --interval=15s --timeout=4s --start-period=5s --retries=3 \
  CMD ["node","-e","fetch('http://127.0.0.1:4173/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server/index.js"]
