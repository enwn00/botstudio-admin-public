# Next.js(React) 개발 서버 — Node.js 26 LTS
FROM node:26.13.1-bookworm-slim

WORKDIR /app
COPY entrypoint.sh /usr/local/bin/app-entrypoint
RUN chmod +x /usr/local/bin/app-entrypoint

EXPOSE 3000
ENTRYPOINT ["app-entrypoint"]
CMD ["npm", "run", "dev", "--", "--hostname", "0.0.0.0", "--port", "3000"]
