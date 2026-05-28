"""
NovaMarket ETL + Analytics — Kaggle → PySpark → PostgreSQL

Flujo:
  1. Carga productos desde Kaggle (ETL)
  2. Computa scores de demanda con PySpark (Analytics)
  3. Almacena ambos resultados en PostgreSQL
"""

import os, sys, time, json, subprocess
import bcrypt, psycopg2
from pyspark.sql import SparkSession
from pyspark.sql.functions import col, regexp_replace, when, split, lit, trim, avg, rank
from pyspark.sql.types import FloatType, IntegerType, StructType, StructField, StringType
from pyspark.sql.window import Window

# ─── Config ───────────────────────────────────────────────────────────────────
DB_CONFIG = {
    "host":     os.environ.get("DB_HOST",     "postgres"),
    "user":     os.environ.get("DB_USER",     "novamarket"),
    "password": os.environ.get("DB_PASSWORD", "novamarket123"),
    "dbname":   os.environ.get("DB_NAME",     "novamarket"),
}
DATA_PATH      = os.environ.get("DATA_PATH", "/data/amazon.csv")
KAGGLE_DATASET = "lokeshparab/amazon-product-dataset"
MAX_PRODUCTS   = int(os.environ.get("MAX_PRODUCTS", "500"))

CATEGORY_MAP = {
    "electronics": "Electrónica", "computers": "Electrónica", "accessories": "Electrónica",
    "clothing": "Ropa",           "fashion":   "Ropa",        "shoes": "Ropa",
    "home":     "Hogar",          "kitchen":   "Hogar",       "appliances": "Hogar",
    "grocery":  "Alimentos",      "food":      "Alimentos",
    "books":    "Libros",
    "sports":   "Deportes",       "outdoors":  "Deportes",    "fitness": "Deportes",
    "toys":     "Juguetes",       "games":     "Juguetes",
    "health":   "Salud y Belleza","beauty":    "Salud y Belleza",
}

# ─── DB helpers ───────────────────────────────────────────────────────────────
def pg_connect():
    return psycopg2.connect(**DB_CONFIG)

def wait_for_postgres(retries=30, delay=5):
    for i in range(1, retries + 1):
        try:
            pg_connect().close()
            print("[ETL] PostgreSQL listo.")
            return True
        except Exception:
            print(f"[ETL] Esperando PostgreSQL… ({i}/{retries})")
            time.sleep(delay)
    return False

# ─── Dataset helpers ──────────────────────────────────────────────────────────
def setup_kaggle():
    u = os.environ.get("KAGGLE_USERNAME")
    k = os.environ.get("KAGGLE_KEY")
    if not u or not k:
        return
    d = os.path.expanduser("~/.kaggle")
    os.makedirs(d, exist_ok=True)
    p = os.path.join(d, "kaggle.json")
    with open(p, "w") as f:
        json.dump({"username": u, "key": k}, f)
    os.chmod(p, 0o600)

def ensure_dataset():
    if os.path.isfile(DATA_PATH):
        print(f"[ETL] Dataset encontrado: {DATA_PATH}")
        return DATA_PATH
    data_dir = os.path.dirname(DATA_PATH)
    if os.path.isdir(data_dir):
        csvs = sorted(f for f in os.listdir(data_dir) if f.endswith(".csv"))
        if csvs:
            p = os.path.join(data_dir, csvs[0])
            print(f"[ETL] Usando CSV: {p}")
            return p
    if not os.environ.get("KAGGLE_USERNAME"):
        print("[ETL] ERROR: No se encontró CSV y no hay credenciales de Kaggle.")
        print("       Coloca el archivo en etl/data/ o define KAGGLE_USERNAME y KAGGLE_KEY.")
        sys.exit(1)
    setup_kaggle()
    print(f"[ETL] Descargando dataset '{KAGGLE_DATASET}' desde Kaggle…")
    subprocess.run(["kaggle", "datasets", "download", "-d", KAGGLE_DATASET,
                    "-p", os.path.dirname(DATA_PATH), "--unzip"], check=True)
    return DATA_PATH

def resolve_columns(df):
    m = {}
    for c in df.columns:
        cl = c.lower().strip()
        if ("name" in cl or "title" in cl) and "brand" not in cl: m.setdefault("name", c)
        if "discount" in cl and "price" in cl:                     m.setdefault("discounted_price", c)
        if "actual" in cl and "price" in cl:                       m.setdefault("actual_price", c)
        if cl in ("price", "listprice", "list_price"):             m.setdefault("price", c)
        if "categor" in cl:                                        m.setdefault("category", c)
        if ("rating" in cl or "star" in cl) and "count" not in cl: m.setdefault("rating", c)
        if "img" in cl or "image" in cl:                           m.setdefault("img", c)
        if "descri" in cl or "about" in cl:                        m.setdefault("description", c)
    return m

def map_category(raw, cat_id_map):
    lower = raw.lower() if raw else ""
    for kw, es in CATEGORY_MAP.items():
        if kw in lower:
            return cat_id_map.get(es, 1)
    return 1

