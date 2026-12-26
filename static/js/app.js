/**
 * FitSense AI - Interactive Frontend Engine
 * Dynamic Data Binding, Timezone-Safe Date Switching, Multi-Item Food Logging, Chart.js & OpenCV
 */

// Global Application State
const state = {
  currentUser: null,
  selectedDate: getTodayIso(),
  targets: {
    calories: 2200,
    protein: 130,
    carbs: 260,
    fat: 70,
    steps: 8000
  },
  todaySummary: {
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    steps: 0,
    workoutDone: false
  },
  todayMeals: [],
  todayWorkouts: [],
  weeklyCalories: { dates: [], labels: [], calories: [] },
  weeklyWorkouts: { dates: [], calories_burned: 0, workouts_this_week: 0, training_volume_kg: 0, active_days: 0 },
  progressData: { labels: [], weights: [], starting_weight: 0, current_weight: 0, target_weight: 0, weight_change: 0, progress_pct: 0 },
  activeRange: "7d",
  activeView: "nutrition",
  charts: {}
};

let foodRowCounter = 1;

// Initialize Application on Page Load
document.addEventListener("DOMContentLoaded", async () => {
  const savedDate = localStorage.getItem("fitsense_selected_date");
  if (savedDate) {
    state.selectedDate = savedDate;
  }
  updateDatePickersUI();

  const modalDate = document.getElementById("weight-modal-date");
  if (modalDate) {
    modalDate.value = state.selectedDate;
  }

  // Check user session
  await checkAuthAndLoad();
});

/* ==========================================================================
   TIMEZONE-SAFE DATE HANDLING (Local Date Arithmetic - No UTC Shifting)
   ========================================================================== */

function getTodayIso() {
  const now = new Date();
  return formatLocalDate(now);
}

function formatLocalDate(d) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseLocalDate(isoStr) {
  const parts = isoStr.split("-").map(Number);
  // Noon (12:00) prevents any midnight edge shifts or daylight saving boundary issues
  return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
}

function formatDateDisplay(isoDate) {
  const todayIso = getTodayIso();
  const d = parseLocalDate(isoDate);
  const dateText = d.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayIso = formatLocalDate(yesterday);

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowIso = formatLocalDate(tomorrow);

  if (isoDate === todayIso) return `Today : ${dateText}`;
  if (isoDate === yesterdayIso) return `Yesterday : ${dateText}`;
  if (isoDate === tomorrowIso) return `Tomorrow : ${dateText}`;
  return dateText;
}

function updateDatePickersUI() {
  const formatted = formatDateDisplay(state.selectedDate);
  ["dash", "nutr", "fit", "ins"].forEach(prefix => {
    const span = document.getElementById(`${prefix}-current-date`);
    if (span) span.innerText = formatted;
    const input = document.getElementById(`${prefix}-date-input`);
    if (input) input.value = state.selectedDate;
  });
}

async function onGlobalDateSelected(newDateIso) {
  if (!newDateIso) return;
  state.selectedDate = newDateIso;
  localStorage.setItem("fitsense_selected_date", newDateIso);
  updateDatePickersUI();
  notifyInfo(`Viewing records for: ${formatDateDisplay(newDateIso)}`);
  await refreshAllData();
}

async function stepDate(delta, event) {
  if (event) {
    event.stopPropagation();
    event.preventDefault();
  }
  const current = parseLocalDate(state.selectedDate);
  current.setDate(current.getDate() + delta);
  const newIso = formatLocalDate(current);
  await onGlobalDateSelected(newIso);
}

/* ==========================================================================
   AUTHENTICATION & SESSION
   ========================================================================== */

async function checkAuthAndLoad() {
  try {
    const res = await fetch("/api/user/profile", { credentials: "same-origin" });
    if (res.ok) {
      const data = await res.json();
      if (data.success && data.user) {
        state.currentUser = data.user;
        applyUserData(data.user);
        showAppShell();
        const savedView = localStorage.getItem("fitsense_active_view") || "nutrition";
        navigateTo(savedView);
        await refreshAllData();
        return;
      }
    }
  } catch (err) {
    console.log("No active user session");
  }
  showWelcomeScreen();
}

function showWelcomeScreen() {
  document.getElementById("view-welcome").style.display = "flex";
  document.getElementById("app-shell").style.display = "none";
}

function showAppShell() {
  document.getElementById("view-welcome").style.display = "none";
  document.getElementById("app-shell").style.display = "flex";
}

function navigateTo(viewName) {
  state.activeView = viewName;
  if (viewName !== "profile-setup") {
    localStorage.setItem("fitsense_active_view", viewName);
  }
  const views = ["dashboard", "nutrition", "fitness", "progress", "insights", "profile", "settings", "profile-setup"];
  views.forEach(v => {
    const el = document.getElementById(`view-${v}`);
    if (el) el.style.display = "none";
  });

  const targetView = (viewName === "settings") ? "profile" : viewName;
  const targetEl = document.getElementById(`view-${targetView}`);
  if (targetEl) targetEl.style.display = "block";

  document.querySelectorAll(".nav-item").forEach(item => {
    const dv = item.getAttribute("data-view");
    if (dv === viewName || (viewName === "settings" && dv === "settings")) {
      item.classList.add("active");
    } else {
      item.classList.remove("active");
    }
  });

  if (viewName === "dashboard") renderDashboardCharts();
  if (viewName === "nutrition") renderNutritionCharts();
  if (viewName === "fitness") renderFitnessCharts();
  if (viewName === "progress") {
    fetchProgressData();
    renderProgressCharts();
  }
  if (viewName === "insights") {
    fetchInsightsData();
    renderInsightsCharts();
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function showAuthMode(mode) {
  const loginBox = document.getElementById("auth-login-box");
  const registerBox = document.getElementById("auth-register-box");
  if (mode === "login") {
    loginBox.style.display = "block";
    registerBox.style.display = "none";
  } else {
    loginBox.style.display = "none";
    registerBox.style.display = "block";
  }
}

function togglePasswordVisibility(inputId) {
  const input = document.getElementById(inputId);
  if (input) input.type = (input.type === "password") ? "text" : "password";
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  const username = document.getElementById("login-username").value.trim();
  const password = document.getElementById("login-password").value.trim();

  try {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (data.success && data.user) {
      state.currentUser = data.user;
      applyUserData(data.user);
      showAppShell();
      navigateTo("dashboard");
      await refreshAllData();
      notifySuccess(`Welcome back, ${data.user.name || username}!`);
    } else {
      notifyError(data.message || "Invalid username or password");
    }
  } catch (err) {
    notifyError("Login error. Please verify the Flask server is running.");
  }
}

async function handleDemoLogin() {
  try {
    const res = await fetch("/api/demo-login", {
      method: "POST",
      credentials: "same-origin"
    });
    const data = await res.json();
    if (data.success && data.user) {
      state.currentUser = data.user;
      applyUserData(data.user);
      showAppShell();
      navigateTo("nutrition");
      await refreshAllData();
      notifySuccess("Signed in as Kaya Hamir Reddy (Demo Account)");
    }
  } catch (err) {
    notifyError("Could not connect to demo server.");
  }
}

async function handleRegisterSubmit(e) {
  e.preventDefault();
  const name = document.getElementById("reg-name").value.trim();
  const username = document.getElementById("reg-username").value.trim();
  const email = document.getElementById("reg-email").value.trim();
  const password = document.getElementById("reg-password").value.trim();

  try {
    const res = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ name, username, email, password })
    });
    const data = await res.json();
    if (data.success && data.user) {
      state.currentUser = data.user;
      applyUserData(data.user);
      showAppShell();
      if (document.getElementById("setup-name")) document.getElementById("setup-name").value = name;
      goToWizardStep(1);
      navigateTo("profile-setup");
      notifySuccess("Account created successfully! Please configure your baseline goals.");
    } else {
      notifyError(data.message || "Registration failed");
    }
  } catch (err) {
    notifyError("Failed to register. Please try again.");
  }
}

async function handleLogout() {
  try {
    await fetch("/api/logout", { method: "POST", credentials: "same-origin" });
  } catch (e) {}
  localStorage.removeItem("fitsense_active_view");
  localStorage.removeItem("fitsense_selected_date");
  state.currentUser = null;
  state.todayMeals = [];
  state.todayWorkouts = [];
  showWelcomeScreen();
  notifyInfo("You have been logged out.");
}

function applyUserData(user) {
  if (!user) return;
  state.currentUser = { ...state.currentUser, ...user };
  state.targets.calories = user.target_calories || 2200;
  state.targets.protein = user.target_protein || 130;
  state.targets.carbs = user.target_carbs || 260;
  state.targets.fat = user.target_fat || 70;

  const firstName = (user.name || "User").split(" ")[0];
  if (document.getElementById("top-user-name")) document.getElementById("top-user-name").innerText = firstName;
  if (document.getElementById("top-avatar-initial")) document.getElementById("top-avatar-initial").innerText = firstName[0].toUpperCase();
  if (document.getElementById("dash-greeting")) document.getElementById("dash-greeting").innerText = `Good day, ${firstName}!`;

  if (document.getElementById("prof-name")) document.getElementById("prof-name").value = user.name || "";
  if (document.getElementById("prof-age")) document.getElementById("prof-age").value = user.age || 20;
  if (document.getElementById("prof-gender")) document.getElementById("prof-gender").value = user.gender || "Male";
  if (document.getElementById("prof-height")) document.getElementById("prof-height").value = user.height || 172;
  if (document.getElementById("prof-weight")) document.getElementById("prof-weight").value = user.weight || 68.0;
  if (document.getElementById("prof-activity")) document.getElementById("prof-activity").value = user.activity_level || "Moderately Active";
  if (document.getElementById("prof-goal")) document.getElementById("prof-goal").value = user.goal || "Lose Weight";
  if (document.getElementById("prof-target-weight")) document.getElementById("prof-target-weight").value = user.target_weight || 65.0;
  if (document.getElementById("prof-freq")) document.getElementById("prof-freq").value = user.workout_frequency || "5 days / week";
  if (document.getElementById("prof-email")) document.getElementById("prof-email").value = user.email || "";
  if (document.getElementById("prof-username")) document.getElementById("prof-username").value = user.username || "";
}

