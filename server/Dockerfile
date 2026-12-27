FROM node:22-alpine
WORKDIR /app
RUN npm install -g pnpm@12.30.1
COPY package.json pnpm-lock.yaml ./
RUN printf "allowBuilds:\n  '@parcel/watcher': true\n  bcrypt: true\n  msgpackr-extract: true\n" > pnpm-workspace.yaml \
 && pnpm install --prod --frozen-lockfile
COPY config ./config
COPY controller ./controller
COPY engine ./engine
COPY middleware ./middleware
COPY middlewares ./middlewares
COPY models ./models
COPY queues ./queues
COPY routes ./routes
COPY services ./services
COPY sockets ./sockets
COPY src ./src
COPY utils ./utils
COPY index.js worker.js ./
EXPOSE 5000
CMD ["node", "index.js"]
