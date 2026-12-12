# FamilyVault API image. Build from the repository root:
#   docker build -t familyvault-api .
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages/contract/package.json packages/contract/
COPY packages/crypto/package.json packages/crypto/
COPY apps/api/package.json apps/api/
COPY apps/mobile/package.json apps/mobile/
RUN npm ci --workspace @familyvault/api --workspace @familyvault/contract --include-workspace-root --ignore-scripts
COPY packages/contract packages/contract
COPY apps/api apps/api
RUN npm run build -w @familyvault/contract && npm run build -w @familyvault/api \
 && npm prune --omit=dev --workspace @familyvault/api --workspace @familyvault/contract --include-workspace-root

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/packages/contract/package.json /app/packages/contract/openapi.yaml packages/contract/
COPY --from=build /app/packages/contract/dist packages/contract/dist
COPY --from=build /app/apps/api/package.json apps/api/
COPY --from=build /app/apps/api/dist apps/api/dist
USER node
EXPOSE 8080
CMD ["node", "apps/api/dist/main.js"]
