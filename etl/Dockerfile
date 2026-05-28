FROM eclipse-temurin:17-jre-jammy

# Agregar Python encima de la imagen Java de Ubuntu 22.04
RUN apt-get update && apt-get install -y --no-install-recommends \
        python3 \
        python3-pip \
        curl \
    && rm -rf /var/lib/apt/lists/*

ENV PYSPARK_PYTHON=python3

RUN pip3 install --no-cache-dir \
    pyspark==3.5.3 \
    psycopg2-binary==2.9.9 \
    bcrypt==4.2.0 \
    kaggle==1.6.14

WORKDIR /app
COPY etl_job.py .

VOLUME ["/data"]

CMD ["python3", "etl_job.py"]