/* ==========================================================================
   MASTER DATA REFRESH (Filtered by state.selectedDate)
   ========================================================================== */

async function refreshAllData() {
  await Promise.all([
    fetchNutritionData(),
    fetchFitnessData(),
    fetchProgressData(),
    fetchInsightsData()
  ]);
  updateDashboardDisplay();
}

/* ==========================================================================
   NUTRITION MODULE (Multi-Item Adding, Deleting, OpenCV Analysis)
   ========================================================================== */

// Multi-Item Row Management in Add Food Form
function addFoodItemRow() {
  foodRowCounter++;
  const container = document.getElementById("food-items-container");
  if (!container) return;

  const row = document.createElement("div");
  row.className = "food-item-row";
  row.setAttribute("data-row-id", foodRowCounter);
  row.style.cssText = "background: #FAF8FF; padding: 12px; border-radius: 10px; border: 1px solid #ECEEF5;";
  row.innerHTML = `
    <div class="form-group" style="margin-bottom: 8px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
        <label class="form-label" style="margin-bottom: 0;">Food Item #${foodRowCounter}</label>
        <span class="row-remove-btn" style="color: #EF4444; cursor: pointer; font-size: 0.8rem;" onclick="removeFoodItemRow(${foodRowCounter})" title="Remove item"><i class="fa-solid fa-trash"></i> Remove</span>
      </div>
      <input type="text" class="form-input food-row-name" placeholder="e.g. Chicken Breast, Rice, Dal" list="food-suggestions" required>
    </div>
    <div style="display: flex; gap: 10px;">
      <div style="flex: 1.2;">
        <label class="form-label" style="font-size: 0.78rem;">Quantity</label>
        <input type="number" class="form-input food-row-qty" placeholder="100" value="100" min="1" required>
      </div>
      <div style="flex: 1;">
        <label class="form-label" style="font-size: 0.78rem;">Unit</label>
        <select class="form-select food-row-unit">
          <option value="g">g</option>
          <option value="ml">ml</option>
          <option value="serving">serving</option>
          <option value="piece">piece</option>
        </select>
      </div>
    </div>
  `;
  container.appendChild(row);
  updateFoodRowsSummary();
}

function removeFoodItemRow(rowId) {
  const row = document.querySelector(`.food-item-row[data-row-id="${rowId}"]`);
  if (row) row.remove();
  updateFoodRowsSummary();
}

function updateFoodRowsSummary() {
  const rows = document.querySelectorAll(".food-item-row");
  const summaryText = document.getElementById("items-summary-text");
  if (summaryText) {
    summaryText.innerText = `${rows.length} item${rows.length === 1 ? '' : 's'} in meal`;
  }
  // Show or hide remove buttons
  rows.forEach((r, idx) => {
    const lbl = r.querySelector(".form-label");
    if (lbl) lbl.innerText = `Food Item #${idx + 1}`;
    const btn = r.querySelector(".row-remove-btn");
    if (btn) btn.style.display = rows.length > 1 ? "inline" : "none";
  });
}

function resetFoodRowsForm() {
  const container = document.getElementById("food-items-container");
  if (!container) return;
  foodRowCounter = 1;
  container.innerHTML = `
    <div class="food-item-row" data-row-id="1" style="background: #FAF8FF; padding: 12px; border-radius: 10px; border: 1px solid #ECEEF5;">
      <div class="form-group" style="margin-bottom: 8px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <label class="form-label" style="margin-bottom: 0;">Food Item #1</label>
          <span class="row-remove-btn" style="display: none; color: #EF4444; cursor: pointer; font-size: 0.8rem;" onclick="removeFoodItemRow(1)"><i class="fa-solid fa-trash"></i></span>
        </div>
        <input type="text" class="form-input food-row-name" placeholder="e.g. Rice (Cooked) or Chicken Breast" list="food-suggestions" required>
      </div>
      <div style="display: flex; gap: 10px;">
        <div style="flex: 1.2;">
          <label class="form-label" style="font-size: 0.78rem;">Quantity</label>
          <input type="number" class="form-input food-row-qty" placeholder="100" value="100" min="1" required>
        </div>
        <div style="flex: 1;">
          <label class="form-label" style="font-size: 0.78rem;">Unit</label>
          <select class="form-select food-row-unit">
            <option value="g">g</option>
            <option value="ml">ml</option>
            <option value="serving">serving</option>
            <option value="piece">piece</option>
          </select>
        </div>
      </div>
    </div>
  `;
  updateFoodRowsSummary();
}

async function handleAddFoodSubmit(e) {
  e.preventDefault();
  const meal = document.getElementById("food-input-meal").value;
  const rows = document.querySelectorAll(".food-item-row");
  const items = [];

  rows.forEach(r => {
    const nameInput = r.querySelector(".food-row-name");
    const qtyInput = r.querySelector(".food-row-qty");
    const unitSelect = r.querySelector(".food-row-unit");

    const name = nameInput ? nameInput.value.trim() : "";
    const qty = qtyInput ? (parseFloat(qtyInput.value) || 100) : 100;
    const unit = unitSelect ? unitSelect.value : "g";

    if (name) {
      items.push({ food_name: name, quantity: qty, unit: unit });
    }
  });

  if (items.length === 0) {
    notifyError("Please specify at least one food item.");
    return;
  }

  try {
    const res = await fetch("/api/nutrition/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        meal_type: meal,
        items: items,
        date: state.selectedDate
      })
    });
    const data = await res.json();
    if (data.success) {
      const itemDesc = items.length === 1 ? items[0].food_name : `${items.length} items`;
      notifySuccess(`Logged ${itemDesc} to ${meal} for ${formatDateDisplay(state.selectedDate)}!`);
      resetFoodRowsForm();
      await fetchNutritionData();
      await fetchInsightsData();
      updateDashboardDisplay();
    } else {
      notifyError(data.message || "Failed to record meal");
    }
  } catch (err) {
    notifyError("Server connection error while adding food.");
  }
}

async function fetchNutritionData() {
  try {
    const res = await fetch(`/api/nutrition/today?date=${state.selectedDate}`, { credentials: "same-origin" });
    if (!res.ok) return;
    const data = await res.json();
    if (data.success) {
      state.todayMeals = data.meals || [];
      const sum = data.summary || {};
      state.todaySummary.calories = sum.total_calories || 0;
      state.todaySummary.protein = sum.total_protein || 0;
      state.todaySummary.carbs = sum.total_carbs || 0;
      state.todaySummary.fat = sum.total_fat || 0;
      state.weeklyCalories = data.weekly_calories || { dates: [], labels: [], calories: [] };

      renderMealsList();
      updateNutritionSummaryDisplay();
      renderNutritionCharts();
    }
  } catch (err) {
    console.error("Error fetching nutrition:", err);
  }
}