# ─── PARTE 1: ETL ─────────────────────────────────────────────────────────────
def run_etl(spark, data_file):
    print(f"[ETL] Leyendo {data_file}…")
    df = spark.read.option("header","true").option("multiline","true").option("escape",'"').csv(data_file)
    print(f"[ETL] Columnas detectadas: {df.columns}")
    print(f"[ETL] Filas brutas: {df.count()}")

    cols = resolve_columns(df)
    name_col  = cols.get("name")
    price_col = cols.get("discounted_price") or cols.get("price")
    orig_col  = cols.get("actual_price") or price_col
    cat_col   = cols.get("category")
    rating_col = cols.get("rating")
    img_col   = cols.get("img")
    desc_col  = cols.get("description")

    if not name_col or not price_col:
        print(f"[ETL] ERROR: columnas insuficientes. Disponibles: {df.columns}")
        sys.exit(1)

    clean = df.select(
        trim(col(name_col)).alias("nombre"),
        regexp_replace(col(price_col),  r"[^\d.]", "").cast(FloatType()).alias("precio"),
        regexp_replace(col(orig_col),   r"[^\d.]", "").cast(FloatType()).alias("precio_original"),
        (trim(col(cat_col))  if cat_col   else lit("Electronics")).alias("categoria_raw"),
        (trim(col(rating_col)).cast(FloatType()) if rating_col else lit(0.0)).alias("rating"),
        (trim(col(img_col))  if img_col   else lit("")).alias("imagen_url"),
        (trim(col(desc_col)) if desc_col  else lit("")).alias("descripcion"),
    )
    clean = (clean
        .filter(col("nombre").isNotNull() & (trim(col("nombre")) != ""))
        .filter(col("precio").isNotNull() & (col("precio") > 0))
        .fillna({"rating": 0.0, "imagen_url": "", "descripcion": "", "precio_original": 0.0})
        .withColumn("rating", when(col("rating") > 5, 5.0).otherwise(col("rating")))
        .limit(MAX_PRODUCTS)
    )
    rows = clean.collect()
    print(f"[ETL] {len(rows)} productos después de limpiar.")
    return rows

# ─── PARTE 2: Analytics con PySpark ──────────────────────────────────────────
def run_analytics(spark):
    """Lee productos de PostgreSQL, calcula scores de demanda y guarda resultados."""
    print("[ETL] Iniciando análisis de demanda con PySpark…")

    conn = pg_connect()
    cur  = conn.cursor()
    cur.execute("""
        SELECT p.id, CAST(p.nombre AS TEXT), CAST(c.nombre AS TEXT) as categoria,
               CAST(p.precio AS FLOAT), CAST(p.precio_original AS FLOAT),
               CAST(p.rating_promedio AS FLOAT), p.stock
        FROM productos p
        LEFT JOIN categorias c ON p.categoria_id = c.id
    """)
    rows = cur.fetchall()
    cur.close()
    conn.close()

    if not rows:
        print("[ETL] Sin productos para analizar.")
        return

    schema = StructType([
        StructField("id",              IntegerType()),
        StructField("nombre",          StringType()),
        StructField("categoria",       StringType()),
        StructField("precio",          FloatType()),
        StructField("precio_original", FloatType()),
        StructField("rating_promedio", FloatType()),
        StructField("stock",           IntegerType()),
    ])
    df = spark.createDataFrame(rows, schema=schema)
    df = df.fillna({"rating_promedio": 0.0, "precio": 0.01, "precio_original": 0.01})

    # Estadísticas por categoría
    cat_stats = df.groupBy("categoria").agg(
        avg("precio").alias("avg_precio_cat"),
        avg("rating_promedio").alias("avg_rating_cat")
    )
    df = df.join(cat_stats, "categoria", "left")

    # Competitividad de precio dentro de la categoría (0.0 – 1.0)
    df = df.withColumn("precio_comp",
        when(col("avg_precio_cat") > 0,
            when(col("precio") / col("avg_precio_cat") < 0.7,  1.00)
            .when(col("precio") / col("avg_precio_cat") < 0.9,  0.80)
            .when(col("precio") / col("avg_precio_cat") < 1.1,  0.60)
            .when(col("precio") / col("avg_precio_cat") < 1.3,  0.35)
            .otherwise(0.15)
        ).otherwise(0.50)
    )

    # Score de demanda: 65% rating normalizado + 35% precio competitivo
    df = df.withColumn("score_demanda",
        (col("rating_promedio") / 5.0) * 0.65 + col("precio_comp") * 0.35
    )

    # Ventas mensuales estimadas
    df = df.withColumn("ventas_estimadas",
        (col("score_demanda") * 200).cast(IntegerType())
    )

    # Clasificación de tendencia
    df = df.withColumn("tendencia",
        when(col("score_demanda") >= 0.70, "alta")
        .when(col("score_demanda") >= 0.45, "media")
        .otherwise("baja")
    )

    # Ranking global
    w = Window.orderBy(col("score_demanda").desc())
    df = df.withColumn("ranking", rank().over(w))

    analytics = df.select(
        "id", "nombre", "categoria", "precio", "rating_promedio",
        "score_demanda", "ventas_estimadas", "tendencia", "ranking"
    ).collect()

    # Guardar en PostgreSQL
    conn = pg_connect()
    cur  = conn.cursor()
    cur.execute("""
        CREATE TABLE IF NOT EXISTS analytics_productos (
            producto_id      INTEGER PRIMARY KEY,
            nombre           VARCHAR(200),
            categoria        VARCHAR(50),
            precio           DECIMAL(10,2),
            rating_promedio  DECIMAL(3,2),
            score_demanda    DECIMAL(8,4),
            ventas_estimadas INTEGER,
            tendencia        VARCHAR(20),
            ranking          INTEGER,
            computed_at      TIMESTAMP DEFAULT NOW()
        )
    """)
    cur.execute("TRUNCATE analytics_productos")
    for r in analytics:
        cur.execute("""
            INSERT INTO analytics_productos
              (producto_id, nombre, categoria, precio, rating_promedio,
               score_demanda, ventas_estimadas, tendencia, ranking)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
        """, (r.id, (r.nombre or "")[:200], r.categoria or "Sin categoría",
              float(r.precio or 0), float(r.rating_promedio or 0),
              float(r.score_demanda or 0), int(r.ventas_estimadas or 0),
              r.tendencia, r.ranking))
    conn.commit()
    cur.close()
    conn.close()
    print(f"[ETL] Analytics completado: {len(analytics)} productos analizados.")

