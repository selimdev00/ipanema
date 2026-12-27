FROM node:22-slim
WORKDIR /app
ENV PATH="/app/node_modules/.bin:$PATH"
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build
USER node
CMD ["tsx","apps/api/server.ts"]