function renderMealsList() {
  const container = document.getElementById("today-meals-container");
  const countBadge = document.getElementById("meals-count-badge");
  if (!container) return;

  if (countBadge) {
    const len = state.todayMeals.length;
    countBadge.innerText = `${len} meal${len === 1 ? '' : 's'} logged`;
  }

  if (state.todayMeals.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 28px 16px; color: var(--text-muted);">
        <i class="fa-solid fa-utensils" style="font-size: 2rem; color: #DDD6FE; margin-bottom: 8px;"></i>
        <p style="font-size: 0.9rem; font-weight: 600;">No meals recorded for this date.</p>
        <p style="font-size: 0.78rem;">Use the form on the left or analyze a food photo to record meals!</p>
      </div>
    `;
    return;
  }

  container.innerHTML = "";
  state.todayMeals.forEach(meal => {
    let icon = "fa-bowl-rice";
    if (meal.meal_type === "Breakfast") icon = "fa-egg";
    if (meal.meal_type === "Lunch") icon = "fa-drumstick-bite";
    if (meal.meal_type === "Dinner") icon = "fa-cubes-stacked";
    if (meal.meal_type === "Snack") icon = "fa-apple-whole";

    const row = document.createElement("div");
    row.className = "meal-row-card";
    row.innerHTML = `
      <div class="meal-row-left">
        <div class="meal-icon-avatar"><i class="fa-solid ${icon}"></i></div>
        <div>
          <div class="meal-title-name">${meal.meal_type}</div>
          <div class="meal-subtitle-items">${meal.food_name}</div>
        </div>
      </div>
      <div class="meal-calories-badge">
        ${meal.calories} kcal
        <button class="btn-remove-meal" onclick="handleDeleteMeal(${meal.id})" title="Delete Record">
          <i class="fa-solid fa-trash"></i>
        </button>
      </div>
    `;
    container.appendChild(row);
  });
}

function updateNutritionSummaryDisplay() {
  const s = state.todaySummary;
  const t = state.targets;

  const calPct = Math.min(100, t.calories > 0 ? Math.round((s.calories / t.calories) * 100) : 0);
  const protPct = Math.min(100, t.protein > 0 ? Math.round((s.protein / t.protein) * 100) : 0);
  const carbPct = Math.min(100, t.carbs > 0 ? Math.round((s.carbs / t.carbs) * 100) : 0);
  const fatPct = Math.min(100, t.fat > 0 ? Math.round((s.fat / t.fat) * 100) : 0);

  if (document.getElementById("nutr-val-cal")) document.getElementById("nutr-val-cal").innerHTML = `${s.calories.toLocaleString()} <span>/ ${t.calories.toLocaleString()} kcal</span>`;
  if (document.getElementById("nutr-pct-cal")) document.getElementById("nutr-pct-cal").innerText = `${calPct}%`;
  if (document.getElementById("nutr-bar-cal")) document.getElementById("nutr-bar-cal").style.width = `${calPct}%`;

  if (document.getElementById("nutr-val-prot")) document.getElementById("nutr-val-prot").innerHTML = `${Math.round(s.protein)} <span>/ ${t.protein} g</span>`;
  if (document.getElementById("nutr-pct-prot")) document.getElementById("nutr-pct-prot").innerText = `${protPct}%`;
  if (document.getElementById("nutr-bar-prot")) document.getElementById("nutr-bar-prot").style.width = `${protPct}%`;

  if (document.getElementById("nutr-val-carb")) document.getElementById("nutr-val-carb").innerHTML = `${Math.round(s.carbs)} <span>/ ${t.carbs} g</span>`;
  if (document.getElementById("nutr-pct-carb")) document.getElementById("nutr-pct-carb").innerText = `${carbPct}%`;
  if (document.getElementById("nutr-bar-carb")) document.getElementById("nutr-bar-carb").style.width = `${carbPct}%`;

  if (document.getElementById("nutr-val-fat")) document.getElementById("nutr-val-fat").innerHTML = `${Math.round(s.fat)} <span>/ ${t.fat} g</span>`;
  if (document.getElementById("nutr-pct-fat")) document.getElementById("nutr-pct-fat").innerText = `${fatPct}%`;
  if (document.getElementById("nutr-bar-fat")) document.getElementById("nutr-bar-fat").style.width = `${fatPct}%`;

  if (document.getElementById("donut-total-kcal")) document.getElementById("donut-total-kcal").innerText = s.calories.toLocaleString();
  const totalMacros = (s.protein + s.carbs + s.fat) || 1;
  const pRatio = Math.round((s.protein / totalMacros) * 100);
  const cRatio = Math.round((s.carbs / totalMacros) * 100);
  const fRatio = Math.max(0, 100 - pRatio - cRatio);

  if (document.getElementById("legend-prot-val")) document.getElementById("legend-prot-val").innerText = `${pRatio}% (${Math.round(s.protein)} g)`;
  if (document.getElementById("legend-carb-val")) document.getElementById("legend-carb-val").innerText = `${cRatio}% (${Math.round(s.carbs)} g)`;
  if (document.getElementById("legend-fat-val")) document.getElementById("legend-fat-val").innerText = `${fRatio}% (${Math.round(s.fat)} g)`;
}

async function handleDeleteMeal(mealId) {
  try {
    const res = await fetch(`/api/nutrition/log/${mealId}?date=${state.selectedDate}`, {
      method: "DELETE",
      credentials: "same-origin"
    });
    const data = await res.json();
    if (data.success) {
      notifyInfo("Meal record removed.");
      await fetchNutritionData();
      await fetchInsightsData();
      updateDashboardDisplay();
    }
  } catch (err) {
    notifyError("Failed to delete meal.");
  }
}

/* OpenCV Food Image Recognition */
let detectedFoodObj = null;

function handleFoodPhotoSelected(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(evt) {
    const previewWrap = document.getElementById("photo-preview-wrap");
    const previewImg = document.getElementById("photo-preview-img");
    previewImg.src = evt.target.result;
    previewWrap.style.display = "block";
    notifyInfo("Photo uploaded! Click 'Analyze' to process with OpenCV.");
  };
  reader.readAsDataURL(file);
}

async function triggerPhotoAnalysis() {
  const fileInput = document.getElementById("food-photo-file");
  if (!fileInput.files || fileInput.files.length === 0) {
    notifyError("Please choose or drop an image file first.");
    return;
  }

  const statusEl = document.getElementById("cv-analysis-status");
  const resultBox = document.getElementById("cv-analysis-result");
  statusEl.style.display = "block";
  resultBox.style.display = "none";

  const formData = new FormData();
  formData.append("image", fileInput.files[0]);

  try {
    const res = await fetch("/api/nutrition/analyze-photo", {
      method: "POST",
      credentials: "same-origin",
      body: formData
    });
    const data = await res.json();
    statusEl.style.display = "none";

    if (data.success) {
      detectedFoodObj = data;
      document.getElementById("cv-detected-food").innerText = `Detected: ${data.food_name} (${data.confidence}% confidence)`;
      document.getElementById("cv-detected-macros").innerText = `Est: ${data.calories} kcal • ${data.protein}g Protein • ${data.carbs}g Carbs • ${data.fat}g Fat`;
      resultBox.style.display = "block";
      notifySuccess(`OpenCV analyzed: ${data.food_name}!`);
    } else {
      notifyError(data.message || "OpenCV could not process image");
    }
  } catch (err) {
    statusEl.style.display = "none";
    notifyError("Photo analysis failed. Check image format.");
  }
}

async function addDetectedFoodToLog() {
  if (!detectedFoodObj) return;

  try {
    const res = await fetch("/api/nutrition/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        food_name: detectedFoodObj.food_name,
        quantity: detectedFoodObj.portion_grams || 250,
        unit: "g",
        meal_type: "Lunch",
        calories: detectedFoodObj.calories,
        protein: detectedFoodObj.protein,
        carbs: detectedFoodObj.carbs,
        fat: detectedFoodObj.fat,
        date: state.selectedDate
      })
    });
    const data = await res.json();
    if (data.success) {
      notifySuccess(`Saved ${detectedFoodObj.food_name} to meals for ${formatDateDisplay(state.selectedDate)}!`);
      document.getElementById("cv-analysis-result").style.display = "none";
      document.getElementById("photo-preview-wrap").style.display = "none";
      document.getElementById("food-photo-file").value = "";
      detectedFoodObj = null;
      await fetchNutritionData();
      await fetchInsightsData();
      updateDashboardDisplay();
    }
  } catch (err) {
    notifyError("Could not save analyzed food.");
  }
}

/* ==========================================================================
   FITNESS MODULE (Filtered by Date)
   ========================================================================== */

async function fetchFitnessData() {
  try {
    const res = await fetch(`/api/fitness/today?date=${state.selectedDate}`, { credentials: "same-origin" });
    if (!res.ok) return;
    const data = await res.json();
    if (data.success) {
      state.todayWorkouts = data.workouts || [];
      const sum = data.summary || {};
      state.weeklyWorkouts = sum;

      renderWorkoutTable();
      updateFitnessSummaryDisplay();
      renderFitnessCharts();
    }
  } catch (err) {
    console.error("Error fetching fitness:", err);
  }
}

function renderWorkoutTable() {
  const tbody = document.getElementById("today-workout-body");
  const countPill = document.getElementById("today-workout-count-pill");
  if (!tbody) return;

  if (countPill) {
    countPill.innerText = `${state.todayWorkouts.length} logged`;
  }

  if (state.todayWorkouts.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; color: var(--text-muted); padding: 32px 16px;">
          <i class="fa-solid fa-dumbbell" style="font-size: 1.5rem; color: #C4B5FD; display: block; margin-bottom: 8px;"></i>
          No workouts logged for this date. Use the form on the left to add your activity!
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = "";
  state.todayWorkouts.forEach(w => {
    const tr = document.createElement("tr");
    const isWeight = (w.activity_type || "").toLowerCase().includes("weight") || (w.activity_type || "").toLowerCase().includes("workout");
    const displayWtOrDist = isWeight 
      ? (w.weight_lifted > 0 ? `${w.weight_lifted} kg` : "-") 
      : (w.distance_km > 0 ? `${w.distance_km} km` : `${w.duration_min} min`);

    tr.innerHTML = `
      <td>
        <strong style="color: #1E1B4B;">${w.title || w.exercise_name}</strong>
        <span style="font-size: 0.74rem; color: var(--primary); display: block; font-weight: 600;">${w.activity_type}</span>
      </td>
      <td>${w.sets > 0 ? w.sets : '-'}</td>
      <td>${w.reps > 0 ? w.reps : '-'}</td>
      <td>${displayWtOrDist}</td>
      <td><span style="color: #D97706; font-weight: 700;"><i class="fa-solid fa-fire"></i> ${w.calories_burned} kcal</span></td>
      <td>
        <button class="btn-remove-meal" onclick="handleDeleteWorkout(${w.id})" title="Remove Exercise">
          <i class="fa-solid fa-trash"></i>
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function updateFitnessSummaryDisplay() {
  const sum = state.weeklyWorkouts;
  if (document.getElementById("fit-stat-workouts")) {
    document.getElementById("fit-stat-workouts").innerHTML = `${sum.workouts_this_week || 0} <span style="font-size: 0.9rem; font-weight: 500; color: var(--text-muted);">this week</span>`;
  }
  if (document.getElementById("fit-stat-burned")) {
    document.getElementById("fit-stat-burned").innerHTML = `${(sum.calories_burned || 0).toLocaleString()} <span style="font-size: 0.9rem; font-weight: 500; color: var(--text-muted);">kcal</span>`;
  }
  if (document.getElementById("fit-stat-volume")) {
    document.getElementById("fit-stat-volume").innerHTML = `${(sum.training_volume_kg || 0).toLocaleString()} <span style="font-size: 0.9rem; font-weight: 500; color: var(--text-muted);">kg</span>`;
  }
  if (document.getElementById("fit-stat-active-days")) {
    document.getElementById("fit-stat-active-days").innerText = `${sum.active_days || 0} active days`;
  }
}

function toggleWorkoutFields() {
  const type = document.getElementById("fit-input-type")?.value || "Workout";
  const gymFields = document.getElementById("gym-specific-fields");
  const cardioFields = document.getElementById("cardio-specific-fields");

  const isGym = (type === "Workout");
  if (gymFields) gymFields.style.display = isGym ? "block" : "none";
  if (cardioFields) cardioFields.style.display = isGym ? "none" : "block";

  calculateLiveWorkoutBurn();
}

// ============================================================================
// EXERCISE SUGGESTIONS CATALOG & DYNAMIC EXERCISE ROWS
// ============================================================================

const EXERCISE_SUGGESTIONS = [
  { name: "Machine Hack Squat", category: "Legs", sets: 3, reps: 12, weight: 60 },
  { name: "Calf Raise", category: "Legs", sets: 3, reps: 20, weight: 80 },
  { name: "Weighted Decline Crunch", category: "Core", sets: 3, reps: 12, weight: 20 },
  { name: "Plank Hold", category: "Core", sets: 3, reps: 60, weight: 0 },
  { name: "Bench Press", category: "Chest", sets: 3, reps: 10, weight: 60 },
  { name: "Incline DB Press", category: "Chest", sets: 3, reps: 10, weight: 24 },
  { name: "Lat Pulldown", category: "Back", sets: 3, reps: 10, weight: 50 },
  { name: "Barbell Squat", category: "Legs", sets: 4, reps: 10, weight: 70 },
  { name: "Barbell Row", category: "Back", sets: 3, reps: 10, weight: 55 },
  { name: "Dumbbell Curl", category: "Arms", sets: 3, reps: 12, weight: 14 },
  { name: "Shoulder Press", category: "Shoulders", sets: 3, reps: 10, weight: 40 },
  { name: "Tricep Pushdown", category: "Arms", sets: 3, reps: 12, weight: 25 },
  { name: "Leg Extension", category: "Legs", sets: 3, reps: 12, weight: 45 },
  { name: "Leg Curl", category: "Legs", sets: 3, reps: 12, weight: 40 },
  { name: "Deadlift", category: "Back/Legs", sets: 3, reps: 8, weight: 90 }
];

let fitnessRowCounter = 1;

function renderExerciseSuggestions(rowId, filterText = "") {
  const grid = document.getElementById(`fit-sugg-grid-${rowId}`);
  if (!grid) return;

  const q = (filterText || "").toLowerCase().trim();
  const list = q 
    ? EXERCISE_SUGGESTIONS.filter(ex => ex.name.toLowerCase().includes(q) || ex.category.toLowerCase().includes(q))
    : EXERCISE_SUGGESTIONS;

  if (list.length === 0) {
    grid.innerHTML = `<span style="font-size: 0.74rem; color: #94A3B8; padding: 4px;">No matching exercises found.</span>`;
    return;
  }

  grid.innerHTML = list.map(ex => `
    <div class="fit-sugg-chip" onclick="selectExerciseSuggestion(${rowId}, '${ex.name.replace(/'/g, "\\'")}', ${ex.sets}, ${ex.reps}, ${ex.weight})">
      <span>${ex.name}</span>
      <span class="chip-cat">(${ex.category})</span>
    </div>
  `).join("");
}

function showExSuggestions(rowId) {
  document.querySelectorAll(".fit-sugg-popover").forEach(p => p.style.display = "none");
  const popover = document.getElementById(`fit-sugg-popover-${rowId}`);
  if (!popover) return;
  const input = document.getElementById(`fit-ex-name-${rowId}`);
  renderExerciseSuggestions(rowId, input ? input.value : "");
  popover.style.display = "block";
}

function closeExSuggestions(rowId) {
  const popover = document.getElementById(`fit-sugg-popover-${rowId}`);
  if (popover) popover.style.display = "none";
}

function filterExSuggestions(rowId) {
  const input = document.getElementById(`fit-ex-name-${rowId}`);
  const popover = document.getElementById(`fit-sugg-popover-${rowId}`);
  if (popover) {
    popover.style.display = "block";
    renderExerciseSuggestions(rowId, input ? input.value : "");
  }
}

function selectExerciseSuggestion(rowId, name, sets, reps, weight) {
  const nameInput = document.getElementById(`fit-ex-name-${rowId}`);
  const setsInput = document.getElementById(`fit-ex-sets-${rowId}`);
  const repsInput = document.getElementById(`fit-ex-reps-${rowId}`);
  const weightInput = document.getElementById(`fit-ex-weight-${rowId}`);

  if (nameInput) nameInput.value = name;
  if (setsInput && sets) setsInput.value = sets;
  if (repsInput && reps) repsInput.value = reps;
  if (weightInput && weight !== undefined) weightInput.value = weight;

  closeExSuggestions(rowId);
  calculateLiveWorkoutBurn();
  notifyInfo(`Selected ${name} (${sets} sets x ${reps} reps @ ${weight} kg)`);
}

function addFitnessExerciseRow() {
  fitnessRowCounter++;
  const container = document.getElementById("fitness-exercises-container");
  if (!container) return;

  const rowId = fitnessRowCounter;
  const rowDiv = document.createElement("div");
  rowDiv.className = "fitness-exercise-item";
  rowDiv.id = `fit-row-${rowId}`;
  rowDiv.setAttribute("data-row-id", rowId);

  rowDiv.innerHTML = `
    <div class="fit-row-header">
      <span class="fit-row-label">Exercise</span>
      <button type="button" class="fit-btn-remove-row" id="fit-remove-btn-${rowId}" onclick="removeFitnessExerciseRow(${rowId})" title="Remove Exercise">
        <i class="fa-solid fa-trash"></i>
      </button>
    </div>

    <div class="form-group" style="position: relative; margin-bottom: 8px;">
      <label class="form-label" style="font-size: 0.78rem;">Exercise Name</label>
      <div style="position: relative;">
        <input type="text" class="form-input fit-ex-name" id="fit-ex-name-${rowId}" placeholder="Click to select or type exercise..." onclick="showExSuggestions(${rowId})" onfocus="showExSuggestions(${rowId})" oninput="filterExSuggestions(${rowId})" autocomplete="off" required>
        <i class="fa-solid fa-chevron-down" style="position: absolute; right: 12px; top: 50%; transform: translateY(-50%); color: #94A3B8; pointer-events: none; font-size: 0.75rem;"></i>
      </div>

      <div class="fit-sugg-popover" id="fit-sugg-popover-${rowId}" style="display: none;">
        <div class="fit-sugg-header">
          <span><i class="fa-solid fa-bolt" style="color: #F59E0B;"></i> Suggested Exercises</span>
          <span class="fit-sugg-close" onclick="closeExSuggestions(${rowId})">&times;</span>
        </div>
        <div class="fit-sugg-chips-grid" id="fit-sugg-grid-${rowId}">
        </div>
      </div>
    </div>

    <div style="display: grid; grid-template-columns: 1fr 1fr 1.2fr; gap: 8px;">
      <div>
        <label class="form-label" style="font-size: 0.74rem;">Sets</label>
        <input type="number" class="form-input fit-ex-sets" id="fit-ex-sets-${rowId}" placeholder="3" value="3" min="1" oninput="calculateLiveWorkoutBurn()">
      </div>
      <div>
        <label class="form-label" style="font-size: 0.74rem;">Reps</label>
        <input type="number" class="form-input fit-ex-reps" id="fit-ex-reps-${rowId}" placeholder="10" value="10" min="1" oninput="calculateLiveWorkoutBurn()">
      </div>
      <div>
        <label class="form-label" style="font-size: 0.74rem;">Weight (kg)</label>
        <input type="number" step="0.5" class="form-input fit-ex-weight" id="fit-ex-weight-${rowId}" placeholder="60" value="60" oninput="calculateLiveWorkoutBurn()">
      </div>
    </div>
  `;

  container.appendChild(rowDiv);
  updateFitnessRowLabels();
  calculateLiveWorkoutBurn();

  const newInput = document.getElementById(`fit-ex-name-${rowId}`);
  if (newInput) {
    newInput.focus();
    showExSuggestions(rowId);
  }
}

function removeFitnessExerciseRow(rowId) {
  const row = document.getElementById(`fit-row-${rowId}`);
  if (row) {
    row.remove();
    updateFitnessRowLabels();
    calculateLiveWorkoutBurn();
  }
}

function updateFitnessRowLabels() {
  const container = document.getElementById("fitness-exercises-container");
  if (!container) return;
  const rows = container.querySelectorAll(".fitness-exercise-item");
  rows.forEach((r, idx) => {
    const lbl = r.querySelector(".fit-row-label");
    if (lbl) lbl.innerText = `Exercise ${idx + 1}`;
    const removeBtn = r.querySelector(".fit-btn-remove-row");
    if (removeBtn) {
      removeBtn.style.display = rows.length > 1 ? "inline-block" : "none";
    }
  });
}

// Global click listener to close suggestion popovers when clicking outside
document.addEventListener("click", function(e) {
  if (!e.target.closest(".fitness-exercise-item")) {
    document.querySelectorAll(".fit-sugg-popover").forEach(p => p.style.display = "none");
  }
});

function calculateLiveWorkoutBurn() {
  const type = document.getElementById("fit-input-type")?.value || "Workout";
  const duration = parseInt(document.getElementById("fit-input-duration")?.value) || 30;
  const calsInput = document.getElementById("fit-input-cals");

  let burn = 180;
  if (type === "Workout") {
    const container = document.getElementById("fitness-exercises-container");
    let totalVolume = 0;
    if (container) {
      const rows = container.querySelectorAll(".fitness-exercise-item");
      rows.forEach(r => {
        const s = parseInt(r.querySelector(".fit-ex-sets")?.value) || 3;
        const rep = parseInt(r.querySelector(".fit-ex-reps")?.value) || 10;
        const w = parseFloat(r.querySelector(".fit-ex-weight")?.value) || 0;
        totalVolume += (s * rep * w);
      });
    }
    const baseDurationBurn = duration * 5.5;
    const volumeBurn = totalVolume * 0.012;
    burn = Math.round(baseDurationBurn + volumeBurn);
  } else if (type === "Running") {
    const dist = parseFloat(document.getElementById("fit-input-distance")?.value) || 5.0;
    burn = Math.round(dist * 68 * 1.036);
  } else if (type === "Walking") {
    const dist = parseFloat(document.getElementById("fit-input-distance")?.value) || 4.0;
    burn = Math.round(dist * 68 * 0.72);
  } else if (type === "Cycling") {
    const dist = parseFloat(document.getElementById("fit-input-distance")?.value) || 10.0;
    burn = Math.round(dist * 28 + (duration * 4));
  } else if (type === "Swimming") {
    burn = Math.round(duration * 9.5);
  }

  if (burn <= 0) burn = 150;
  if (calsInput) calsInput.value = burn;
}

async function handleLogActivitySubmit(e) {
  e.preventDefault();
  const type = document.getElementById("fit-input-type")?.value || "Workout";
  const duration = parseInt(document.getElementById("fit-input-duration")?.value) || 30;
  const burned = parseInt(document.getElementById("fit-input-cals")?.value) || 180;
  const distance = parseFloat(document.getElementById("fit-input-distance")?.value) || 0;

  try {
    let payload = {};
    if (type === "Workout") {
      const rows = document.querySelectorAll("#fitness-exercises-container .fitness-exercise-item");
      const exercises = [];
      rows.forEach(r => {
        const name = r.querySelector(".fit-ex-name")?.value.trim();
        const sets = parseInt(r.querySelector(".fit-ex-sets")?.value) || 3;
        const reps = parseInt(r.querySelector(".fit-ex-reps")?.value) || 10;
        const weight = parseFloat(r.querySelector(".fit-ex-weight")?.value) || 0;
        if (name) {
          exercises.push({ name, sets, reps, weight });
        }
      });

      if (exercises.length === 0) {
        notifyError("Please enter at least one exercise name");
        return;
      }

      payload = {
        activity_type: "Workout",
        exercises: exercises,
        duration_min: duration,
        calories_burned: burned,
        date: state.selectedDate
      };
    } else {
      const cardioName = document.getElementById("fit-cardio-name")?.value.trim() || type;
      payload = {
        activity_type: type,
        exercise_name: cardioName,
        title: cardioName,
        sets: 0,
        reps: 0,
        weight_lifted: 0,
        distance_km: distance,
        duration_min: duration,
        calories_burned: burned,
        date: state.selectedDate
      };
    }

    const res = await fetch("/api/fitness/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      notifySuccess(data.message || `Logged activities successfully!`);
      // Reset form back to 1 clean initial row
      const container = document.getElementById("fitness-exercises-container");
      if (container) {
        container.innerHTML = `
          <div class="fitness-exercise-item" id="fit-row-1" data-row-id="1">
            <div class="fit-row-header">
              <span class="fit-row-label">Exercise 1</span>
              <button type="button" class="fit-btn-remove-row" id="fit-remove-btn-1" onclick="removeFitnessExerciseRow(1)" title="Remove Exercise" style="display: none;">
                <i class="fa-solid fa-trash"></i>
              </button>
            </div>
            <div class="form-group" style="position: relative; margin-bottom: 8px;">
              <label class="form-label" style="font-size: 0.78rem;">Exercise Name</label>
              <div style="position: relative;">
                <input type="text" class="form-input fit-ex-name" id="fit-ex-name-1" placeholder="Click to select or type exercise..." onclick="showExSuggestions(1)" onfocus="showExSuggestions(1)" oninput="filterExSuggestions(1)" autocomplete="off" required>
                <i class="fa-solid fa-chevron-down" style="position: absolute; right: 12px; top: 50%; transform: translateY(-50%); color: #94A3B8; pointer-events: none; font-size: 0.75rem;"></i>
              </div>
              <div class="fit-sugg-popover" id="fit-sugg-popover-1" style="display: none;">
                <div class="fit-sugg-header">
                  <span><i class="fa-solid fa-bolt" style="color: #F59E0B;"></i> Suggested Exercises</span>
                  <span class="fit-sugg-close" onclick="closeExSuggestions(1)">&times;</span>
                </div>
                <div class="fit-sugg-chips-grid" id="fit-sugg-grid-1"></div>
              </div>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr 1.2fr; gap: 8px;">
              <div>
                <label class="form-label" style="font-size: 0.74rem;">Sets</label>
                <input type="number" class="form-input fit-ex-sets" id="fit-ex-sets-1" placeholder="3" value="3" min="1" oninput="calculateLiveWorkoutBurn()">
              </div>
              <div>
                <label class="form-label" style="font-size: 0.74rem;">Reps</label>
                <input type="number" class="form-input fit-ex-reps" id="fit-ex-reps-1" placeholder="10" value="10" min="1" oninput="calculateLiveWorkoutBurn()">
              </div>
              <div>
                <label class="form-label" style="font-size: 0.74rem;">Weight (kg)</label>
                <input type="number" step="0.5" class="form-input fit-ex-weight" id="fit-ex-weight-1" placeholder="60" value="60" oninput="calculateLiveWorkoutBurn()">
              </div>
            </div>
          </div>
        `;
        fitnessRowCounter = 1;
      }
      const cardioInput = document.getElementById("fit-cardio-name");
      if (cardioInput) cardioInput.value = "";

      await fetchFitnessData();
      await fetchInsightsData();
      updateDashboardDisplay();
    } else {
      notifyError(data.message || "Failed to log workout");
    }
  } catch (err) {
    notifyError("Server error while recording activity");
  }
}

async function handleDeleteWorkout(workoutId) {
  try {
    const res = await fetch(`/api/fitness/log/${workoutId}?date=${state.selectedDate}`, {
      method: "DELETE",
      credentials: "same-origin"
    });
    const data = await res.json();
    if (data.success) {
      notifyInfo("Workout exercise removed.");
      await fetchFitnessData();
      await fetchInsightsData();
      updateDashboardDisplay();
    }
  } catch (err) {
    notifyError("Could not remove exercise");
  }
}

async function handleDeleteWorkout(workoutId) {
  try {
    const res = await fetch(`/api/fitness/log/${workoutId}?date=${state.selectedDate}`, {
      method: "DELETE",
      credentials: "same-origin"
    });
    const data = await res.json();
    if (data.success) {
      notifyInfo("Workout exercise removed.");
      await fetchFitnessData();
      await fetchInsightsData();
      updateDashboardDisplay();
    }
  } catch (err) {
    notifyError("Could not remove exercise");
  }
}

/* ==========================================================================
   PROGRESS MODULE
   ========================================================================== */

async function fetchProgressData() {
  try {
    const res = await fetch(`/api/progress/trends?range=${state.activeRange}`, { credentials: "same-origin" });
    if (!res.ok) return;
    const data = await res.json();
    if (data.success && data.data) {
      state.progressData = data.data;
      updateProgressDisplay();
      renderProgressCharts();
    }
  } catch (err) {
    console.error("Error fetching progress:", err);
  }
}

function updateProgressDisplay() {
  const p = state.progressData;
  if (document.getElementById("prog-start-wt")) document.getElementById("prog-start-wt").innerText = `${p.starting_weight.toFixed(1)} kg`;
  if (document.getElementById("prog-curr-wt")) document.getElementById("prog-curr-wt").innerText = `${p.current_weight.toFixed(1)} kg`;
  if (document.getElementById("prog-goal-wt")) document.getElementById("prog-goal-wt").innerText = `${p.target_weight.toFixed(1)} kg`;
  if (document.getElementById("prog-change-wt")) {
    const sign = p.weight_change > 0 ? "+" : "";
    document.getElementById("prog-change-wt").innerText = `${sign}${p.weight_change} kg`;
    document.getElementById("prog-change-wt").style.color = p.weight_change <= 0 ? "#10B981" : "#EF4444";
  }
  if (document.getElementById("prog-pct-label")) document.getElementById("prog-pct-label").innerText = `${p.progress_pct}%`;
  if (document.getElementById("prog-pct-bar")) document.getElementById("prog-pct-bar").style.width = `${p.progress_pct}%`;
}

function switchProgressRange(range, btn) {
  state.activeRange = range;
  document.querySelectorAll(".filter-pill").forEach(p => p.classList.remove("active"));
  if (btn) btn.classList.add("active");
  fetchProgressData();
  notifyInfo(`Displaying progress over ${range.toUpperCase()}`);
}

function openLogStepsModal() {
  const modal = document.getElementById("modal-log-steps");
  if (modal) {
    document.getElementById("steps-modal-date").value = state.selectedDate;
    modal.classList.add("active");
  }
}

function closeLogStepsModal() {
  document.getElementById("modal-log-steps")?.classList.remove("active");
}

async function handleLogStepsSubmit(e) {
  e.preventDefault();
  const stepsVal = parseInt(document.getElementById("steps-modal-input").value, 10);
  const modeVal = document.getElementById("steps-modal-mode").value;
  const dateVal = document.getElementById("steps-modal-date").value;
  try {
    const res = await fetch("/api/progress/log-steps", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ steps: stepsVal, mode: modeVal, date: dateVal })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      state.todaySummary.steps = data.steps;
      closeLogStepsModal();
      showToast(data.message || "Steps updated!", "success");
      updateDashboardDisplay();
      await loadInsightsData();
    } else {
      showToast(data.message || "Failed to update steps", "error");
    }
  } catch (err) {
    console.error("Steps logging failed:", err);
    showToast("Error saving steps record", "error");
  }
}

