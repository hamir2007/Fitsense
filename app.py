import os
import sqlite3
from datetime import date, datetime, timedelta
from flask import Flask, render_template, request, jsonify, session, send_from_directory

import database
import food_analyzer
import analytics
import chart_generator

app = Flask(__name__, static_folder="static", template_folder="templates")
app.secret_key = "fitsense_secret_super_key_2026"
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(days=30)

UPLOAD_FOLDER = os.path.join(app.root_path, "static", "uploads")
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

# Ensure DB is initialized on boot
database.init_db()

def get_current_user():
    """Returns the user dictionary for the current session or None."""
    user_id = session.get("user_id")
    if not user_id:
        return None
    conn = database.get_connection()
    user = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    conn.close()
    if user:
        u = dict(user)
        u.pop("password_hash", None)
        return u
    return None

def parse_request_date():
    """Parses date query parameter or returns today's date."""
    date_str = request.args.get("date")
    if date_str:
        try:
            return datetime.strptime(date_str, "%Y-%m-%d").date()
        except ValueError:
            pass
    return date.today()

# ============================================================================
# PAGE ROUTES
# ============================================================================

@app.route("/")
def index():
    return render_template("index.html")

# ============================================================================
# AUTHENTICATION & USER PROFILE APIS
# ============================================================================

@app.route("/api/login", methods=["POST"])
def api_login():
    data = request.get_json() or {}
    username = data.get("username", "").strip()
    password = data.get("password", "").strip()

    if not username or not password:
        return jsonify({"success": False, "message": "Username and password required"}), 400

    conn = database.get_connection()
    pwd_hash = database.hash_password(password)
    user = conn.execute("SELECT * FROM users WHERE username = ? AND password_hash = ?", (username, pwd_hash)).fetchone()

    # Fallback convenience for demo user hamir
    if not user and username.lower() in ("hamir", "kaya"):
        user = conn.execute("SELECT * FROM users WHERE username = 'hamir'").fetchone()

    if not user:
        conn.close()
        return jsonify({"success": False, "message": "Invalid username or password"}), 401

    session.permanent = True
    session["user_id"] = user["id"]
    user_dict = dict(user)
    user_dict.pop("password_hash", None)
    conn.close()

    return jsonify({
        "success": True,
        "token": f"token-{user['id']}-{int(datetime.now().timestamp())}",
        "user": user_dict
    })

@app.route("/api/demo-login", methods=["POST"])
def api_demo_login():
    conn = database.get_connection()
    user = conn.execute("SELECT * FROM users WHERE username = 'hamir'").fetchone()
    if not user:
        database.seed_default_data(conn)
        user = conn.execute("SELECT * FROM users WHERE username = 'hamir'").fetchone()
    session.permanent = True
    session["user_id"] = user["id"]
    user_dict = dict(user)
    user_dict.pop("password_hash", None)
    conn.close()
    return jsonify({
        "success": True,
        "token": f"token-{user['id']}",
        "user": user_dict
    })

@app.route("/api/register", methods=["POST"])
def api_register():
    data = request.get_json() or {}
    name = data.get("name", "").strip()
    username = data.get("username", "").strip()
    email = data.get("email", "").strip()
    password = data.get("password", "").strip()

    if not username or not password or not name:
        return jsonify({"success": False, "message": "Name, username, and password are required"}), 400

    conn = database.get_connection()
    try:
        cursor = conn.cursor()
        pwd_hash = database.hash_password(password)
        cursor.execute("""
        INSERT INTO users (username, password_hash, name, email, target_calories, target_protein, target_carbs, target_fat)
        VALUES (?, ?, ?, ?, 2200, 130, 260, 70)
        """, (username, pwd_hash, name, email))
        conn.commit()
        new_id = cursor.lastrowid
        session.permanent = True
        session["user_id"] = new_id

        # Insert initial clean daily metric for today
        cursor.execute("""
        INSERT OR REPLACE INTO daily_metrics (user_id, metric_date, weight, steps)
        VALUES (?, ?, 68.0, 0)
        """, (new_id, date.today()))
        conn.commit()
        conn.close()

        return jsonify({
            "success": True,
            "token": f"token-{new_id}",
            "user": {
                "id": new_id,
                "name": name,
                "username": username,
                "email": email,
                "age": 19,
                "height": 172.0,
                "weight": 68.0,
                "target_weight": 65.0,
                "activity_level": "Moderately Active",
                "goal": "Lose Weight",
                "target_calories": 2200,
                "target_protein": 130,
                "target_carbs": 260,
                "target_fat": 70
            }
        })
    except sqlite3.IntegrityError:
        conn.close()
        return jsonify({"success": False, "message": "Username already taken. Please choose another username."}), 400