# ─── Main ─────────────────────────────────────────────────────────────────────
def main():
    if not wait_for_postgres():
        print("[ETL] No se pudo conectar a PostgreSQL.")
        sys.exit(1)

    data_file = ensure_dataset()

    spark = (SparkSession.builder
        .appName("NovaMarket ETL + Analytics")
        .master("local[*]")
        .config("spark.sql.shuffle.partitions", "4")
        .getOrCreate())
    spark.sparkContext.setLogLevel("WARN")

    # ── ETL: transformar con Spark ──
    product_rows = run_etl(spark, data_file)

    # ── Cargar productos en PostgreSQL ──
    conn = pg_connect()
    cur  = conn.cursor()

    cur.execute("SELECT id, nombre FROM categorias")
    cat_id_map = {nombre: id_ for id_, nombre in cur.fetchall()}

    hashed_pw = bcrypt.hashpw(b"demo123", bcrypt.gensalt()).decode()
    cur.execute("""
        INSERT INTO usuarios (nombre, email, password, rol)
        VALUES ('Proveedor Demo','demo@novamarket.com',%s,'vendedor')
        ON CONFLICT (email) DO NOTHING RETURNING id
    """, (hashed_pw,))
    row = cur.fetchone()
    if not row:
        cur.execute("SELECT id FROM usuarios WHERE email='demo@novamarket.com'")
        row = cur.fetchone()
    vendor_id = row[0]

    cur.execute("""
        INSERT INTO tiendas (usuario_id,nombre,descripcion,color_primario,color_secundario,slug)
        VALUES (%s,'NovaMarket Oficial','Tienda oficial cargada vía ETL + PySpark','#6366F1','#4338CA','novamarket-oficial')
        ON CONFLICT (slug) DO NOTHING RETURNING id
    """, (vendor_id,))
    row = cur.fetchone()
    if not row:
        cur.execute("SELECT id FROM tiendas WHERE slug='novamarket-oficial'")
        row = cur.fetchone()
    store_id = row[0]
    conn.commit()

    # Idempotente: solo insertar si la tienda no tiene productos aún
    cur.execute("SELECT COUNT(*) FROM productos WHERE tienda_id = %s", (store_id,))
    existing = cur.fetchone()[0]
    if existing == 0:
        inserted = 0
        for r in product_rows:
            cat_id = map_category(r.categoria_raw, cat_id_map)
            precio = round(float(r.precio), 2)
            precio_original = round(float(r.precio_original or r.precio), 2)
            if precio_original < precio:
                precio_original = precio
            cur.execute("""
                INSERT INTO productos
                  (tienda_id,nombre,descripcion,precio,precio_original,stock,imagen_url,categoria_id,rating_promedio)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
            """, (store_id, r.nombre[:200], (r.descripcion or "")[:1000],
                  precio, precio_original, 50, r.imagen_url or "", cat_id, float(r.rating or 0)))
            inserted += 1
        conn.commit()
        print(f"[ETL] {inserted} productos cargados en PostgreSQL.")
    else:
        print(f"[ETL] Tienda ya tiene {existing} productos — omitiendo carga de productos.")

    cur.close()
    conn.close()

    # ── Analytics: calcular scores con Spark ──
    run_analytics(spark)
    spark.stop()

    print("[ETL] Job completado exitosamente.")

if __name__ == "__main__":
    main()
