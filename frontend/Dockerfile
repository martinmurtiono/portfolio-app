# Build from the repository root (the workspace lockfile lives there):
#   docker build -f frontend/Dockerfile .

# --- Build stage ---
FROM node:24-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY frontend/package.json frontend/
COPY backend/package.json backend/
RUN npm ci -w frontend --no-fund --no-audit

COPY frontend frontend
RUN npm run build -w frontend

# --- Serve stage ---
FROM nginx:1.27-alpine
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY frontend/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
