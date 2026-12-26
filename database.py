import sqlite3
import os
import hashlib
from datetime import datetime, date, timedelta

DB_PATH = os.path.join(os.path.dirname(__file__), "fitsense.db")

def get_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode("utf-8")).hexdigest()

def init_db(force_reset: bool = False):
    conn = get_connection()
    cursor = conn.cursor()

    if force_reset:
        cursor.execute("DROP TABLE IF EXISTS food_logs;")
        cursor.execute("DROP TABLE IF EXISTS workout_logs;")
        cursor.execute("DROP TABLE IF EXISTS daily_metrics;")
        cursor.execute("DROP TABLE IF EXISTS food_database;")
        cursor.execute("DROP TABLE IF EXISTS users;")
        conn.commit()

    # Users table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        email TEXT,
        age INTEGER DEFAULT 19,
        gender TEXT DEFAULT 'Male',
        height REAL DEFAULT 172.0,
        weight REAL DEFAULT 67.8,
        activity_level TEXT DEFAULT 'Moderately Active',
        goal TEXT DEFAULT 'Lose Weight',
        target_weight REAL DEFAULT 65.0,
        workout_frequency TEXT DEFAULT '5 days / week',
        preferred_activities TEXT DEFAULT 'Gym,Running,Walking',
        target_calories INTEGER DEFAULT 2300,
        target_protein INTEGER DEFAULT 140,
        target_carbs INTEGER DEFAULT 300,
        target_fat INTEGER DEFAULT 80,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)

    # Food Database library for auto-calculating nutrition
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS food_database (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        category TEXT,
        serving_size_g REAL DEFAULT 100.0,
        calories REAL NOT NULL,
        protein REAL NOT NULL,
        carbs REAL NOT NULL,
        fat REAL NOT NULL,
        vitamins_minerals TEXT
    );
    """)

    # Food Logs table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS food_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        food_name TEXT NOT NULL,
        meal_type TEXT NOT NULL,
        quantity REAL NOT NULL,
        unit TEXT DEFAULT 'g',
        calories REAL NOT NULL,
        protein REAL NOT NULL,
        carbs REAL NOT NULL,
        fat REAL NOT NULL,
        logged_date DATE NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    );
    """)

    # Workout / Activity Logs table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS workout_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        activity_type TEXT NOT NULL,
        exercise_name TEXT NOT NULL,
        title TEXT,
        notes TEXT,
        details_json TEXT,
        sets INTEGER DEFAULT 0,
        reps INTEGER DEFAULT 0,
        weight_lifted REAL DEFAULT 0.0,
        duration_min INTEGER DEFAULT 0,
        distance_km REAL DEFAULT 0.0,
        calories_burned REAL NOT NULL,
        logged_date DATE NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    );
    """)

    # Graceful migration for existing databases
    for col, ctype in [("title", "TEXT"), ("notes", "TEXT"), ("details_json", "TEXT")]:
        try:
            cursor.execute(f"ALTER TABLE workout_logs ADD COLUMN {col} {ctype};")
        except sqlite3.OperationalError:
            pass  # column already exists

    # Daily Metrics table (Weight, Steps, Sleep, Water)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS daily_metrics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        metric_date DATE NOT NULL,
        weight REAL,
        steps INTEGER DEFAULT 0,
        water_liters REAL DEFAULT 2.5,
        sleep_hours REAL DEFAULT 7.5,
        notes TEXT,
        UNIQUE(user_id, metric_date),
        FOREIGN KEY (user_id) REFERENCES users(id)
    );
    """)

    conn.commit()

    # Seed Initial User and Food Database
    seed_default_data(conn)
    conn.close()

def clear_user_records(user_id: int):
    """Clears all meals, workouts and metrics for a specific user."""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM food_logs WHERE user_id = ?", (user_id,))
    cursor.execute("DELETE FROM workout_logs WHERE user_id = ?", (user_id,))
    cursor.execute("DELETE FROM daily_metrics WHERE user_id = ?", (user_id,))
    
    # Re-insert today's baseline metric with user's current weight
    user = conn.execute("SELECT weight FROM users WHERE id = ?", (user_id,)).fetchone()
    current_wt = user["weight"] if user and user["weight"] else 68.0
    cursor.execute("""
    INSERT INTO daily_metrics (user_id, metric_date, weight, steps)
    VALUES (?, ?, ?, 0)
    """, (user_id, date.today(), current_wt))
    
    conn.commit()
    conn.close()

