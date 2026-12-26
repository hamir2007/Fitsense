import matplotlib
matplotlib.use("Agg")  # Non-interactive backend for server
import matplotlib.pyplot as plt
import numpy as np
import os
from datetime import date, timedelta

def generate_progress_report_chart(dates, weights, calories, output_path: str):
    """
    Generates a high-resolution Matplotlib multi-panel summary chart
    styled with the FitSense AI purple & lavender brand theme.
    """
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11, 4.5), dpi=150)
    fig.patch.set_facecolor("#F8F9FD")

    # Panel 1: Weight Trend
    ax1.set_facecolor("#FFFFFF")
    ax1.plot(dates, weights, marker='o', color='#6C5CE7', linewidth=2.5, markersize=6, label='Weight (kg)')
    ax1.axhline(y=65.0, color='#10B981', linestyle='--', linewidth=1.5, label='Target (65.0 kg)')
    ax1.set_title("Weight Progression Trend", fontsize=12, fontweight='bold', color='#1E1B4B', pad=12)
    ax1.set_ylabel("Weight (kg)", fontsize=10, color='#475569')
    ax1.grid(True, linestyle=':', alpha=0.6, color='#CBD5E1')
    ax1.tick_params(colors='#64748B', labelsize=9)
    ax1.legend(frameon=True, facecolor='#FFFFFF', edgecolor='#ECEEF5')

    # Panel 2: Weekly Calorie Intake
    ax2.set_facecolor("#FFFFFF")
    colors = ['#DDD6FE' if i < len(calories)-1 else '#6C5CE7' for i in range(len(calories))]
    ax2.bar(dates, calories, color=colors, width=0.55, label='Intake (kcal)')
    ax2.axhline(y=2300, color='#6C5CE7', linestyle='--', linewidth=1.5, label='Target (2,300 kcal)')
    ax2.set_title("Weekly Calorie Distribution", fontsize=12, fontweight='bold', color='#1E1B4B', pad=12)
    ax2.set_ylabel("Calories (kcal)", fontsize=10, color='#475569')
    ax2.grid(True, linestyle=':', alpha=0.6, color='#CBD5E1')
    ax2.tick_params(colors='#64748B', labelsize=9)
    ax2.legend(frameon=True, facecolor='#FFFFFF', edgecolor='#ECEEF5')

    plt.tight_layout()
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    plt.savefig(output_path, facecolor=fig.get_facecolor(), edgecolor='none', bbox_inches='tight')
    plt.close()
    return output_path
