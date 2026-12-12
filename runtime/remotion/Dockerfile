FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium git ca-certificates fonts-noto-cjk && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/motion
RUN npm init -y && npm install --save-exact @anthropic-ai/claude-code@2.1.326 @remotion/bundler@4.0.549 @remotion/renderer@4.0.549 remotion@4.0.549 react@19.2.0 react-dom@19.2.0 && ln -s /opt/motion/node_modules /node_modules
ENV PATH=/opt/motion/node_modules/.bin:$PATH
COPY render.cjs /opt/motion/render.cjs
RUN mkdir -p /work/shots /work/shared /home/node/.claude && chown -R node:node /work /home/node/.claude
WORKDIR /work
USER node
