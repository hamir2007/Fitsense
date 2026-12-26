import unittest
import json
from datetime import date
from app import app
import database

class TestFitnessUpgrade(unittest.TestCase):
    def setUp(self):
        self.app = app.test_client()
        # Demo login to get authenticated session
        login_res = self.app.post("/api/demo-login")
        self.assertEqual(login_res.status_code, 200)

    def test_multi_set_workout_logging(self):
        today_str = date.today().isoformat()
        payload = {
            "activity_type": "Weight Training",
            "title": "Quad & Calves Blaster",
            "notes": "Felt strong on hack squats, PR on set 3.",
            "duration_min": 50,
            "date": today_str,
            "exercises": [
                {
                    "name": "Machine Hack Squat",
                    "sets": [
                        {"reps": 12, "weight": 40},
                        {"reps": 12, "weight": 60},
                        {"reps": 12, "weight": 80}
                    ]
                },
                {
                    "name": "Calf Raise",
                    "sets": [
                        {"reps": 20, "weight": 80},
                        {"reps": 20, "weight": 100}
                    ]
                }
            ]
        }
        res = self.app.post("/api/fitness/log", data=json.dumps(payload), content_type="application/json")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertTrue(data.get("success"))
        workout_id = data.get("id")
        self.assertIsNotNone(workout_id)

        # Check retrieval via /api/fitness/data
        get_res = self.app.get(f"/api/fitness/data?date={today_str}")
        self.assertEqual(get_res.status_code, 200)
        get_data = get_res.get_json()
        self.assertTrue(get_data.get("success"))
        workouts = get_data.get("workouts", [])
        
        # Find logged workout
        found = next((w for w in workouts if w["id"] == workout_id), None)
        self.assertIsNotNone(found)
        self.assertEqual(found["title"], "Quad & Calves Blaster")
        self.assertEqual(found["activity_type"], "Weight Training")
        self.assertEqual(found["sets"], 5)
        # Expected volume: (12*40 + 12*60 + 12*80) + (20*80 + 20*100) = (480 + 720 + 960) + (1600 + 2000) = 2160 + 3600 = 5760 kg
        self.assertEqual(found["weight_lifted"], 5760.0)
        self.assertTrue(found["calories_burned"] > 0)
        self.assertIsNotNone(found["details_json"])

        parsed_details = json.loads(found["details_json"])
        self.assertEqual(len(parsed_details), 2)
        self.assertEqual(parsed_details[0]["name"], "Machine Hack Squat")

    def test_cardio_logging(self):
        today_str = date.today().isoformat()
        payload = {
            "activity_type": "Running",
            "title": "Morning 5K Pace Run",
            "notes": "Sunny morning, steady 5:36/km pace.",
            "duration_min": 28,
            "distance_km": 5.0,
            "calories_burned": 352,
            "date": today_str
        }
        res = self.app.post("/api/fitness/log", data=json.dumps(payload), content_type="application/json")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertTrue(data.get("success"))
        workout_id = data.get("id")

        get_res = self.app.get(f"/api/fitness/data?date={today_str}")
        get_data = get_res.get_json()
        found = next((w for w in get_data.get("workouts", []) if w["id"] == workout_id), None)
        self.assertIsNotNone(found)
        self.assertEqual(found["title"], "Morning 5K Pace Run")
        self.assertEqual(found["activity_type"], "Running")
        self.assertEqual(found["distance_km"], 5.0)
        self.assertEqual(found["duration_min"], 28)
        self.assertEqual(found["calories_burned"], 352)

if __name__ == "__main__":
    unittest.main()
