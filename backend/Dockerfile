# syntax=docker/dockerfile:1
FROM node:24-alpine AS builder

WORKDIR /app

# Install exactly the locked dependency graph.
COPY package.json package-lock.json ./
RUN npm ci

# Generate the Prisma client and compile the API.
COPY . .
RUN npx prisma generate && npm run build

FROM node:24-alpine AS runtime

ENV NODE_ENV=production
WORKDIR /app

RUN addgroup -S haretna && adduser -S -G haretna haretna

COPY --from=builder --chown=haretna:haretna /app/package.json /app/package-lock.json ./
COPY --from=builder --chown=haretna:haretna /app/node_modules ./node_modules
COPY --from=builder --chown=haretna:haretna /app/dist ./dist
COPY --from=builder --chown=haretna:haretna /app/prisma ./prisma
COPY --from=builder --chown=haretna:haretna /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder --chown=haretna:haretna /app/scripts ./scripts
COPY --from=builder --chown=haretna:haretna /app/tsconfig.json ./tsconfig.json

# Durable uploads: public media and private evidence are separate roots on the
# mounted volume. The demo seed is intentionally absent from the image.
RUN mkdir -p /var/lib/haretna/uploads/public /var/lib/haretna/uploads/private \
    && chown -R haretna:haretna /var/lib/haretna

USER haretna

EXPOSE 3000

CMD ["npm", "run", "start:prod"]
