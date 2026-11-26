# Backend image (Render / Railway / any container host). The frontend deploys separately (Vercel).
FROM node:20-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y git && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY shared ./shared
COPY backend/package.json ./backend/
RUN npm ci --omit=dev -w shared -w backend && npx playwright install --with-deps chromium
COPY backend ./backend
ENV NODE_ENV=production PORT=4000
EXPOSE 4000
CMD ["node", "backend/src/server.js"]
