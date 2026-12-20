FROM docker.1ms.run/node:lts-alpine

WORKDIR /app

COPY server.js index.html manifest.json sw.js /app/
COPY portal /app/portal
COPY gomoku /app/gomoku
COPY xiangqi /app/xiangqi
COPY ludo /app/ludo
COPY assets /app/assets

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=3s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:80/healthz || exit 1

CMD ["node", "server.js"]
