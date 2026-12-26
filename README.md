# FitSense AI: AI-Powered Fitness & Nutrition Intelligence Platform

> **Academic Capstone Project**  
> **Subject:** Python Projects (CSM 216)  
> **Student:** Kaya Hamir Reddy (Roll No: 33, Section: K25PU, Reg No: 12516680)  
> **Faculty Guide:** Kushal Goyal  
> **University:** Lovely Professional University (LPU) - NAAC A++

---

## 🌟 Overview & Core Idea

Most fitness enthusiasts track their workouts and meals in isolated apps, lacking an actionable and unified understanding of whether their daily habits are actually advancing their fitness goals.

**FitSense AI** addresses this problem by providing a cohesive platform that:
$$\text{Record} \longrightarrow \text{Analyze} \longrightarrow \text{Recommend} \longrightarrow \text{Measure Progress}$$

Instead of merely recording numbers, the platform converts data into dynamic insights, personalized nutrition guidance, and actionable progress visualization.

---

## 🛠️ Complete Tech Stack Used

- **Core Programming & Backend:** Python 3, Flask
- **Frontend User Interface:** Modern Semantic HTML5, Custom CSS3 (Violet/Purple modern SaaS theme), Vanilla JavaScript, Chart.js 4, FontAwesome 6
- **Database & Persistence:** SQLite 3 (`fitsense.db`)
- **Data Cleaning & Aggregation:** Pandas
- **Numerical Computations:** NumPy
- **Image Processing & Computer Vision:** OpenCV (`cv2`)
- **Static Visualizations & Reports:** Matplotlib

---

## 📱 Modules & Implemented Views (Matching Wireframes & UI Mockups)

1. **Welcome / Sign In Page (`/`)**:
   - Modern hero section with purple SaaS theme, dumbbell badge, and animated cards.
   - User authentication: Sign in with username/email & password, password visibility toggle, demo quick login, and user registration.

2. **Profile & Goals Setup Wizard**:
   - Multi-step onboarding to capture baseline details: Age, Gender, Height, Weight, and Activity Level.
   - Fitness Goal selection (Lose Weight, Build Muscle, Maintain Weight) and preferred activities (Gym, Running, Swimming, Walking).
   - AI calculation of BMR, TDEE, and daily targets for Calories, Protein, Carbs, and Fats.

3. **Dashboard Page**:
   - Personalized greeting ("Good morning, Kaya!").
   - 4 Top Metric Cards: Calories (1,850 / 2,300 kcal), Protein (105 / 140 g), Activity (7,240 steps), and Workout status.
   - Today's Nutrition progress bars, 7-day weight trend chart, AI insight callout, and recent activity logs.

4. **Nutrition Intelligence Page**:
   - Daily Summary card with Calories, Protein, Carbs, and Fat progress bars.
   - **Add Food Form**: Name with auto-complete from pre-seeded database, quantity, unit, and meal selection.
   - **Food Photo Analysis**: Computer vision image processing using **OpenCV** to segment colors, detect contours, estimate portion size, and classify meals with confidence percentage and nutritional breakdown.
   - **Today's Meals**: List of logged meals with instant calorie breakdown and deletion.
   - **Nutrient Distribution**: Donut chart (Protein 23%, Carbs 48%, Fat 29%) with center calorie display.
   - **Weekly Calorie Intake**: Bar chart displaying Mon–Sun intake against the dashed target goal.

5. **Fitness & Workout Tracker**:
   - Log Activity for Gym / Weightlifting, Running, Walking, Swimming, and Cycling.
   - Detailed logging: Sets, reps, weight lifted (kg), duration (min), distance, and calories burned.
   - Weekly summary stats: Workouts this week, total calories burned, training volume (kg), and frequency adherence.
   - Interactive workout table and weekly activity bar chart.

6. **Progress Tracking Page**:
   - Multi-period filters: 7 Days, 30 Days, 90 Days, and 6 Months.
   - Weight Trend line chart with target reference line.
   - Weight Summary: Starting weight, current weight, target weight, net weight change (-2.2 kg), and percentage progress bar.
   - Secondary trend sparklines: Calories, Protein, and Step count.
   - Modal to log new weight entries.

7. **Insights & Recommendations Page**:
   - Goal Achievement Donut (80% Goal Achieved).
   - Goal comparison horizontal bars for all macronutrients.
   - **Key Insights**: Algorithmic assessment with status badges (Caloric deficit on track, protein intake status, activity gap).
   - **Personalized Recommendations**: Actionable checklist with dietary, workout, hydration, and sleep suggestions.
   - **Overall Result Banner** with "Analyze Again" button that triggers real-time Pandas recalculation.

8. **Profile & Settings Page**:
   - Edit personal details, update goal settings, manage account password.
   - Academic Capstone Project credentials badge with course details.

---

## 🚀 How to Run the Project

### Prerequisites
Make sure Python is installed on your system.

### Running the Application

1. Open a terminal in this directory:
   ```bash
   cd "e:\fitsense AI"
   ```

2. Run the application:
   ```bash
   python app.py
   ```

3. Open your browser and navigate to:
   ```
   http://127.0.0.1:5000
   ```

### Demo Login Credentials
- **Username:** `kaya`
- **Password:** `kaya123`
*(Or click the "Quick Demo (Kaya)" button on the welcome page)*
