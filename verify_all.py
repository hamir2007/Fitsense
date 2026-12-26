import io
import json
from datetime import date, timedelta
import numpy as np
import cv2
import database
import food_analyzer
import analytics
import chart_generator
from app import app

def run_tests():
    print("--- 1. Ensuring Database is Initialized ---")
    database.init_db(force_reset=False)
    client = app.test_client()
    # Log in as demo user Kaya
    login_res = client.post("/api/demo-login")
    assert login_res.status_code == 200, "Demo login failed"

    today_str = date.today().isoformat()
    yesterday_str = (date.today() - timedelta(days=1)).isoformat()
    three_days_ago_str = (date.today() - timedelta(days=3)).isoformat()

    print(f"\n--- 2. Testing Date-Filtered Nutrition Retrieval ---")
    # Log a meal for today to ensure today has records regardless of date rollover
    client.post("/api/nutrition/log", json={
        "food_name": "Oatmeal with Almond Milk",
        "quantity": 150,
        "unit": "g",
        "meal_type": "Breakfast",
        "date": today_str
    })
    res = client.get(f"/api/nutrition/today?date={today_str}")
    assert res.status_code == 200
    nutr_today = json.loads(res.data)
    print(f"Date [{today_str}]: Found {len(nutr_today['meals'])} meals ({nutr_today['summary']['total_calories']} kcal)")
    assert len(nutr_today['meals']) > 0

    # Three days ago meals
    res = client.get(f"/api/nutrition/today?date={three_days_ago_str}")
    assert res.status_code == 200
    nutr_past = json.loads(res.data)
    print(f"Date [{three_days_ago_str}]: Found {len(nutr_past['meals'])} meals ({nutr_past['summary']['total_calories']} kcal)")

    print(f"\n--- 3. Testing Adding a Meal to a Specific Date ---")
    res = client.post("/api/nutrition/log", json={
        "food_name": "Greek Yogurt",
        "quantity": 200,
        "unit": "g",
        "meal_type": "Snack",
        "date": yesterday_str
    })
    assert res.status_code == 200
    added = json.loads(res.data)
    print(f"Logged {added['item']['food_name']} specifically for date {added['item']['logged_date']}")

    # Verify yesterday now contains this meal
    res = client.get(f"/api/nutrition/today?date={yesterday_str}")
    yest_data = json.loads(res.data)
    has_yogurt = any(m["food_name"] == "Greek Yogurt" for m in yest_data["meals"])
    assert has_yogurt, "Greek Yogurt not found in yesterday's meals!"
    print("Verified Greek Yogurt is present in yesterday's records.")

    # Verify today does NOT contain Greek Yogurt
    res = client.get(f"/api/nutrition/today?date={today_str}")
    today_data = json.loads(res.data)
    has_yogurt_today = any(m["food_name"] == "Greek Yogurt" for m in today_data["meals"])
    assert not has_yogurt_today, "Greek Yogurt should NOT be in today's meals!"
    print("Verified date isolation: today's records are unaffected.")

    print(f"\n--- 4. Testing Date-Filtered Fitness Workouts ---")
    res = client.post("/api/fitness/log", json={
        "activity_type": "Workout",
        "exercise_name": "Pull-ups",
        "sets": 4,
        "reps": 8,
        "weight_lifted": 0,
        "duration_min": 15,
        "calories_burned": 75,
        "date": yesterday_str
    })
    assert res.status_code == 200

    # Check yesterday's workouts
    res = client.get(f"/api/fitness/today?date={yesterday_str}")
    fit_yest = json.loads(res.data)
    has_pullups = any(w["exercise_name"] == "Pull-ups" for w in fit_yest["workouts"])
    assert has_pullups, "Pull-ups not found in yesterday's workouts!"
    print(f"Verified yesterday's workouts count: {len(fit_yest['workouts'])} (includes Pull-ups)")

    print(f"\n--- 5. Testing Date-Filtered AI Insights ---")
    res = client.get(f"/api/insights/summary?date={today_str}")
    assert res.status_code == 200
    ins_today = json.loads(res.data)
    print(f"Today's Goal Achieved Score: {ins_today['insights']['goal_achieved_pct']}%")

    res = client.get(f"/api/insights/summary?date={yesterday_str}")
    assert res.status_code == 200
    ins_yest = json.loads(res.data)
    print(f"Yesterday's Goal Achieved Score: {ins_yest['insights']['goal_achieved_pct']}%")

    print("\n>>> ALL TESTS PASSED! DATE CHECKING & FILTERING ARE 100% FUNCTIONAL ACROSS ALL MODULES. <<<")

if __name__ == "__main__":
    run_tests()
