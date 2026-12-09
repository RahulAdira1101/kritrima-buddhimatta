// Read-aloud narration — script builder for the generated recovery diet
// chart. Separate from scriptBuilder.ts (which narrates report findings)
// because a diet chart has its own shape (meals, timeline, supplements...)
// rather than a Finding array.
import { applyPronunciationOverrides } from './pronunciationDictionary';
import type { NarrationSegment } from './scriptBuilder';

interface MealSlot {
  time: string;
  foods: string[];
  notes?: string;
}

interface DietChartForNarration {
  overview?: string;
  duration?: string;
  dailyCalories?: string;
  waterIntake?: string;
  meals?: Record<string, MealSlot | undefined>;
  foodBenefits?: { food: string; targetedCondition: string; scienceBehind: string }[];
  recoveryTimeline?: {
    week1?: string;
    weeks2to4?: string;
    months2to3?: string;
    longTerm?: string;
  };
  avoidFoods?: string[];
  supplements?: string[];
  specialNotes?: string[];
}

const MEAL_LABELS: Record<string, string> = {
  earlyMorning: 'Early Morning',
  breakfast: 'Breakfast',
  midMorning: 'Mid-Morning Snack',
  lunch: 'Lunch',
  eveningSnack: 'Evening Snack',
  dinner: 'Dinner',
};

const TIMELINE_LABELS: Record<string, string> = {
  week1: 'Week 1',
  weeks2to4: 'Weeks 2 to 4',
  months2to3: 'Months 2 to 3',
  longTerm: '6+ Months',
};

function segment(id: string, title: string, text: string): NarrationSegment {
  return { findingId: id, title, text: applyPronunciationOverrides(text) };
}

export function buildDietChartScript(chart: DietChartForNarration): NarrationSegment[] {
  const segments: NarrationSegment[] = [];

  const overviewParts = [
    chart.duration ? `Plan duration: ${chart.duration}.` : '',
    chart.dailyCalories ? `Daily calories: ${chart.dailyCalories}.` : '',
    chart.waterIntake ? `Daily water: ${chart.waterIntake}.` : '',
    chart.overview || '',
  ].filter(Boolean);
  if (overviewParts.length > 0) {
    segments.push(segment('diet-overview', 'Plan Overview', overviewParts.join(' ')));
  }

  for (const [key, label] of Object.entries(MEAL_LABELS)) {
    const meal = chart.meals?.[key];
    if (!meal) continue;
    const parts = [
      meal.time ? `At ${meal.time}.` : '',
      meal.foods?.length ? meal.foods.join(', ') + '.' : '',
      meal.notes || '',
    ].filter(Boolean);
    segments.push(segment(`diet-meal-${key}`, label, parts.join(' ')));
  }

  (chart.foodBenefits || []).forEach((fb, i) => {
    segments.push(segment(
      `diet-benefit-${i}`,
      fb.food,
      `Helps with ${fb.targetedCondition}. ${fb.scienceBehind}`,
    ));
  });

  const timeline = chart.recoveryTimeline as Record<string, string | undefined> | undefined;
  for (const [key, label] of Object.entries(TIMELINE_LABELS)) {
    const text = timeline?.[key];
    if (!text) continue;
    segments.push(segment(`diet-timeline-${key}`, label, text));
  }

  if (chart.avoidFoods?.length) {
    segments.push(segment('diet-avoid', 'Foods to Avoid', chart.avoidFoods.join(', ') + '.'));
  }

  if (chart.supplements?.length) {
    segments.push(segment('diet-supplements', 'Recommended Supplements', chart.supplements.join(', ') + '.'));
  }

  if (chart.specialNotes?.length) {
    segments.push(segment('diet-notes', 'Important Notes', chart.specialNotes.join(' ')));
  }

  return segments;
}
