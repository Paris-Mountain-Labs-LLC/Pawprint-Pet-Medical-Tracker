FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DATA_DIR=/data PORT=8080 BIND=0.0.0.0
WORKDIR /app
COPY server.py care.py sync.py backup.py index.html styles.css illustration.png bundle.js NOTICE.txt ./
RUN mkdir -p /data && chown 10001 /data
USER 10001
EXPOSE 8080
CMD ["python", "server.py"]
