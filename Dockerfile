FROM node:22-bookworm-slim
ENV NODE_ENV=production PYTHONUNBUFFERED=1 HOME=/home/node
RUN apt-get update && apt-get install -y --no-install-recommends \
    libreoffice-writer libreoffice-calc libreoffice-impress libreoffice-draw \
    python3 python3-pip python3-venv fonts-liberation fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY companion/requirements.txt /tmp/requirements.txt
RUN python3 -m venv /opt/fileflow-venv && /opt/fileflow-venv/bin/pip install --no-cache-dir -r /tmp/requirements.txt
ENV PYTHON=/opt/fileflow-venv/bin/python
COPY --chown=node:node . .
RUN npm run build
USER node
EXPOSE 10000
CMD ["node","serve.mjs"]
