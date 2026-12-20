FROM python:3.11-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils tesseract-ocr-ita tesseract-ocr-eng tesseract-ocr antiword catdoc python3-xlrd python3-pil python3-defusedxml fonts-freefont-ttf && rm -rf /var/lib/apt/lists/*
COPY reader.py /reader.py
USER 1000:1000
ENV OMP_THREAD_LIMIT=1
ENTRYPOINT ["/usr/bin/python3","-B","/reader.py"]
