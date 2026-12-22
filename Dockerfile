# K-Bridge VN — 운영 이미지 (dev-svr-1 Docker). 사용법: deploy/README.md
# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# 의존성 (postinstall에서 prisma generate를 하므로 스키마를 먼저 복사)
FROM base AS deps
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

# 빌드 + 마이그레이션·시드 실행용 (compose의 migrate 서비스가 이 단계를 쓴다)
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_OUTPUT=standalone
RUN npx prisma generate && npm run build

# 실행 이미지: standalone 서버만
FROM base AS runner
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils unzip tesseract-ocr tesseract-ocr-kor tesseract-ocr-vie && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
RUN groupadd --system --gid 1001 nodejs && useradd --system --uid 1001 --gid nodejs nextjs
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# 비밀값은 이미지에 넣지 않는다 (.env는 .dockerignore로 제외, 실행 시 환경 변수로 주입)
RUN rm -f .env .env.production
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
