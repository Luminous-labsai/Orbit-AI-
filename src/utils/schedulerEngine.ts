import type {
  AutomationEventType,
  AutomationRule,
  ScheduleItem,
} from '../types/orbit.ts';

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function parseScheduleTime(
  cadence: string
): { hour: number; minute: number } | null {
  const match = cadence.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (match) {
    let hour = Number(match[1]);
    const minute = match[2] ? Number(match[2]) : 0;
    const meridiem = match[3].toLowerCase();
    if (hour < 1 || hour > 12 || minute < 0 || minute > 59) {
      return null;
    }
    if (meridiem === 'pm' && hour !== 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    return { hour, minute };
  }

  const twentyFourMatch = cadence.match(/\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/i);
  if (twentyFourMatch) {
    return {
      hour: Number(twentyFourMatch[1]),
      minute: Number(twentyFourMatch[2]),
    };
  }

  return null;
}

export function isManualCadence(cadence: string): boolean {
  return /\b(manual|on\s*demand|paused)\b/i.test(cadence.trim());
}

export function validateScheduleCadence(cadence: string): {
  valid: boolean;
  reason?: string;
} {
  const clean = cadence.trim();
  if (!clean) {
    return {
      valid: false,
      reason: 'Enter a cadence such as "Every Monday, 9:00 AM" or "Manual / On demand".',
    };
  }

  if (isManualCadence(clean)) {
    return { valid: true };
  }

  const lower = clean.toLowerCase();
  const hasInterval =
    /\bevery\s+\d+\s*sec(?:ond)?s?\b/i.test(lower) ||
    /\bevery\s+(?:\d+\s*)?min(?:ute)?s?\b/i.test(lower) ||
    /\bhourly\b|\bevery\s+(?:\d+\s*)?hours?\b/i.test(lower);
  const hasRecurrence =
    /\b(first\s+day\s+of\s+month|monthly|1st\s+of\s+(?:the\s+)?month)\b/i.test(lower) ||
    /\bweekdays?\b/i.test(lower) ||
    /\b(daily|every\s+day|morning|afternoon|evening)\b/i.test(lower) ||
    Object.keys(WEEKDAYS).some((token) => new RegExp(`\\b${token}\\b`, 'i').test(lower));
  const hasExplicitTime = parseScheduleTime(clean) !== null;

  if (hasInterval || hasRecurrence || hasExplicitTime) {
    return { valid: true };
  }

  return {
    valid: false,
    reason:
      'Unrecognized cadence. Try "Weekdays, 9:00 AM", "Every Monday, 9:00 AM", "Every 15 minutes", "Monthly", or "Manual / On demand".',
  };
}

export function computeNextRunAt(
  cadence: string,
  fromDate: Date = new Date()
): Date | null {
  const clean = cadence.trim();
  if (!clean || isManualCadence(clean)) {
    return null;
  }

  const lower = clean.toLowerCase();
  const baseMs = fromDate.getTime();

  // "Every N seconds" (minimum 10 seconds to prevent tight loops)
  const secMatch = lower.match(/\bevery\s+(\d+)\s*sec(?:ond)?s?\b/);
  if (secMatch) {
    const secs = Math.max(10, Number(secMatch[1]) || 30);
    return new Date(baseMs + secs * 1000);
  }

  // "Every minute" or "Every N minutes"
  const minMatch = lower.match(/\bevery\s+(?:(\d+)\s*)?min(?:ute)?s?\b/);
  if (minMatch) {
    const mins = Math.max(1, Number(minMatch[1]) || 1);
    return new Date(baseMs + mins * 60_000);
  }

  // "Hourly" or "Every hour" or "Every N hours"
  const hourIntervalMatch = lower.match(/\bevery\s+(?:(\d+)\s*)?hours?\b/);
  if (lower.includes('hourly') || hourIntervalMatch) {
    const hours = Math.max(1, Number(hourIntervalMatch?.[1]) || 1);
    const next = new Date(baseMs + hours * 3_600_000);
    return next;
  }

  const parsedTime = parseScheduleTime(clean) ?? { hour: 9, minute: 0 };

  // "First day of month" / "Monthly"
  if (/\b(first\s+day\s+of\s+month|monthly|1st\s+of\s+(?:the\s+)?month)\b/i.test(lower)) {
    const candidate = new Date(fromDate);
    candidate.setDate(1);
    candidate.setHours(parsedTime.hour, parsedTime.minute, 0, 0);
    if (candidate.getTime() <= baseMs) {
      candidate.setMonth(candidate.getMonth() + 1, 1);
      candidate.setHours(parsedTime.hour, parsedTime.minute, 0, 0);
    }
    return candidate;
  }

  // "Weekdays" / "Every weekday"
  if (/\bweekdays?\b/i.test(lower)) {
    const candidate = new Date(fromDate);
    candidate.setHours(parsedTime.hour, parsedTime.minute, 0, 0);
    if (candidate.getTime() <= baseMs) {
      candidate.setDate(candidate.getDate() + 1);
    }
    while (candidate.getDay() === 0 || candidate.getDay() === 6) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate;
  }

  // Specific weekday: "Every Monday, 9:00 AM", "Friday at 4:00 PM", etc.
  for (const [token, targetDay] of Object.entries(WEEKDAYS)) {
    const dayRegex = new RegExp(`\\b${token}\\b`, 'i');
    if (dayRegex.test(lower)) {
      const candidate = new Date(fromDate);
      candidate.setHours(parsedTime.hour, parsedTime.minute, 0, 0);
      const currentDay = candidate.getDay();
      let delta = (targetDay - currentDay + 7) % 7;
      if (delta === 0 && candidate.getTime() <= baseMs) {
        delta = 7;
      }
      candidate.setDate(candidate.getDate() + delta);
      return candidate;
    }
  }

  // "Daily" / "Every day" / "Every morning" / fallback for unrecognized recurring strings with a time
  if (
    /\b(daily|every\s+day|morning|afternoon|evening)\b/i.test(lower) ||
    parseScheduleTime(clean) !== null
  ) {
    const effectiveTime =
      parseScheduleTime(clean) ??
      (lower.includes('evening')
        ? { hour: 18, minute: 0 }
        : lower.includes('afternoon')
        ? { hour: 14, minute: 0 }
        : { hour: 9, minute: 0 });
    const candidate = new Date(fromDate);
    candidate.setHours(effectiveTime.hour, effectiveTime.minute, 0, 0);
    if (candidate.getTime() <= baseMs) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate;
  }

  // Safe default for custom text cadences: run in 24 hours so background scheduler can still honor them
  return new Date(baseMs + 24 * 3_600_000);
}

export function formatTime12Hour(date: Date): string {
  const rawHour = date.getHours();
  const minute = date.getMinutes();
  const ampm = rawHour >= 12 ? 'PM' : 'AM';
  const hour12 = rawHour % 12 === 0 ? 12 : rawHour % 12;
  return `${hour12}:${String(minute).padStart(2, '0')} ${ampm}`;
}

export function formatShortTimestamp(input: Date | string = new Date()): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) {
    return typeof input === 'string' ? input : 'Just now';
  }
  const month = MONTH_NAMES[date.getMonth()];
  const day = date.getDate();
  return `${month} ${day}, ${formatTime12Hour(date)}`;
}

