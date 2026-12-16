import type { Translation } from "../../types.ts";

/**
 * The macOS widget (src/widget/): what the widget gallery says of each one,
 * and the few words of its own. Its other words are the screens' own.
 */
const widget = {
  "widget.readiness.description": "Recovery and last night's sleep.",
  "widget.comingUp.description": "Today's session and the days after it.",
  "widget.openApp": "Open Heracles Records to bring this up to date.",
  "widget.sleep.noneYet": "Last night isn't synced yet.",
  "widget.sleep.description": "Last night's sleep, stage by stage.",
  "widget.week.description": "This week's training and its intensity trend.",
  "widget.labours.description": "How far you are through the Twelve Labours.",
  "widget.labours.complete": "{complete} of 12 complete",
  "widget.lastSession.title": "Latest session",
  "widget.lastSession.description": "Your latest session: its route, figures and heart rate zones.",
  "widget.lastSession.noneSport": "No sessions of this sport yet.",
  "widget.muscles.title": "Muscle distribution",
  "widget.muscles.upper": "Upper",
  "widget.muscles.lower": "Lower",
  "widget.training.title": "Training",
  "widget.training.description": "Your sessions, time, distance and load, added up.",
  "widget.training.d7": "Last 7 days",
  "widget.training.d30": "Last 30 days",
  "widget.training.d365": "Last 365 days",
  "widget.training.none": "No sessions in this period.",
  "widget.training.period": "Period",
  "widget.setting.sport": "Sport",
  "widget.setting.allSports": "All sports",
  "widget.setting.focus": "Focus",
  "widget.setting.automatic": "Automatic",
  "widget.runningFitness.description": "Your running fitness from COROS, and the four abilities behind it.",
  "widget.runningFitness.none": "COROS has not scored your running fitness yet.",
  "widget.runningEngine.title": "VO2 max",
  "widget.runningEngine.description": "Your VO2max, how it rates for your age, and how it has moved.",
  "widget.runningEngine.none": "COROS has not given you a VO2max yet.",
};

export default widget;
export type WidgetMessages = Translation<typeof widget>;