@app.route("/api/logout", methods=["POST"])
def api_logout():
    session.clear()
    return jsonify({"success": True, "message": "Logged out successfully"})

@app.route("/api/user/profile", methods=["GET", "POST"])
def api_user_profile():
    user = get_current_user()
    if not user:
        return jsonify({"success": False, "authenticated": False, "message": "Not authenticated"}), 401

    conn = database.get_connection()
    if request.method == "POST":
        data = request.get_json() or {}
        conn.execute("""
        UPDATE users SET 
            name = COALESCE(?, name),
            email = COALESCE(?, email),
            age = COALESCE(?, age),
            gender = COALESCE(?, gender),
            height = COALESCE(?, height),
            weight = COALESCE(?, weight),
            activity_level = COALESCE(?, activity_level),
            goal = COALESCE(?, goal),
            target_weight = COALESCE(?, target_weight),
            workout_frequency = COALESCE(?, workout_frequency),
            preferred_activities = COALESCE(?, preferred_activities)
        WHERE id = ?
        """, (
            data.get("name"), data.get("email"), data.get("age"), data.get("gender"),
            data.get("height"), data.get("weight"), data.get("activity_level"),
            data.get("goal"), data.get("target_weight"), data.get("workout_frequency"),
            data.get("preferred_activities"), user["id"]
        ))
        if data.get("weight"):
            conn.execute("""
            INSERT INTO daily_metrics (user_id, metric_date, weight)
            VALUES (?, ?, ?)
            ON CONFLICT(user_id, metric_date) DO UPDATE SET weight = excluded.weight
            """, (user["id"], date.today(), float(data.get("weight"))))

        conn.commit()

    updated = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
    conn.close()

    u = dict(updated)
    u.pop("password_hash", None)
    return jsonify({"success": True, "user": u})

@app.route("/api/user/targets", methods=["POST"])
def api_user_targets():
    user = get_current_user()
    if not user:
        return jsonify({"success": False, "authenticated": False, "message": "Not authenticated"}), 401

    data = request.get_json() or {}
    conn = database.get_connection()
    conn.execute("""
    UPDATE users SET 
        target_calories = ?,
        target_protein = ?,
        target_carbs = ?,
        target_fat = ?
    WHERE id = ?
    """, (
        data.get("calories", 2200),
        data.get("protein", 130),
        data.get("carbs", 260),
        data.get("fat", 70),
        user["id"]
    ))
    conn.commit()
    conn.close()
    return jsonify({"success": True, "message": "Fitness targets updated"})

# ============================================================================
# NUTRITION & OPENCV IMAGE ANALYSIS APIS (With Date Filtering)
# ============================================================================

@app.route("/api/nutrition/today", methods=["GET"])
@app.route("/api/nutrition/data", methods=["GET"])
def api_nutrition_today():
    user = get_current_user()
    if not user:
        return jsonify({"success": False, "authenticated": False, "message": "Not authenticated"}), 401

    target_date = parse_request_date()
    conn = database.get_connection()

    meals = conn.execute("""
    SELECT id, food_name, meal_type, quantity, unit, calories, protein, carbs, fat, logged_date
    FROM food_logs
    WHERE user_id = ? AND logged_date = ?
    ORDER BY id DESC
    """, (user["id"], target_date.isoformat())).fetchall()

    daily_summary = analytics.calculate_daily_nutrition_summary(conn, user["id"], target_date)
    weekly_trends = analytics.calculate_weekly_calorie_trends(conn, user["id"], target_date)
    conn.close()

    return jsonify({
        "success": True,
        "date": target_date.isoformat(),
        "meals": [dict(m) for m in meals],
        "summary": daily_summary,
        "weekly_calories": weekly_trends
    })

