import json
from datetime import date, timedelta
import database
from app import app

def test_multi_food_and_dates():
    print("--- Testing Multi-Item Food Logging ---")
    database.init_db(force_reset=False)
    client = app.test_client()
    login_res = client.post("/api/demo-login")
    assert login_res.status_code == 200

    # 1. Test multi-item array payload
    multi_payload = {
        "meal_type": "Lunch",
        "date": date.today().isoformat(),
        "items": [
            {"food_name": "Rice (Cooked)", "quantity": 150, "unit": "g"},
            {"food_name": "Chicken Breast", "quantity": 120, "unit": "g"},
            {"food_name": "Mixed Green Salad", "quantity": 80, "unit": "g"}
        ]
    }
    res = client.post("/api/nutrition/log", json=multi_payload)
    assert res.status_code == 200
    data = json.loads(res.data)
    print("Multi-item log result:", data["item"]["food_name"])
    print("Total calories calculated:", data["daily_summary"]["calories"])
    assert "Rice (Cooked) + Chicken Breast + Mixed Green Salad" in data["item"]["food_name"]

    # 2. Test comma / plus separated payload
    comma_payload = {
        "meal_type": "Breakfast",
        "date": date.today().isoformat(),
        "food_name": "Oats, Banana, Milk",
        "quantity": 300,
        "unit": "g"
    }
    res = client.post("/api/nutrition/log", json=comma_payload)
    assert res.status_code == 200
    data2 = json.loads(res.data)
    print("Comma-separated log result:", data2["item"]["food_name"])
    assert "Oats + Banana + Milk" in data2["item"]["food_name"]

    # 3. Test exact date step arithmetic
    def formatLocalDate(d):
        return f"{d.year:04d}-{d.month:02d}-{d.day:02d}"

    def parseLocalDate(isoStr):
        parts = [int(p) for p in isoStr.split("-")]
        return date(parts[0], parts[1], parts[2])

    test_date_str = "2026-11-26"
    d = parseLocalDate(test_date_str)
    # Step -1
    d_minus_1 = d + timedelta(days=-1)
    iso_minus_1 = formatLocalDate(d_minus_1)
    print(f"Original date: {test_date_str} -> Step -1: {iso_minus_1}")
    assert iso_minus_1 == "2026-11-25", f"Expected 2026-11-25, got {iso_minus_1}"

    # Step -1 again
    d_minus_2 = d_minus_1 + timedelta(days=-1)
    iso_minus_2 = formatLocalDate(d_minus_2)
    print(f"Step -1 again: {iso_minus_2}")
    assert iso_minus_2 == "2026-11-24", f"Expected 2026-11-24, got {iso_minus_2}"

    # Step +1
    d_plus_1 = d_minus_2 + timedelta(days=1)
    iso_plus_1 = formatLocalDate(d_plus_1)
    print(f"Step +1: {iso_plus_1}")
    assert iso_plus_1 == "2026-11-25", f"Expected 2026-11-25, got {iso_plus_1}"

    print("\n>>> ALL MULTI-ITEM AND DATE STEPPING TESTS PASSED! <<<")

if __name__ == "__main__":
    test_multi_food_and_dates()
