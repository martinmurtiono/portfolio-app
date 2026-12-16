# Build from the repository root (the workspace lockfile lives there):
#   docker build -f backend/Dockerfile .
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci -w backend --omit=dev --no-fund --no-audit

COPY backend/src backend/src
# The chat database (question counts) lives in a volume at /data (see docker-compose.yml); it must belong to the app's user.
RUN mkdir -p /data && chown node:node /data

USER node
WORKDIR /app/backend
EXPOSE 3000
CMD ["node", "src/index.ts"]