export function formatNextRunLabel(
  nextRunAt: string | Date | null | undefined,
  cadence: string,
  now: Date = new Date()
): string {
  if (isManualCadence(cadence)) {
    return 'On demand';
  }
  if (!nextRunAt) {
    const derived = cadence.replace(/^every\s+/i, '').trim();
    return derived
      ? `Next: ${derived.charAt(0).toUpperCase()}${derived.slice(1)}`
      : 'Next: Scheduled';
  }
  const target = typeof nextRunAt === 'string' ? new Date(nextRunAt) : nextRunAt;
  if (Number.isNaN(target.getTime())) {
    return 'Next: Scheduled';
  }

  const diffMs = target.getTime() - now.getTime();
  if (diffMs <= 0) {
    return 'Next: Due now';
  }
  if (diffMs < 60_000) {
    const secs = Math.max(1, Math.ceil(diffMs / 1000));
    return `Next: in ${secs}s`;
  }
  if (diffMs < 3_600_000) {
    const mins = Math.max(1, Math.round(diffMs / 60_000));
    return `Next: in ${mins}m`;
  }

  const sameDay =
    target.getFullYear() === now.getFullYear() &&
    target.getMonth() === now.getMonth() &&
    target.getDate() === now.getDate();
  if (sameDay) {
    return `Next: Today, ${formatTime12Hour(target)}`;
  }

  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const isTomorrow =
    target.getFullYear() === tomorrow.getFullYear() &&
    target.getMonth() === tomorrow.getMonth() &&
    target.getDate() === tomorrow.getDate();
  if (isTomorrow) {
    return `Next: Tomorrow, ${formatTime12Hour(target)}`;
  }

  const weekday = WEEKDAY_SHORT[target.getDay()];
  const month = MONTH_NAMES[target.getMonth()];
  const day = target.getDate();
  return `Next: ${weekday}, ${month} ${day}, ${formatTime12Hour(target)}`;
}

