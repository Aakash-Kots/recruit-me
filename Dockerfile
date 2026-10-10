# Standalone Bun Hono + Inngest server. Cloud Run injects PORT; locally it is 4000.
# The Next.js web app deploys separately (e.g. Vercel).
FROM oven/bun:1.3.14-slim
WORKDIR /app

# postinstall copies pdf.js assets into public/ for the web app; the server never
# serves them, and scripts/ is not in the image to run it.
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production --ignore-scripts

COPY tsconfig.json ./
COPY src ./src
COPY server ./server
COPY workers ./workers
COPY scripts/dev/run-server.ts ./scripts/dev/run-server.ts

ENV NODE_ENV=production
ENV PORT=4000
EXPOSE 4000

CMD ["bun", "scripts/dev/run-server.ts"]
