# The Playwright image carries every shared library Chromium needs, plus the
# matching browser build. The tag MUST track the playwright version pinned in
# server/package.json, or the library and the browser revision disagree.
FROM mcr.microsoft.com/playwright:v1.62.1-noble AS base

# FFmpeg/FFprobe are required: they measure narration length and build the video.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

# ---------------------------------------------------------------- deps + build
FROM base AS build
ENV NODE_ENV=development
COPY package.json package-lock.json* ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci

COPY . .
RUN npm run build

# ------------------------------------------------------------------- runtime
FROM base AS runtime
ENV NODE_ENV=production \
    PORT=8797 \
    HOST=0.0.0.0 \
    STORAGE_DIR=/data

COPY package.json package-lock.json* ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --omit=dev --workspace server --include-workspace-root \
    && npm cache clean --force

COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/web/dist ./web/dist

# Generated media lives outside the image; mount a volume here.
RUN mkdir -p /data && chown -R pwuser:pwuser /data /app
VOLUME ["/data"]
USER pwuser

EXPOSE 8797
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8797)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/dist/index.js"]
