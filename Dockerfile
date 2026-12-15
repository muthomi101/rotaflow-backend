FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
# Schema must be present before `npm ci`: the postinstall script runs
# `prisma generate`, which fails without it.
COPY prisma ./prisma
RUN npm ci

COPY tsconfig*.json ./
COPY src ./src
RUN npm run build

ENV NODE_ENV=production
EXPOSE 5000
USER node
CMD ["node", "dist/server.js"]
