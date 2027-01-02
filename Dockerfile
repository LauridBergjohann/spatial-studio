FROM node:24-alpine AS manifests
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/studio/package.json apps/studio/
COPY apps/delivery/package.json apps/delivery/
COPY packages/analytics-api/package.json packages/analytics-api/
COPY packages/content-api/package.json packages/content-api/
COPY packages/core/package.json packages/core/
COPY packages/publishing/package.json packages/publishing/
COPY packages/storage/package.json packages/storage/

FROM manifests AS runtime-dependencies
RUN npm ci --omit=dev --no-fund --no-audit

FROM manifests AS builder
RUN npm ci --no-fund --no-audit
COPY packages packages
ARG APP
COPY apps/${APP} apps/${APP}
RUN npm run build --workspace apps/${APP}

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
ARG APP
COPY --from=builder /workspace/apps/${APP}/build ./build
COPY --from=builder /workspace/apps/${APP}/package.json ./
COPY --from=runtime-dependencies /workspace/node_modules ./node_modules
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1))"
CMD ["node", "build"]
