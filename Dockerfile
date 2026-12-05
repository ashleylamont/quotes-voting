# Keep the existing Fly mount/port layout while upgrading to Node 24 LTS.
FROM node:24-bookworm-slim AS base
WORKDIR /myapp
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl sqlite3 \
    && rm -rf /var/lib/apt/lists/*

FROM base AS deps
# better-sqlite3 may need to build a native binding.
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --include=dev

FROM deps AS build
COPY . .
RUN npm run db:generate && npm run build
RUN npm prune --omit=dev

FROM base AS runtime
ENV NODE_ENV=production \
    DATABASE_URL=file:/data/sqlite.db \
    PORT=8080
COPY --from=build /myapp/node_modules ./node_modules
COPY --from=build /myapp/build ./build
COPY --from=build /myapp/package.json ./package.json
COPY --from=build /myapp/prisma ./prisma
COPY --from=build /myapp/prisma.config.ts ./prisma.config.ts
COPY --from=build /myapp/app/database-url.server.ts ./app/database-url.server.ts
COPY --from=build /myapp/start.sh ./start.sh
RUN printf '#!/bin/sh\nexec sqlite3 "${DATABASE_URL#file:}"\n' > /usr/local/bin/database-cli \
    && chmod +x /usr/local/bin/database-cli
EXPOSE 8080
ENTRYPOINT ["./start.sh"]
