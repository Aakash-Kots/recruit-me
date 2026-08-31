# Standalone Bun Hono + Inngest server (:4000).
# The Next.js web app deploys separately (e.g. Vercel).
FROM oven/bun:1 AS base
WORKDIR /app

# Install dependencies
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

# Copy source
COPY . .

ENV PORT=4000
EXPOSE 4000

CMD ["bun", "scripts/dev/run-server.ts"]
