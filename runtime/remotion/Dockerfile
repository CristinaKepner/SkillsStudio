FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium ca-certificates fonts-noto-cjk && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/motion
RUN npm init -y && npm install --save-exact @remotion/bundler@4.0.549 @remotion/renderer@4.0.549 remotion@4.0.549 react@19.2.0 react-dom@19.2.0 && ln -s /opt/motion/node_modules /node_modules
COPY render.cjs /opt/motion/render.cjs
USER node
