FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json admin.js app.js auth.js companies.js db.js places.js regions.js server.js 001.sql 002.sql 003.sql workflows.js projects.js jobs.js qualify.js ./
USER node
EXPOSE 3000
CMD ["node","server.js"]
