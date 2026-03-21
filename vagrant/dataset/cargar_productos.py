import kagglehub
import pandas as pd
import psycopg2
import os
import sys
import glob

DB_CONFIG = {
    'host':     'localhost',
    'user':     'novamarket',
    'password': 'novamarket123',
    'database': 'productos_db'
}

RUPIAS_A_USD = 0.012

DATASETS_CONFIG = {
    "karkavelrajaj/amazon-sales-dataset": {
        "col_nombre":      "product_name",
        "col_precio":      "discounted_price",
        "col_precio_orig": "actual_price",
        "col_desc":        "about_product",
        "col_rating":      "rating",
        "col_imagen":      "img_link",
        "col_categoria":   "category",
        "moneda":          "rupias"
    },
    "lokeshparab/amazon-fashion-dataset": {
        "col_nombre":      "name",
        "col_precio":      "selling_price",
        "col_precio_orig": "original_price",
        "col_desc":        "description",
        "col_rating":      "ratings",
        "col_imagen":      "image",
        "col_categoria":   "sub_category",
        "moneda":          "rupias"
    },
    "lokeshparab/amazon-kitchen-dataset": {
        "col_nombre":      "product_name",
        "col_precio":      "selling_price",
        "col_precio_orig": "original_price",
        "col_desc":        "about_product",
        "col_rating":      "ratings",
        "col_imagen":      "image",
        "col_categoria":   "main_category",
        "moneda":          "rupias"
    }
}

def limpiar_precio(precio_str, moneda="rupias"):
    if pd.isna(precio_str):
        return None
    precio_str = str(precio_str).replace('₹', '').replace('$', '').replace(',', '').strip()
    try:
        valor = float(precio_str)
        if moneda == "rupias":
            return round(valor * RUPIAS_A_USD, 2)
        return round(valor, 2)
    except:
        return None

def limpiar_rating(rating_str):
    if pd.isna(rating_str):
        return 0
    try:
        rating_str = str(rating_str).split('|')[0].split('out')[0].strip()
        valor = float(rating_str)
        return min(5.0, max(0.0, valor))
    except:
        return 0

def extraer_categoria(categoria_str):
    if pd.isna(categoria_str):
        return 'General'
    partes = str(categoria_str).split('|')
    categoria = partes[0].strip()
    categoria = categoria.replace('&', ' & ')
    return categoria[:100]

def encontrar_csv(path):
    archivos = glob.glob(os.path.join(path, '**/*.csv'), recursive=True)
    if not archivos:
        archivos = glob.glob(os.path.join(path, '*.csv'))
    if not archivos:
        raise FileNotFoundError(f"No se encontro CSV en: {path}")
    print(f"Archivos CSV encontrados: {archivos}")
    return archivos[0]

