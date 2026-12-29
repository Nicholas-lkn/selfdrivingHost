# Everything training needs, in one image that runs the same on any machine with Docker.
FROM python:3.13-slim

WORKDIR /app
ENV PYTHONUNBUFFERED=1 HF_HOME=/app/base

# Slow, rarely changing steps come first, so Docker can reuse them when only our code changes.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Store the base network inside the image, so a run needs no downloads.
COPY detector/__init__.py detector/base.py detector/
RUN python -m detector.base
ENV HF_HUB_OFFLINE=1

COPY detector detector
ENTRYPOINT ["python", "-m", "detector.train"]
