FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DATA_DIR=/data PORT=8080 BIND=0.0.0.0
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils tesseract-ocr tesseract-ocr-eng tesseract-ocr-osd \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir Pillow==12.1.1
WORKDIR /app
COPY server.py document_ocr.py ai.py care.py sync.py backup.py index.html styles.css illustration.png bundle.js vet-pdf.js NOTICE.txt ./
# Archives extracted under umask 077 can leave root-owned app files at 0600.
ARG APP_USER=10001:10001
RUN chmod 0444 /app/* && mkdir -p /data && chown "$APP_USER" /data && chmod 0700 /data
USER ${APP_USER}
RUN python -c "import os,tempfile; assert os.getuid()!=0; tempfile.NamedTemporaryFile(dir='/data').close()"
RUN python -c "from pathlib import Path; import server, care, sync, backup; assert all(p.open('rb').read(1) for p in Path('/app').iterdir() if p.is_file())"
EXPOSE 8080
CMD ["python", "server.py"]