function openLogWeightModal() {
  const modal = document.getElementById("modal-log-weight");
  if (modal) {
    document.getElementById("weight-modal-date").value = state.selectedDate;
    modal.classList.add("active");
  }
}

function closeLogWeightModal() {
  document.getElementById("modal-log-weight")?.classList.remove("active");
}

async function handleLogWeightSubmit(e) {
  e.preventDefault();
  const wt = parseFloat(document.getElementById("weight-modal-input").value);
  const dateVal = document.getElementById("weight-modal-date").value;

  try {
    const res = await fetch("/api/progress/log-weight", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ weight: wt, date: dateVal })
    });
    const data = await res.json();
    if (data.success) {
      notifySuccess(`Recorded weight: ${wt} kg for ${formatDateDisplay(dateVal)}`);
      closeLogWeightModal();
      await fetchProgressData();
      await fetchUserDataOnly();
    }
  } catch (err) {
    notifyError("Failed to record weight");
  }
}

/* ==========================================================================
   INSIGHTS & RECOMMENDATIONS (Filtered by Date)
   ========================================================================== */

async function fetchInsightsData() {
  try {
    const res = await fetch(`/api/insights/summary?date=${state.selectedDate}`, { credentials: "same-origin" });
    if (!res.ok) return;
    const data = await res.json();
    if (data.success && data.insights) {
      applyInsightsDisplay(data.insights);
      renderInsightsCharts();
    }
  } catch (err) {
    console.error("Error fetching insights:", err);
  }
}

