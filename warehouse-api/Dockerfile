FROM python:3.14-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

COPY requirements.lock ./

RUN pip install --no-cache-dir -r requirements.lock

RUN groupadd --system warehouse && \
    useradd --system --gid warehouse warehouse

COPY src/ ./src/

USER warehouse

EXPOSE 8000

CMD ["uvicorn", "src.server:application", "--host", "0.0.0.0", "--port", "8000"]