def seed_default_data(conn):
    cursor = conn.cursor()

    # Seed Food Database if empty
    cursor.execute("SELECT COUNT(*) as cnt FROM food_database")
    if cursor.fetchone()['cnt'] == 0:
        foods = [
            ("Rice (Cooked)", "Grains", 100, 130, 2.7, 28.2, 0.3, "Iron, Magnesium"),
            ("Chicken Breast", "Poultry", 100, 165, 31.0, 0.0, 3.6, "Vitamin B6, B12, Niacin"),
            ("Oats + Banana + Milk", "Breakfast", 100, 140, 6.0, 23.3, 2.7, "Calcium, Fiber, Potassium"),
            ("Rice + Chicken + Vegetables", "Lunch", 100, 162, 12.0, 20.0, 4.0, "Vitamin A, C, Protein"),
            ("Paneer + Roti + Salad", "Dinner", 100, 180, 8.7, 18.3, 8.0, "Calcium, Fiber, Vitamin K"),
            ("Eggs (Boiled)", "Protein", 100, 155, 13.0, 1.1, 11.0, "Choline, Vitamin D"),
            ("Roti (Wheat Flatbread)", "Grains", 100, 264, 9.0, 50.0, 3.5, "Dietary Fiber, Iron"),
            ("Dal (Lentils Cooked)", "Legumes", 100, 116, 9.0, 20.0, 0.4, "Folate, Iron, Potassium"),
            ("Whey Protein Shake", "Supplements", 100, 120, 24.0, 3.0, 1.5, "BCAAs, Calcium"),
            ("Mixed Green Salad", "Vegetables", 100, 25, 1.5, 3.8, 0.5, "Vitamin A, C, K, Folate"),
            ("Apple", "Fruits", 100, 52, 0.3, 14.0, 0.2, "Vitamin C, Fiber"),
            ("Banana", "Fruits", 100, 89, 1.1, 22.8, 0.3, "Potassium, Vitamin B6"),
            ("Almonds", "Nuts", 100, 579, 21.0, 22.0, 49.0, "Vitamin E, Magnesium"),
            ("Greek Yogurt", "Dairy", 100, 59, 10.0, 3.6, 0.4, "Probiotics, Calcium"),
            ("Salmon (Cooked)", "Seafood", 100, 208, 22.0, 0.0, 13.0, "Omega-3, Vitamin D")
        ]
        cursor.executemany("""
        INSERT OR IGNORE INTO food_database (name, category, serving_size_g, calories, protein, carbs, fat, vitamins_minerals)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, foods)

    # Check if demo user Hamir exists
    cursor.execute("SELECT id FROM users WHERE username = 'hamir'")
    user = cursor.fetchone()
    if not user:
        cursor.execute("""
        INSERT INTO users (
            username, password_hash, name, email, age, gender, height, weight, 
            activity_level, goal, target_weight, workout_frequency, preferred_activities,
            target_calories, target_protein, target_carbs, target_fat
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            'hamir', hash_password('hamir123'), 'Hamir', 'hamir@fitsense.ai',
            19, 'Male', 172.0, 67.8, 'Moderately Active', 'Lose Weight', 65.0,
            '5 days / week', 'Gym,Running,Walking', 2300, 140, 300, 80
        ))
        user_id = cursor.lastrowid
    else:
        user_id = user['id']

    # Seed Sample Nutrition & Workout Logs ONLY for demo user Hamir (ID: user_id)
    today = date.today()
    cursor.execute("SELECT COUNT(*) as cnt FROM food_logs WHERE user_id = ?", (user_id,))
    if cursor.fetchone()['cnt'] == 0:
        today_meals = [
            (user_id, "Oats + Banana + Milk", "Breakfast", 300, "g", 420, 18.0, 70.0, 8.0, today),
            (user_id, "Rice + Chicken + Vegetables", "Lunch", 400, "g", 650, 48.0, 80.0, 16.0, today),
            (user_id, "Paneer + Roti + Salad", "Dinner", 300, "g", 540, 26.0, 55.0, 24.0, today),
            (user_id, "Apple + Whey Shake", "Snack", 200, "g", 240, 13.0, 15.0, 12.0, today)
        ]
        cursor.executemany("""
        INSERT INTO food_logs (user_id, food_name, meal_type, quantity, unit, calories, protein, carbs, fat, logged_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, today_meals)

        # Seed Yesterday with realistic individual meals
        yesterday = today - timedelta(days=1)
        yesterday_meals = [
            (user_id, "Eggs & Toast Breakfast", "Breakfast", 250, "g", 380, 22.0, 32.0, 14.0, yesterday),
            (user_id, "Grilled Chicken & Rice Plate", "Lunch", 350, "g", 580, 44.0, 68.0, 12.0, yesterday),
            (user_id, "Paneer Curry & Roti Platter", "Dinner", 320, "g", 520, 25.0, 52.0, 22.0, yesterday),
            (user_id, "Greek Yogurt & Almonds", "Snack", 180, "g", 210, 15.0, 18.0, 8.0, yesterday)
        ]
        cursor.executemany("""
        INSERT INTO food_logs (user_id, food_name, meal_type, quantity, unit, calories, protein, carbs, fat, logged_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, yesterday_meals)

        # Seed earlier past days (2 to 6 days ago)
        past_calories = [1780, 1920, 1900, 2050, 1910]
        for idx, cal in enumerate(past_calories):
            day_date = today - timedelta(days=6 - idx)
            cursor.execute("""
            INSERT INTO food_logs (user_id, food_name, meal_type, quantity, unit, calories, protein, carbs, fat, logged_date)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (user_id, "Daily Balanced Meals", "All Meals", 1000, "g", cal, 110, 225, 62, day_date))

    cursor.execute("SELECT COUNT(*) as cnt FROM workout_logs WHERE user_id = ?", (user_id,))
    if cursor.fetchone()['cnt'] == 0:
        workouts = [
            (user_id, "Workout", "Bench Press", 3, 10, 60.0, 15, 0, 85, today),
            (user_id, "Workout", "Shoulder Press", 3, 10, 30.0, 12, 0, 60, today),
            (user_id, "Workout", "Chest Fly", 3, 12, 20.0, 10, 0, 55, today),
            (user_id, "Running", "Morning Jog", 0, 0, 0.0, 25, 3.2, 280, today - timedelta(days=1)),
            (user_id, "Workout", "Dumbbell Bicep Curl", 3, 12, 14.0, 15, 0, 85, today - timedelta(days=1)),
            (user_id, "Workout", "Squats & Legs", 4, 12, 70.0, 45, 0, 340, today - timedelta(days=2)),
            (user_id, "Workout", "Back & Biceps", 4, 10, 45.0, 40, 0, 310, today - timedelta(days=4)),
            (user_id, "Walking", "Brisk Walk", 0, 0, 0.0, 35, 3.5, 190, today - timedelta(days=5))
        ]
        cursor.executemany("""
        INSERT INTO workout_logs (user_id, activity_type, exercise_name, sets, reps, weight_lifted, duration_min, distance_km, calories_burned, logged_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, workouts)

    cursor.execute("SELECT COUNT(*) as cnt FROM daily_metrics WHERE user_id = ?", (user_id,))
    if cursor.fetchone()['cnt'] == 0:
        weight_history = [
            (30, 70.0, 6800),
            (24, 69.5, 7100),
            (18, 69.1, 7400),
            (12, 68.6, 7000),
            (6, 68.4, 7600),
            (5, 68.3, 8100),
            (4, 68.1, 6900),
            (3, 68.0, 7500),
            (2, 67.9, 7800),
            (1, 67.85, 8200),
            (0, 67.8, 7240)
        ]
        for days_ago, wt, st in weight_history:
            d = today - timedelta(days=days_ago)
            cursor.execute("""
            INSERT OR REPLACE INTO daily_metrics (user_id, metric_date, weight, steps, water_liters, sleep_hours)
            VALUES (?, ?, ?, ?, ?, ?)
            """, (user_id, d, wt, st, 2.8, 7.5))

    conn.commit()

if __name__ == "__main__":
    init_db()
    print("Database checked and initialized.")