function applyInsightsDisplay(ins) {
  if (!ins) return;

  const pct = ins.goal_achieved_pct || 0;
  if (document.getElementById("ins-goal-pct")) document.getElementById("ins-goal-pct").innerText = `${pct}%`;

  const d = ins.daily_summary || {};
  state.todaySummary.steps = d.steps || 0;
  if (document.getElementById("ins-stat-cals")) document.getElementById("ins-stat-cals").innerText = `${d.calories || 0} / ${d.target_calories || 2200} kcal`;
  if (document.getElementById("ins-stat-prot")) document.getElementById("ins-stat-prot").innerText = `${Math.round(d.protein || 0)} / ${d.target_protein || 130} g`;
  if (document.getElementById("ins-stat-steps")) document.getElementById("ins-stat-steps").innerText = `${(d.steps || 0).toLocaleString()} steps`;
  updateDashboardDisplay();

  const hasWorkouts = state.todayWorkouts.length > 0;
  if (document.getElementById("ins-stat-workout")) {
    document.getElementById("ins-stat-workout").innerHTML = hasWorkouts 
      ? `Completed <i class="fa-solid fa-check"></i>` 
      : `Pending`;
    document.getElementById("ins-stat-workout").style.color = hasWorkouts ? "#10B981" : "#6C5CE7";
  }

  const comp = ins.goal_comparison || {};
  const cPct = comp.calories_pct || 0;
  const pPct = comp.protein_pct || 0;
  const crPct = comp.carbs_pct || 0;
  const fPct = comp.fat_pct || 0;

  if (document.getElementById("ins-pct-cals")) document.getElementById("ins-pct-cals").innerText = `${cPct}%`;
  if (document.getElementById("ins-bar-cals")) document.getElementById("ins-bar-cals").style.width = `${cPct}%`;

  if (document.getElementById("ins-pct-prot")) document.getElementById("ins-pct-prot").innerText = `${pPct}%`;
  if (document.getElementById("ins-bar-prot")) document.getElementById("ins-bar-prot").style.width = `${pPct}%`;

  if (document.getElementById("ins-pct-carb")) document.getElementById("ins-pct-carb").innerText = `${crPct}%`;
  if (document.getElementById("ins-bar-carb")) document.getElementById("ins-bar-carb").style.width = `${crPct}%`;

  if (document.getElementById("ins-pct-fat")) document.getElementById("ins-pct-fat").innerText = `${fPct}%`;
  if (document.getElementById("ins-bar-fat")) document.getElementById("ins-bar-fat").style.width = `${fPct}%`;

  const insightsList = document.getElementById("ins-key-list");
  if (insightsList && ins.key_insights) {
    insightsList.innerHTML = "";
    ins.key_insights.forEach(item => {
      const card = document.createElement("div");
      card.className = `insight-point-card ${item.type}`;
      const icon = item.type === "success" ? "fa-check" : (item.type === "warning" ? "fa-triangle-exclamation" : "fa-circle-info");
      card.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${item.text}</span>`;
      insightsList.appendChild(card);
    });
  }

  const recsList = document.getElementById("ins-recs-list");
  if (recsList && ins.recommendations) {
    recsList.innerHTML = "";
    ins.recommendations.forEach(rec => {
      const card = document.createElement("div");
      card.className = "rec-item-card";
      card.innerHTML = `<i class="fa-solid fa-check"></i> <span>${rec}</span>`;
      recsList.appendChild(card);
    });
  }

  if (document.getElementById("ins-overall-status") && ins.overall_status) {
    document.getElementById("ins-overall-status").innerText = ins.overall_status;
  }
  if (document.getElementById("ins-overall-message") && ins.overall_message) {
    document.getElementById("ins-overall-message").innerText = ins.overall_message;
  }
}

async function triggerAnalyzeAgain() {
  notifyInfo("Pandas and NumPy re-evaluating records...");
  try {
    const res = await fetch(`/api/insights/recalculate?date=${state.selectedDate}`, { method: "POST", credentials: "same-origin" });
    const data = await res.json();
    if (data.success && data.insights) {
      applyInsightsDisplay(data.insights);
      renderInsightsCharts();
      notifySuccess("Analysis updated with fresh records!");
    }
  } catch (err) {
    notifyError("Could not refresh analytics");
  }
}

/* ==========================================================================
   DASHBOARD UPDATE
   ========================================================================== */

function updateDashboardDisplay() {
  const s = state.todaySummary;
  const t = state.targets;

  const calPct = Math.min(100, t.calories > 0 ? Math.round((s.calories / t.calories) * 100) : 0);
  const protPct = Math.min(100, t.protein > 0 ? Math.round((s.protein / t.protein) * 100) : 0);
  const carbPct = Math.min(100, t.carbs > 0 ? Math.round((s.carbs / t.carbs) * 100) : 0);
  const fatPct = Math.min(100, t.fat > 0 ? Math.round((s.fat / t.fat) * 100) : 0);

  if (document.getElementById("dash-stat-calories")) {
    document.getElementById("dash-stat-calories").innerHTML = `${s.calories.toLocaleString()} <span class="stat-target">/ ${t.calories.toLocaleString()} kcal</span>`;
  }
  if (document.getElementById("dash-prog-calories")) document.getElementById("dash-prog-calories").style.width = `${calPct}%`;

  if (document.getElementById("dash-stat-protein")) {
    document.getElementById("dash-stat-protein").innerHTML = `${Math.round(s.protein)} <span class="stat-target">/ ${t.protein} g</span>`;
  }
  if (document.getElementById("dash-prog-protein")) document.getElementById("dash-prog-protein").style.width = `${protPct}%`;

  const stepsCount = s.steps || 0;
  const stepsTarget = t.steps || 8000;
  const stepsPct = Math.min(100, stepsTarget > 0 ? Math.round((stepsCount / stepsTarget) * 100) : 0);
  if (document.getElementById("dash-stat-steps")) {
    document.getElementById("dash-stat-steps").innerHTML = `${stepsCount.toLocaleString()} <span class="stat-target">/ ${stepsTarget.toLocaleString()} steps</span>`;
  }
  if (document.getElementById("dash-prog-steps")) document.getElementById("dash-prog-steps").style.width = `${stepsPct}%`;

  const hasWorkouts = state.todayWorkouts.length > 0;
  if (document.getElementById("dash-stat-workout-badge")) {
    document.getElementById("dash-stat-workout-badge").innerHTML = hasWorkouts ? `Completed <i class="fa-solid fa-check"></i>` : `Pending`;
    document.getElementById("dash-stat-workout-badge").style.color = hasWorkouts ? "#10B981" : "#6C5CE7";
  }
  if (document.getElementById("dash-prog-workout")) document.getElementById("dash-prog-workout").style.width = hasWorkouts ? "100%" : "0%";

  if (document.getElementById("dash-bar-cal-val")) document.getElementById("dash-bar-cal-val").innerText = `${s.calories} / ${t.calories} kcal (${calPct}%)`;
  if (document.getElementById("dash-nutr-bar-cal")) document.getElementById("dash-nutr-bar-cal").style.width = `${calPct}%`;

  if (document.getElementById("dash-bar-prot-val")) document.getElementById("dash-bar-prot-val").innerText = `${Math.round(s.protein)} / ${t.protein} g (${protPct}%)`;
  if (document.getElementById("dash-nutr-bar-prot")) document.getElementById("dash-nutr-bar-prot").style.width = `${protPct}%`;

  if (document.getElementById("dash-bar-carb-val")) document.getElementById("dash-bar-carb-val").innerText = `${Math.round(s.carbs)} / ${t.carbs} g (${carbPct}%)`;
  if (document.getElementById("dash-nutr-bar-carb")) document.getElementById("dash-nutr-bar-carb").style.width = `${carbPct}%`;

  if (document.getElementById("dash-bar-fat-val")) document.getElementById("dash-bar-fat-val").innerText = `${Math.round(s.fat)} / ${t.fat} g (${fatPct}%)`;
  if (document.getElementById("dash-nutr-bar-fat")) document.getElementById("dash-nutr-bar-fat").style.width = `${fatPct}%`;

  const recentList = document.getElementById("dash-recent-activities-list");
  if (recentList) {
    if (state.todayWorkouts.length === 0) {
      recentList.innerHTML = `<div style="color:var(--text-muted); font-size:0.88rem; padding: 12px 0;">No exercises logged for this date. Click 'Add Workout' above!</div>`;
    } else {
      recentList.innerHTML = "";
      state.todayWorkouts.slice(0, 3).forEach(w => {
        const item = document.createElement("div");
        item.className = "activity-item-row";
        const isRun = (w.activity_type || "").toLowerCase().includes("run") || (w.activity_type || "").toLowerCase().includes("walk");
        const isCycle = (w.activity_type || "").toLowerCase().includes("cycl");
        const isSwim = (w.activity_type || "").toLowerCase().includes("swim");
        const icon = isRun ? "fa-person-running" : (isCycle ? "fa-person-biking" : (isSwim ? "fa-person-swimming" : "fa-dumbbell"));
        const displayName = w.title || w.exercise_name || "Workout";
        item.innerHTML = `
          <div class="activity-left">
            <div class="activity-icon"><i class="fa-solid ${icon}"></i></div>
            <div>
              <div class="activity-name">${displayName}</div>
              <div class="activity-date">${formatDateDisplay(state.selectedDate)} • ${w.sets > 0 ? w.sets + ' sets • ' : ''}${w.calories_burned} kcal</div>
            </div>
          </div>
          <span class="status-badge-pill">${w.activity_type}</span>
        `;
        recentList.appendChild(item);
      });
    }
  }

  renderDashboardCharts();
}

/* ==========================================================================
   PROFILE SETUP WIZARD & SETTINGS
   ========================================================================== */

function goToWizardStep(step) {
  document.getElementById("wiz-step-1").style.display = (step === 1) ? "block" : "none";
  document.getElementById("wiz-step-2").style.display = (step === 2) ? "block" : "none";
  document.getElementById("wiz-step-3").style.display = (step === 3) ? "block" : "none";

  for (let i = 1; i <= 3; i++) {
    const ind = document.getElementById(`wiz-step-${i}-ind`);
    if (i === step) ind.className = "wizard-step-indicator active";
    else if (i < step) ind.className = "wizard-step-indicator completed";
    else ind.className = "wizard-step-indicator";
  }
}

function calculateAndReviewTargets() {
  const weight = parseFloat(document.getElementById("setup-weight").value) || 70.0;
  const height = parseFloat(document.getElementById("setup-height").value) || 175.0;
  const age = parseInt(document.getElementById("setup-age").value) || 20;
  const gender = document.getElementById("setup-gender").value;
  const goal = document.getElementById("setup-goal").value;
  const activity = document.getElementById("setup-activity").value;

  let bmr = (10 * weight) + (6.25 * height) - (5 * age);
  bmr = (gender === "Male") ? bmr + 5 : bmr - 161;

  const actMultipliers = {
    "Sedentary": 1.2,
    "Lightly Active": 1.375,
    "Moderately Active": 1.55,
    "Very Active": 1.725,
    "Extra Active": 1.9
  };
  const tdee = bmr * (actMultipliers[activity] || 1.55);

  let targetCals = Math.round(tdee);
  let protein = Math.round(weight * 1.8);
  let fat = Math.round((targetCals * 0.25) / 9);
  let carbs = Math.round((targetCals - (protein * 4) - (fat * 9)) / 4);

  if (goal === "Lose Weight") {
    targetCals = Math.max(1500, Math.round(tdee - 450));
    carbs = Math.round((targetCals - (protein * 4) - (fat * 9)) / 4);
  } else if (goal === "Build Muscle") {
    targetCals = Math.round(tdee + 350);
    protein = Math.round(weight * 2.2);
  }

  document.getElementById("calc-calories").innerText = `${targetCals.toLocaleString()} kcal`;
  document.getElementById("calc-protein").innerText = `${protein} g`;
  document.getElementById("calc-carbs").innerText = `${carbs} g`;
  document.getElementById("calc-fat").innerText = `${fat} g`;

  state.targets = { calories: targetCals, protein, carbs, fat, steps: 8000 };
  goToWizardStep(3);
}

async function saveProfileAndLaunchDashboard() {
  const name = document.getElementById("setup-name").value;
  const age = parseInt(document.getElementById("setup-age").value) || 20;
  const gender = document.getElementById("setup-gender").value;
  const height = parseFloat(document.getElementById("setup-height").value) || 175;
  const weight = parseFloat(document.getElementById("setup-weight").value) || 70;
  const activity = document.getElementById("setup-activity").value;
  const goal = document.getElementById("setup-goal").value;
  const targetWt = parseFloat(document.getElementById("setup-target-weight").value) || 65;
  const freq = document.getElementById("setup-freq").value;

  try {
    await fetch("/api/user/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        name, age, gender, height, weight,
        activity_level: activity,
        goal, target_weight: targetWt,
        workout_frequency: freq
      })
    });

    await fetch("/api/user/targets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(state.targets)
    });

    notifySuccess("Profile and fitness targets saved!");
    await checkAuthAndLoad();
    navigateTo("nutrition");
  } catch (err) {
    notifyError("Could not save profile settings.");
  }
}

async function handleSaveProfileChanges() {
  const name = document.getElementById("prof-name").value;
  const age = parseInt(document.getElementById("prof-age").value);
  const gender = document.getElementById("prof-gender").value;
  const height = parseFloat(document.getElementById("prof-height").value);
  const weight = parseFloat(document.getElementById("prof-weight").value);
  const activity = document.getElementById("prof-activity").value;
  const goal = document.getElementById("prof-goal").value;
  const targetWeight = parseFloat(document.getElementById("prof-target-weight").value);
  const freq = document.getElementById("prof-freq").value;
  const email = document.getElementById("prof-email").value;

  try {
    const res = await fetch("/api/user/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        name, age, gender, height, weight, activity_level: activity,
        goal, target_weight: targetWeight, workout_frequency: freq, email
      })
    });
    const data = await res.json();
    if (data.success && data.user) {
      applyUserData(data.user);
      notifySuccess("Profile changes updated successfully!");
      await fetchProgressData();
    }
  } catch (err) {
    notifyError("Failed to update profile.");
  }
}

async function fetchUserDataOnly() {
  try {
    const res = await fetch("/api/user/profile", { credentials: "same-origin" });
    if (res.ok) {
      const data = await res.json();
      if (data.user) applyUserData(data.user);
    }
  } catch (e) {}
}

/* ==========================================================================
   DATA RESET & DEMO RESTORE
   ========================================================================== */

async function handleClearMyData() {
  if (!confirm("Are you sure you want to clear all your logged meals, workouts, and progress records to start completely fresh?")) {
    return;
  }
  try {
    const res = await fetch("/api/system/clear-my-data", {
      method: "POST",
      credentials: "same-origin"
    });
    const data = await res.json();
    if (data.success) {
      notifySuccess("Your account data has been reset to a clean state!");
      await refreshAllData();
      navigateTo("nutrition");
    }
  } catch (err) {
    notifyError("Failed to reset records.");
  }
}

async function handleResetDemo() {
  if (!confirm("This will reset the entire system back to the original demo state for Kaya Hamir Reddy. Proceed?")) {
    return;
  }
  try {
    const res = await fetch("/api/system/reset-demo", {
      method: "POST",
      credentials: "same-origin"
    });
    const data = await res.json();
    if (data.success) {
      notifySuccess("System restored to demo state!");
      await checkAuthAndLoad();
    }
  } catch (err) {
    notifyError("Failed to reset demo.");
  }
}

/* ==========================================================================
   CHART.JS VISUALIZATION GENERATORS
   ========================================================================== */

function renderNutritionCharts() {
  const donutCanvas = document.getElementById("chart-nutrient-donut");
  if (donutCanvas) {
    if (state.charts.nutrientDonut) state.charts.nutrientDonut.destroy();
    const p = state.todaySummary.protein || 0;
    const c = state.todaySummary.carbs || 0;
    const f = state.todaySummary.fat || 0;
    const hasData = (p + c + f) > 0;

    state.charts.nutrientDonut = new Chart(donutCanvas.getContext("2d"), {
      type: "doughnut",
      data: {
        labels: ["Protein", "Carbs", "Fat"],
        datasets: [{
          data: hasData ? [p, c, f] : [1, 1, 1],
          backgroundColor: hasData ? ["#6C5CE7", "#A29BFE", "#C4B5FD"] : ["#EAEBF4", "#F1F3F9", "#E2E8F0"],
          borderWidth: 0,
          hoverOffset: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "75%",
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => hasData ? ` ${ctx.label}: ${Math.round(ctx.raw)} g` : ' No logs'
            }
          }
        }
      }
    });
  }

  const barCanvas = document.getElementById("chart-weekly-calories");
  if (barCanvas) {
    if (state.charts.weeklyCalories) state.charts.weeklyCalories.destroy();
    const labels = state.weeklyCalories.labels && state.weeklyCalories.labels.length > 0
      ? state.weeklyCalories.labels
      : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const cals = state.weeklyCalories.calories && state.weeklyCalories.calories.length > 0
      ? state.weeklyCalories.calories
      : [0, 0, 0, 0, 0, 0, state.todaySummary.calories];
    const targetVal = state.targets.calories || 2200;

    state.charts.weeklyCalories = new Chart(barCanvas.getContext("2d"), {
      type: "bar",
      data: {
        labels: labels,
        datasets: [
          {
            label: "Calories Consumed",
            data: cals,
            backgroundColor: (ctx) => ctx.dataIndex === labels.length - 1 ? "#6C5CE7" : "#DDD6FE",
            borderRadius: 6,
            barThickness: 26
          },
          {
            type: "line",
            label: `Goal (${targetVal.toLocaleString()} kcal)`,
            data: labels.map(() => targetVal),
            borderColor: "#6C5CE7",
            borderDash: [6, 6],
            borderWidth: 2,
            pointRadius: 0,
            fill: false
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            min: 0,
            max: Math.max(...cals, targetVal) + 400,
            grid: { color: "#F1F3F9" },
            ticks: { font: { family: "Plus Jakarta Sans" } }
          },
          x: { grid: { display: false } }
        },
        plugins: { legend: { display: false } }
      }
    });
  }
}

function renderDashboardCharts() {
  const dashWeightCanvas = document.getElementById("chart-dash-weight");
  if (dashWeightCanvas && state.progressData.weights) {
    if (state.charts.dashWeight) state.charts.dashWeight.destroy();
    const wts = state.progressData.weights.slice(-7);
    const lbls = (state.progressData.labels || []).slice(-7);

    state.charts.dashWeight = new Chart(dashWeightCanvas.getContext("2d"), {
      type: "line",
      data: {
        labels: lbls.length > 0 ? lbls : ["Today"],
        datasets: [{
          data: wts.length > 0 ? wts : [state.currentUser?.weight || 68.0],
          borderColor: "#6C5CE7",
          backgroundColor: "rgba(108, 92, 231, 0.08)",
          borderWidth: 3,
          fill: true,
          tension: 0.35,
          pointBackgroundColor: "#6C5CE7",
          pointRadius: 5
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { grid: { color: "#F1F3F9" } },
          x: { grid: { display: false } }
        },
        plugins: { legend: { display: false } }
      }
    });
  }
}

function renderFitnessCharts() {
  const fitCanvas = document.getElementById("chart-weekly-workout-cals");
  if (fitCanvas) {
    if (state.charts.fitCals) state.charts.fitCals.destroy();
    const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const sampleBurn = [0, 0, 0, 0, 0, 0, 0];
    const todayBurn = state.todayWorkouts.reduce((acc, w) => acc + (w.calories_burned || 0), 0);
    sampleBurn[6] = todayBurn;

    state.charts.fitCals = new Chart(fitCanvas.getContext("2d"), {
      type: "bar",
      data: {
        labels: days,
        datasets: [{
          data: sampleBurn,
          backgroundColor: "#7B61FF",
          borderRadius: 6,
          barThickness: 24
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { min: 0, grid: { color: "#F1F3F9" } },
          x: { grid: { display: false } }
        },
        plugins: { legend: { display: false } }
      }
    });
  }
}

function renderProgressCharts() {
  const progWeightCanvas = document.getElementById("chart-progress-weight");
  if (progWeightCanvas) {
    if (state.charts.progWeight) state.charts.progWeight.destroy();
    const lbls = state.progressData.labels || [];
    const wts = state.progressData.weights || [];
    const targetW = state.progressData.target_weight || 65.0;

    state.charts.progWeight = new Chart(progWeightCanvas.getContext("2d"), {
      type: "line",
      data: {
        labels: lbls.length > 0 ? lbls : ["Today"],
        datasets: [
          {
            label: "Actual Weight (kg)",
            data: wts.length > 0 ? wts : [state.currentUser?.weight || 68.0],
            borderColor: "#6C5CE7",
            backgroundColor: "rgba(108, 92, 231, 0.1)",
            borderWidth: 3,
            pointRadius: 6,
            pointBackgroundColor: "#6C5CE7",
            fill: true,
            tension: 0.3
          },
          {
            label: `Target (${targetW.toFixed(1)} kg)`,
            data: (lbls.length > 0 ? lbls : ["Today"]).map(() => targetW),
            borderColor: "#10B981",
            borderDash: [5, 5],
            borderWidth: 2,
            pointRadius: 0,
            fill: false
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { grid: { color: "#F1F3F9" } },
          x: { grid: { display: false } }
        },
        plugins: {
          legend: { position: "top", labels: { font: { family: "Plus Jakarta Sans" } } }
        }
      }
    });
  }

  initSparkline("chart-trend-calories", [state.todaySummary.calories, state.todaySummary.calories], "#6C5CE7");
  initSparkline("chart-trend-protein", [state.todaySummary.protein, state.todaySummary.protein], "#7B61FF");
  initSparkline("chart-trend-steps", [0, state.todaySummary.steps || 0], "#10B981");
}

function initSparkline(canvasId, data, color) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  if (state.charts[canvasId]) state.charts[canvasId].destroy();
  state.charts[canvasId] = new Chart(canvas.getContext("2d"), {
    type: "line",
    data: {
      labels: data.map((_, i) => `${i + 1}`),
      datasets: [{
        data: data,
        borderColor: color,
        borderWidth: 2.5,
        pointRadius: 3,
        pointBackgroundColor: color,
        tension: 0.35,
        fill: false
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: { grid: { color: "#F8F9FD" } },
        x: { display: false }
      },
      plugins: { legend: { display: false } }
    }
  });
}

function renderInsightsCharts() {
  const goalCanvas = document.getElementById("chart-goal-achieved-donut");
  if (goalCanvas) {
    if (state.charts.goalAchievedDonut) state.charts.goalAchievedDonut.destroy();
    const pct = parseInt(document.getElementById("ins-goal-pct")?.innerText) || 0;

    state.charts.goalAchievedDonut = new Chart(goalCanvas.getContext("2d"), {
      type: "doughnut",
      data: {
        datasets: [{
          data: [pct, Math.max(0, 100 - pct)],
          backgroundColor: ["#6C5CE7", "#EAEBF4"],
          borderWidth: 0,
          circumference: 360
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "80%",
        plugins: { legend: { display: false }, tooltip: { enabled: false } }
      }
    });
  }

  const trendsCanvas = document.getElementById("chart-ins-trends");
  if (trendsCanvas) {
    if (state.charts.insTrends) state.charts.insTrends.destroy();
    const days = state.weeklyCalories.labels && state.weeklyCalories.labels.length > 0 
      ? state.weeklyCalories.labels 
      : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const cals = state.weeklyCalories.calories && state.weeklyCalories.calories.length > 0 
      ? state.weeklyCalories.calories 
      : [0, 0, 0, 0, 0, 0, state.todaySummary.calories];
    const targetC = state.targets.calories || 2200;

    state.charts.insTrends = new Chart(trendsCanvas.getContext("2d"), {
      type: "line",
      data: {
        labels: days,
        datasets: [
          {
            label: "Calories",
            data: cals,
            borderColor: "#6C5CE7",
            backgroundColor: "rgba(108, 92, 231, 0.08)",
            borderWidth: 2.5,
            fill: true,
            pointRadius: 4,
            pointBackgroundColor: "#6C5CE7",
            tension: 0.35
          },
          {
            label: "Goal",
            data: days.map(() => targetC),
            borderColor: "#6C5CE7",
            borderDash: [5, 5],
            borderWidth: 1.5,
            pointRadius: 0,
            fill: false
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { grid: { color: "#F1F3F9" } },
          x: { grid: { display: false } }
        },
        plugins: { legend: { display: false } }
      }
    });
  }
}

/* ==========================================================================
   GLOBAL SEARCH & MODAL HELPERS
   ========================================================================== */

function handleGlobalSearch(e) {
  const query = e.target.value.toLowerCase().trim();
  if (e.key === "Enter" && query) {
    if (query.includes("food") || query.includes("rice") || query.includes("chicken") || query.includes("diet") || query.includes("salad")) {
      navigateTo("nutrition");
    } else if (query.includes("workout") || query.includes("gym") || query.includes("exercise") || query.includes("bench")) {
      navigateTo("fitness");
    } else if (query.includes("weight") || query.includes("trend") || query.includes("progress")) {
      navigateTo("progress");
    } else if (query.includes("insight") || query.includes("recommend") || query.includes("analysis")) {
      navigateTo("insights");
    } else {
      notifyInfo(`Searching for "${query}"...`);
    }
  }
}

function openAcademicModal() {
  document.getElementById("modal-academic")?.classList.add("active");
}

function closeAcademicModal() {
  document.getElementById("modal-academic")?.classList.remove("active");
}

/* ==========================================================================
   TOAST NOTIFICATION HELPER
   ========================================================================== */

function notifySuccess(msg) { showToast(msg, "success"); }
function notifyError(msg) { showToast(msg, "error"); }
function notifyInfo(msg) { showToast(msg, "info"); }

function showToast(message, type = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast ${type}`;

  let icon = "fa-circle-info";
  if (type === "success") icon = "fa-circle-check";
  if (type === "error") icon = "fa-circle-xmark";

  toast.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(100%)";
    toast.style.transition = "all 0.3s ease";
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}