export function isScheduleDue(
  schedule: Pick<ScheduleItem, 'enabled' | 'cadence' | 'nextRunAt'>,
  now: Date = new Date()
): boolean {
  if (!schedule.enabled || isManualCadence(schedule.cadence)) {
    return false;
  }
  if (!schedule.nextRunAt) {
    return false;
  }
  const ts = Date.parse(schedule.nextRunAt);
  if (Number.isNaN(ts)) {
    return false;
  }
  return ts <= now.getTime();
}

export function normalizeScheduleItem(
  item: ScheduleItem,
  now: Date = new Date()
): ScheduleItem {
  if (isManualCadence(item.cadence)) {
    return {
      ...item,
      nextRunAt: undefined,
      nextRun: 'On demand',
    };
  }

  let nextRunDate: Date | null = null;
  if (item.nextRunAt) {
    const parsed = new Date(item.nextRunAt);
    if (!Number.isNaN(parsed.getTime())) {
      nextRunDate = parsed;
    }
  }
  if (!nextRunDate) {
    nextRunDate = computeNextRunAt(item.cadence, now);
  }

  const nextRunAt = nextRunDate ? nextRunDate.toISOString() : undefined;
  return {
    ...item,
    nextRunAt,
    nextRun: formatNextRunLabel(nextRunAt, item.cadence, now),
  };
}

export function reconcileSchedules(
  incoming: ScheduleItem[],
  existing: ScheduleItem[],
  now: Date = new Date()
): ScheduleItem[] {
  const existingById = new Map(existing.map((item) => [item.id, item]));
  return incoming.map((item) => {
    const normalizedIncoming = normalizeScheduleItem(item, now);
    const serverCopy = existingById.get(item.id);
    if (!serverCopy) {
      return normalizedIncoming;
    }

    const incomingRunTs = normalizedIncoming.lastRunAtIso
      ? Date.parse(normalizedIncoming.lastRunAtIso)
      : 0;
    const serverRunTs = serverCopy.lastRunAtIso
      ? Date.parse(serverCopy.lastRunAtIso)
      : 0;

    // If the background server ran this schedule more recently than the client knew,
    // preserve the server's execution metadata & rolled-over nextRunAt while keeping user edits to title/cadence/enabled/prompt.
    if (serverRunTs > incomingRunTs && serverCopy.cadence === normalizedIncoming.cadence) {
      return {
        ...normalizedIncoming,
        lastRunAt: serverCopy.lastRunAt ?? normalizedIncoming.lastRunAt,
        lastRunAtIso: serverCopy.lastRunAtIso,
        lastSummary: serverCopy.lastSummary ?? normalizedIncoming.lastSummary,
        nextRunAt: serverCopy.nextRunAt ?? normalizedIncoming.nextRunAt,
        nextRun: formatNextRunLabel(
          serverCopy.nextRunAt ?? normalizedIncoming.nextRunAt,
          normalizedIncoming.cadence,
          now
        ),
      };
    }

    return normalizedIncoming;
  });
}

export function inferAutomationEventType(
  trigger: string
): AutomationEventType | 'custom' {
  const clean = trigger.trim();
  if (/\bfile\b.*\b(add|added|upload|uploaded|creat|created|drop|dropped|new)\b|\b(add|upload)\b.*\bfile\b|\bnew\s+(?:file|doc|document)\b/i.test(clean)) {
    return 'file_added';
  }
  if (/\b(task|artifact|doc|report|summary)\b.*\b(shar|shared|export|exported|sent)\b|\bshar(e|ed)\b.*\b(task|artifact|doc)\b/i.test(clean)) {
    return 'task_shared';
  }
  if (/\b(meeting|call|sync|huddle|standup)\b.*\b(end|ended|ends|finish|finished|over|wrap)\b|\bafter\b.*\b(meeting|call)\b/i.test(clean)) {
    return 'meeting_ended';
  }
  if (/\b(task|run|job|workflow)\b.*\b(complet|completed|finish|finished|done)\b/i.test(clean)) {
    return 'task_completed';
  }
  return 'custom';
}

export function matchAutomationsForEvent(
  rules: AutomationRule[],
  eventType: AutomationEventType
): AutomationRule[] {
  return rules.filter(
    (rule) => rule.enabled && inferAutomationEventType(rule.trigger) === eventType
  );
}

export function isMeetingEndedPrompt(text: string): boolean {
  const clean = text.trim();
  if (!clean) return false;
  return /\b(meeting\s+end(?:ed|s)?|after\s+(?:the|our)?\s*meeting|post[- ]?meeting|meeting\s+(?:notes|recap|summary|debrief|transcript)|call\s+ended|debrief\s+(?:notes|from)|sync\s+ended|wrap(?:ping)?\s+up\s+(?:the\s+)?meeting)\b/i.test(
    clean
  );
}