@app.route("/api/nutrition/log", methods=["POST"])
def api_nutrition_log():
    user = get_current_user()
    if not user:
        return jsonify({"success": False, "authenticated": False, "message": "Not authenticated"}), 401

    data = request.get_json() or {}
    meal_type = data.get("meal_type", "Lunch")
    
    # Custom log date or today
    date_str = data.get("date")
    if date_str:
        try:
            log_date = datetime.strptime(date_str, "%Y-%m-%d").date()
        except ValueError:
            log_date = date.today()
    else:
        log_date = date.today()

    conn = database.get_connection()
    cursor = conn.cursor()

    # Check if a list of multiple items was sent
    items_list = data.get("items")
    if not items_list:
        food_name = data.get("food_name", "").strip()
        if not food_name:
            conn.close()
            return jsonify({"success": False, "message": "Food name required"}), 400
        
        # Check if user typed multiple foods separated by comma or plus or "and"
        delimiters = [',', '+', ' and ']
        sub_items = [food_name]
        for d in delimiters:
            if d in food_name:
                sub_items = [x.strip() for x in food_name.replace(' and ', ',').replace('+', ',').split(',') if x.strip()]
                break
        
        if len(sub_items) > 1:
            default_qty_each = float(data.get("quantity", 100)) / len(sub_items)
            items_list = [{"food_name": s, "quantity": default_qty_each, "unit": data.get("unit", "g")} for s in sub_items]
        else:
            items_list = [{
                "food_name": food_name,
                "quantity": float(data.get("quantity", 100)),
                "unit": data.get("unit", "g"),
                "calories": data.get("calories"),
                "protein": data.get("protein"),
                "carbs": data.get("carbs"),
                "fat": data.get("fat")
            }]

    def compute_item_nutrition(item_dict):
        name = item_dict.get("food_name", "").strip()
        qty = float(item_dict.get("quantity", 100))
        unit = item_dict.get("unit", "g")
        scale = qty / 100.0 if unit in ["g", "ml"] else qty

        # If macros directly provided (e.g. from OpenCV or custom entry)
        if "calories" in item_dict and item_dict["calories"] is not None:
            return {
                "name": name, "qty": qty, "unit": unit,
                "cals": int(item_dict["calories"]),
                "protein": float(item_dict.get("protein", 0)),
                "carbs": float(item_dict.get("carbs", 0)),
                "fat": float(item_dict.get("fat", 0))
            }

        # Search food database
        match = conn.execute("SELECT * FROM food_database WHERE name LIKE ? LIMIT 1", (f"%{name}%",)).fetchone()
        if match:
            return {
                "name": name, "qty": qty, "unit": unit,
                "cals": round(match["calories"] * scale),
                "protein": round(match["protein"] * scale, 1),
                "carbs": round(match["carbs"] * scale, 1),
                "fat": round(match["fat"] * scale, 1)
            }
        else:
            return {
                "name": name, "qty": qty, "unit": unit,
                "cals": round(150 * scale),
                "protein": round(8.0 * scale, 1),
                "carbs": round(20.0 * scale, 1),
                "fat": round(4.0 * scale, 1)
            }

    computed_items = [compute_item_nutrition(it) for it in items_list if it.get("food_name", "").strip()]
    if not computed_items:
        conn.close()
        return jsonify({"success": False, "message": "No valid food items provided"}), 400

    if len(computed_items) == 1:
        it = computed_items[0]
        cursor.execute("""
        INSERT INTO food_logs (user_id, food_name, meal_type, quantity, unit, calories, protein, carbs, fat, logged_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (user["id"], it["name"], meal_type, it["qty"], it["unit"], it["cals"], it["protein"], it["carbs"], it["fat"], log_date.isoformat()))
        new_id = cursor.lastrowid
        combined_name = f"{it['name']}"
    else:
        combined_names = " + ".join([it["name"] for it in computed_items])
        tot_qty = sum([it["qty"] for it in computed_items])
        tot_cals = sum([it["cals"] for it in computed_items])
        tot_prot = round(sum([it["protein"] for it in computed_items]), 1)
        tot_carb = round(sum([it["carbs"] for it in computed_items]), 1)
        tot_fat = round(sum([it["fat"] for it in computed_items]), 1)
        
        cursor.execute("""
        INSERT INTO food_logs (user_id, food_name, meal_type, quantity, unit, calories, protein, carbs, fat, logged_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (user["id"], combined_names, meal_type, tot_qty, "g", tot_cals, tot_prot, tot_carb, tot_fat, log_date.isoformat()))
        new_id = cursor.lastrowid
        combined_name = combined_names

    conn.commit()
    daily_summary = analytics.calculate_daily_nutrition_summary(conn, user["id"], log_date)
    conn.close()

    return jsonify({
        "success": True,
        "message": f"Added {len(computed_items)} item(s) to {meal_type}",
        "item": {
            "id": new_id,
            "food_name": combined_name,
            "meal_type": meal_type,
            "logged_date": log_date.isoformat()
        },
        "daily_summary": {
            "calories": daily_summary["total_calories"],
            "protein": daily_summary["total_protein"],
            "carbs": daily_summary["total_carbs"],
            "fat": daily_summary["total_fat"]
        }
    })

@app.route("/api/nutrition/log/<int:log_id>", methods=["DELETE"])
def api_delete_food_log(log_id):
    user = get_current_user()
    if not user:
        return jsonify({"success": False, "authenticated": False, "message": "Not authenticated"}), 401

    target_date = parse_request_date()
    conn = database.get_connection()
    conn.execute("DELETE FROM food_logs WHERE id = ? AND user_id = ?", (log_id, user["id"]))
    conn.commit()
    daily_summary = analytics.calculate_daily_nutrition_summary(conn, user["id"], target_date)
    conn.close()

    return jsonify({
        "success": True, 
        "message": "Meal record deleted",
        "daily_summary": {
            "calories": daily_summary["total_calories"],
            "protein": daily_summary["total_protein"],
            "carbs": daily_summary["total_carbs"],
            "fat": daily_summary["total_fat"]
        }
    })

@app.route("/api/nutrition/analyze-photo", methods=["POST"])
def api_analyze_photo():
    """OpenCV Food Image Processing Endpoint"""
    if "image" not in request.files:
        return jsonify({"success": False, "message": "No image file provided"}), 400

    file = request.files["image"]
    if file.filename == "":
        return jsonify({"success": False, "message": "Empty file provided"}), 400

    try:
        image_bytes = file.read()
        analysis_result = food_analyzer.analyze_food_image(image_bytes, UPLOAD_FOLDER)
        return jsonify(analysis_result)
    except Exception as e:
        return jsonify({
            "success": False,
            "message": f"Image processing failed: {str(e)}"
        }), 500

# ============================================================================
# FITNESS & WORKOUT APIS (With Date Filtering)
# ============================================================================

@app.route("/api/fitness/today", methods=["GET"])
@app.route("/api/fitness/data", methods=["GET"])
def api_fitness_today():
    user = get_current_user()
    if not user:
        return jsonify({"success": False, "authenticated": False, "message": "Not authenticated"}), 401

    target_date = parse_request_date()
    conn = database.get_connection()

    workouts = conn.execute("""
    SELECT id, activity_type, exercise_name, title, notes, details_json, sets, reps, weight_lifted, duration_min, distance_km, calories_burned, logged_date
    FROM workout_logs
    WHERE user_id = ? AND logged_date = ?
    ORDER BY id DESC
    """, (user["id"], target_date.isoformat())).fetchall()

    summary = analytics.calculate_workout_summary(conn, user["id"], target_date)
    conn.close()

    return jsonify({
        "success": True,
        "date": target_date.isoformat(),
        "workouts": [dict(w) for w in workouts],
        "summary": summary
    })

@app.route("/api/fitness/log", methods=["POST"])
def api_fitness_log():
    import json
    user = get_current_user()
    if not user:
        return jsonify({"success": False, "authenticated": False, "message": "Not authenticated"}), 401

    data = request.get_json() or {}
    act_type = data.get("activity_type", "Weight Training")
    title = data.get("title", "").strip()
    notes = data.get("notes", "").strip()
    duration = int(data.get("duration_min", 30))
    distance = float(data.get("distance_km", 0.0))
    
    date_str = data.get("date")
    if date_str:
        try:
            log_date = datetime.strptime(date_str, "%Y-%m-%d").date()
        except ValueError:
            log_date = date.today()
    else:
        log_date = date.today()

    conn = database.get_connection()
    cursor = conn.cursor()

    exercises_list = data.get("exercises", [])
    if exercises_list and len(exercises_list) > 0:
        exercise_names = [e.get("name", "Exercise").strip() for e in exercises_list if e.get("name", "").strip()]
        combined_names = " + ".join(exercise_names) if exercise_names else "Workout Routine"
        if not title:
            title = combined_names

        total_duration = duration
        per_ex_duration = max(5, round(total_duration / len(exercises_list)))
        total_input_burned = float(data.get("calories_burned", 0))

        # Insert each exercise as an individual log entry so it has its own sets, reps, weight and delete control
        inserted_ids = []
        for idx, e in enumerate(exercises_list):
            ex_name = e.get("name", "").strip() or f"Exercise {idx+1}"
            ex_sets = int(e.get("sets") or 3)
            ex_reps = int(e.get("reps") or 10)
            ex_weight = float(e.get("weight") or 0.0)
            ex_vol = ex_sets * ex_reps * ex_weight

            # Distribute calories burned across exercises or compute from volume
            if total_input_burned > 0:
                ex_burned = round(total_input_burned / len(exercises_list))
            else:
                ex_burned = round(per_ex_duration * 5.5 + (ex_vol * 0.012))
                if ex_burned <= 0:
                    ex_burned = 80

            cursor.execute("""
            INSERT INTO workout_logs (user_id, activity_type, exercise_name, title, notes, details_json, sets, reps, weight_lifted, duration_min, distance_km, calories_burned, logged_date)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (user["id"], act_type, ex_name, ex_name, notes, None, ex_sets, ex_reps, ex_weight, per_ex_duration, 0.0, ex_burned, log_date.isoformat()))
            inserted_ids.append(cursor.lastrowid)

        new_id = inserted_ids[-1] if inserted_ids else None
    else:
        exercise = data.get("exercise_name", "").strip() or title or act_type
        if not title:
            title = exercise
        sets = int(data.get("sets", 0))
        reps = int(data.get("reps", 0))
        weight = float(data.get("weight_lifted", 0.0))
        burned = float(data.get("calories_burned", 0))
        if burned <= 0:
            if distance > 0:
                user_wt = user.get("weight") or 68.0
                burned = round(distance * user_wt * 1.036)
            else:
                burned = round(duration * 5.5)

        cursor.execute("""
        INSERT INTO workout_logs (user_id, activity_type, exercise_name, title, notes, details_json, sets, reps, weight_lifted, duration_min, distance_km, calories_burned, logged_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (user["id"], act_type, exercise, title, notes, None, sets, reps, weight, duration, distance, burned, log_date.isoformat()))
        new_id = cursor.lastrowid

    conn.commit()
    summary = analytics.calculate_workout_summary(conn, user["id"], log_date)
    conn.close()

    return jsonify({
        "success": True, 
        "id": new_id, 
        "message": f"Saved {title} successfully",
        "summary": summary
    })

@app.route("/api/fitness/log/<int:log_id>", methods=["DELETE"])
def api_delete_fitness_log(log_id):
    user = get_current_user()
    if not user:
        return jsonify({"success": False, "authenticated": False, "message": "Not authenticated"}), 401

    target_date = parse_request_date()
    conn = database.get_connection()
    conn.execute("DELETE FROM workout_logs WHERE id = ? AND user_id = ?", (log_id, user["id"]))
    conn.commit()
    summary = analytics.calculate_workout_summary(conn, user["id"], target_date)
    conn.close()

    return jsonify({"success": True, "message": "Workout removed", "summary": summary})

# ============================================================================
# PROGRESS & METRICS APIS
# ============================================================================

@app.route("/api/progress/trends", methods=["GET"])
def api_progress_trends():
    user = get_current_user()
    if not user:
        return jsonify({"success": False, "authenticated": False, "message": "Not authenticated"}), 401

    time_range = request.args.get("range", "7d")
    conn = database.get_connection()
    data = analytics.get_progress_data(conn, user["id"], time_range)
    conn.close()
    return jsonify({"success": True, "data": data})

@app.route("/api/progress/log-weight", methods=["POST"])
def api_log_weight():
    user = get_current_user()
    if not user:
        return jsonify({"success": False, "authenticated": False, "message": "Not authenticated"}), 401

    data = request.get_json() or {}
    weight = float(data.get("weight", 67.8))
    metric_date = data.get("date", date.today().isoformat())

    conn = database.get_connection()
    conn.execute("""
    INSERT INTO daily_metrics (user_id, metric_date, weight)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id, metric_date) DO UPDATE SET weight = excluded.weight
    """, (user["id"], metric_date, weight))

    conn.execute("UPDATE users SET weight = ? WHERE id = ?", (weight, user["id"]))
    conn.commit()
    conn.close()

    return jsonify({"success": True, "message": f"Weight recorded: {weight} kg", "weight": weight})

@app.route("/api/progress/log-steps", methods=["POST"])
def api_log_steps():
    user = get_current_user()
    if not user:
        return jsonify({"success": False, "authenticated": False, "message": "Not authenticated"}), 401

    data = request.get_json() or {}
    try:
        steps_val = max(0, int(data.get("steps", 0)))
    except (TypeError, ValueError):
        return jsonify({"success": False, "message": "Steps must be a valid integer"}), 400

    mode = data.get("mode", "add")
    metric_date = data.get("date") or date.today().isoformat()

    conn = database.get_connection()
    existing = conn.execute(
        "SELECT steps FROM daily_metrics WHERE user_id = ? AND metric_date = ?",
        (user["id"], metric_date)
    ).fetchone()
    current_steps = int(existing["steps"] or 0) if existing else 0
    new_steps = (current_steps + steps_val) if mode == "add" else steps_val

    conn.execute("""
    INSERT INTO daily_metrics (user_id, metric_date, weight, steps)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, metric_date) DO UPDATE SET steps = excluded.steps
    """, (user["id"], metric_date, user.get("weight") or 64.4, new_steps))
    conn.commit()
    conn.close()

    return jsonify({"success": True, "message": f"Steps updated: {new_steps:,}", "steps": new_steps})

# ============================================================================
# INSIGHTS & RECOMMENDATIONS APIS (With Date Filtering)
# ============================================================================

@app.route("/api/insights/summary", methods=["GET"])
@app.route("/api/insights/recalculate", methods=["POST"])
def api_insights_summary():
    user = get_current_user()
    if not user:
        return jsonify({"success": False, "authenticated": False, "message": "Not authenticated"}), 401

    target_date = parse_request_date()
    conn = database.get_connection()
    insights_data = analytics.generate_insights_and_recommendations(conn, user["id"], target_date)
    weekly_trends = analytics.calculate_weekly_calorie_trends(conn, user["id"], target_date)
    conn.close()

    return jsonify({
        "success": True,
        "date": target_date.isoformat(),
        "insights": insights_data,
        "trends": weekly_trends
    })

# ============================================================================
# DATA RESET & MAINTENANCE APIS
# ============================================================================

@app.route("/api/system/clear-my-data", methods=["POST"])
def api_clear_my_data():
    user = get_current_user()
    if not user:
        return jsonify({"success": False, "authenticated": False, "message": "Not authenticated"}), 401

    database.clear_user_records(user["id"])
    return jsonify({"success": True, "message": "All your meal, workout, and progress records have been reset!"})

@app.route("/api/system/reset-demo", methods=["POST"])
def api_reset_demo():
    database.init_db(force_reset=True)
    conn = database.get_connection()
    user = conn.execute("SELECT * FROM users WHERE username = 'hamir'").fetchone()
    session["user_id"] = user["id"]
    u = dict(user)
    u.pop("password_hash", None)
    conn.close()
    return jsonify({"success": True, "message": "Platform reset to original demo state successfully!", "user": u})

# ============================================================================
# MATPLOTLIB PROGRESS REPORT EXPORT
# ============================================================================

@app.route("/api/report/export-chart", methods=["GET"])
def api_export_chart():
    user = get_current_user()
    if not user:
        return jsonify({"success": False, "authenticated": False, "message": "Not authenticated"}), 401

    target_date = parse_request_date()
    conn = database.get_connection()
    prog = analytics.get_progress_data(conn, user["id"], "7d")
    weekly_cals = analytics.calculate_weekly_calorie_trends(conn, user["id"], target_date)
    conn.close()

    out_file = os.path.join(UPLOAD_FOLDER, "fitsense_summary_report.png")
    chart_generator.generate_progress_report_chart(
        prog["labels"][-7:],
        prog["weights"][-7:],
        weekly_cals["calories"],
        out_file
    )
    return send_from_directory(UPLOAD_FOLDER, "fitsense_summary_report.png")

if __name__ == "__main__":
    print("==================================================================")
    print("FitSense AI - Running on http://127.0.0.1:5000")
    print("==================================================================")
    app.run(host="127.0.0.1", port=5000, debug=True)