def main():
    if len(sys.argv) != 4:
        print("USO: python3 cargar_productos.py <tienda_id> <dataset> <limite>")
        print("EJEMPLO: python3 cargar_productos.py 1 karkavelrajaj/amazon-sales-dataset 400")
        sys.exit(1)

    tienda_id   = int(sys.argv[1])
    dataset_key = sys.argv[2]
    limite      = int(sys.argv[3])

    print(f"\nCargando dataset para tienda ID: {tienda_id}")
    print(f"Dataset: {dataset_key}")
    print(f"Limite de productos: {limite}")
    print("-" * 50)

    if dataset_key not in DATASETS_CONFIG:
        print(f"Dataset no configurado: {dataset_key}")
        print(f"Datasets disponibles: {list(DATASETS_CONFIG.keys())}")
        sys.exit(1)

    config = DATASETS_CONFIG[dataset_key]

    print("\nDescargando dataset desde Kaggle...")
    print("(Esto puede tardar 1-2 minutos la primera vez)")
    path = kagglehub.dataset_download(dataset_key)
    print(f"Dataset guardado en: {path}")

    csv_path = encontrar_csv(path)
    print(f"\nLeyendo archivo: {csv_path}")
    df = pd.read_csv(csv_path, on_bad_lines='skip')
    print(f"Total filas en dataset: {len(df)}")

    columnas_requeridas = [config['col_nombre'], config['col_precio']]
    for col in columnas_requeridas:
        if col not in df.columns:
            print(f"ERROR: Columna '{col}' no encontrada en el dataset")
            print(f"Columnas disponibles: {list(df.columns)}")
            sys.exit(1)

    print("\nLimpiando y transformando datos...")

    df['precio_usd'] = df[config['col_precio']].apply(
        lambda x: limpiar_precio(x, config['moneda'])
    )

    if config['col_precio_orig'] in df.columns:
        df['precio_original_usd'] = df[config['col_precio_orig']].apply(
            lambda x: limpiar_precio(x, config['moneda'])
        )
    else:
        df['precio_original_usd'] = None

    df['rating_limpio'] = df[config['col_rating']].apply(limpiar_rating) if config['col_rating'] in df.columns else 0
    df['categoria_limpia'] = df[config['col_categoria']].apply(extraer_categoria) if config['col_categoria'] in df.columns else 'General'

    df = df.dropna(subset=['precio_usd'])
    df = df[df['precio_usd'] > 0]
    df = df.dropna(subset=[config['col_nombre']])
    df = df.drop_duplicates(subset=[config['col_nombre']])
    df = df.head(limite)
    print(f"Productos validos a cargar: {len(df)}")

    print("\nConectando a PostgreSQL...")
    conn = psycopg2.connect(**DB_CONFIG)
    cur = conn.cursor()

    categorias_map = {}
    categorias_unicas = df['categoria_limpia'].unique()
    print(f"\nCategorias encontradas: {len(categorias_unicas)}")

    for cat in categorias_unicas:
        cur.execute("""
            INSERT INTO categorias (nombre) 
            VALUES (%s) 
            ON CONFLICT (nombre) 
            DO UPDATE SET nombre = EXCLUDED.nombre 
            RETURNING id
        """, (cat,))
        cat_id = cur.fetchone()[0]
        categorias_map[cat] = cat_id

    conn.commit()
    print(f"Categorias procesadas: {len(categorias_map)}")

    print(f"\nInsertando productos en tienda ID {tienda_id}...")
    productos_insertados = 0
    productos_fallidos = 0

    for _, row in df.iterrows():
        try:
            nombre = str(row[config['col_nombre']])[:255]

            if config['col_desc'] in df.columns and not pd.isna(row[config['col_desc']]):
                descripcion = str(row[config['col_desc']])[:1000]
            else:
                descripcion = ''

            precio          = row['precio_usd']
            precio_original = row['precio_original_usd']
            rating          = row['rating_limpio']
            categoria_id    = categorias_map.get(row['categoria_limpia'], 1)

            if config['col_imagen'] in df.columns and not pd.isna(row[config['col_imagen']]):
                imagen_url = str(row[config['col_imagen']])[:500]
            else:
                imagen_url = None

            cur.execute("""
                INSERT INTO productos 
                (tienda_id, nombre, descripcion, precio, precio_original, 
                 stock, imagen_url, categoria_id, rating_promedio)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            """, (
                tienda_id, nombre, descripcion, precio, precio_original,
                50, imagen_url, categoria_id, rating
            ))
            productos_insertados += 1

            if productos_insertados % 100 == 0:
                conn.commit()
                print(f"Progreso: {productos_insertados}/{len(df)} productos...")

        except Exception as e:
            productos_fallidos += 1
            conn.rollback()
            continue

    conn.commit()
    print(f"\nProductos insertados: {productos_insertados}")
    print(f"Productos fallidos:   {productos_fallidos}")

    print(f"\nInsertando reviews...")
    reviews_insertadas = 0

    cur.execute(
        "SELECT id FROM productos WHERE tienda_id = %s ORDER BY id",
        (tienda_id,)
    )
    producto_ids = [row[0] for row in cur.fetchall()]

    col_review = 'review_content'
    if col_review in df.columns and len(producto_ids) > 0:
        for i, (_, row) in enumerate(df.iterrows()):
            try:
                if pd.isna(row[col_review]):
                    continue
                producto_id  = producto_ids[i % len(producto_ids)]
                comentario   = str(row[col_review])[:500]
                calificacion = min(5, max(1, int(round(row['rating_limpio']))))
                cur.execute("""
                    INSERT INTO reviews 
                    (producto_id, usuario_id, calificacion, comentario)
                    VALUES (%s, %s, %s, %s)
                """, (producto_id, 1, calificacion, comentario))
                reviews_insertadas += 1
            except Exception as e:
                continue

        conn.commit()

    print(f"Reviews insertadas: {reviews_insertadas}")

    cur.execute("SELECT COUNT(*) FROM productos WHERE tienda_id = %s", (tienda_id,))
    total_productos = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM categorias")
    total_categorias = cur.fetchone()[0]

    print(f"\n{'-'*50}")
    print(f"RESUMEN FINAL")
    print(f"{'-'*50}")
    print(f"Tienda ID:           {tienda_id}")
    print(f"Dataset:             {dataset_key}")
    print(f"Productos en tienda: {total_productos}")
    print(f"Total categorias:    {total_categorias}")
    print(f"Reviews insertadas:  {reviews_insertadas}")
    print(f"{'-'*50}")
    print(f"Script finalizado exitosamente!")

    cur.close()
    conn.close()

if __name__ == "__main__":
    main()
