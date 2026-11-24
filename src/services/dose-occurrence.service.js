'use strict';

const UTC_PATTERN =
  /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{3}Z$/;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const TIME_PATTERN =
  /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

function validDateString(value) {
  if (
    typeof value !== 'string' ||
    !DATE_PATTERN.test(value)
  ) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function utcInstant(value) {
  if (
    typeof value !== 'string' ||
    !UTC_PATTERN.test(value)
  ) {
    return null;
  }

  const date = new Date(value);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString() !== value
  ) {
    return null;
  }

  return date;
}

function localParts(date, formatter) {
  const parts = Object.fromEntries(
    formatter.formatToParts(date)
      .filter(part => part.type !== 'literal')
      .map(part => [part.type, part.value])
  );

  return {
    date:
      `${parts.year}-${parts.month}-${parts.day}`,
    time:
      `${parts.hour}:${parts.minute}:${parts.second}`,
  };
}

function isAmbiguousLocalTime(
  instant,
  target,
  formatter
) {
  // Reject repeated local times during DST fall-back.
  // This conservative policy prevents a twice-occurring
  // wall-clock dose from being recorded under two UTC IDs.
  //
  // Scans neighboring instants in 15-minute increments
  // across +/-3 hours, covering common DST shifts.
  for (let minutes = 15; minutes <= 180; minutes += 15) {
    for (const direction of [-1, 1]) {
      const other = new Date(
        instant.getTime() +
        direction * minutes * 60_000
      );

      const parts = localParts(other, formatter);

      if (
        parts.date === target.date &&
        parts.time === target.time
      ) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Check whether a UTC instant matches the current
 * active schedule's local date/time and frequency.
 *
 * IMPORTANT:
 * - start_date/end_date must be YYYY-MM-DD strings.
 * - scheduled_time is HH:mm or HH:mm:ss.
 * - weekday uses ISO numbering: Monday=1, Sunday=7.
 * - This is a CURRENT-schedule eligibility check.
 * - Historical schedule revisions require a separate
 *   immutable/versioned occurrence policy.
 */
function isValidDoseOccurrence(
  schedule,
  scheduledFor
) {
  if (
    !schedule ||
    typeof schedule !== 'object' ||
    schedule.is_active !== true
  ) {
    return false;
  }

  const instant = utcInstant(scheduledFor);

  if (!instant) return false;

  if (
    !validDateString(schedule.start_date) ||
    (
      schedule.end_date != null &&
      !validDateString(schedule.end_date)
    ) ||
    (
      schedule.end_date != null &&
      schedule.end_date < schedule.start_date
    )
  ) {
    return false;
  }

  if (
    typeof schedule.scheduled_time !== 'string' ||
    !TIME_PATTERN.test(schedule.scheduled_time)
  ) {
    return false;
  }

  const scheduledTime =
    schedule.scheduled_time.length === 5
      ? `${schedule.scheduled_time}:00`
      : schedule.scheduled_time;

  // DB schedules are minute-precision through the API.
  // Do not accept an occurrence with differing milliseconds.
  if (instant.getUTCMilliseconds() !== 0) {
    return false;
  }

  if (
    typeof schedule.timezone !== 'string' ||
    schedule.timezone.length > 64
  ) {
    return false;
  }

  let formatter;

  try {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: schedule.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
  } catch {
    return false;
  }

  const target = localParts(instant, formatter);

  if (target.time !== scheduledTime) {
    return false;
  }

  if (target.date < schedule.start_date) {
    return false;
  }

  if (
    schedule.end_date != null &&
    target.date > schedule.end_date
  ) {
    return false;
  }

  if (schedule.frequency_type === 'DAILY') {
    if (schedule.days_of_week != null) {
      return false;
    }
  } else if (schedule.frequency_type === 'WEEKLY') {
    const days = schedule.days_of_week;

    if (
      !Array.isArray(days) ||
      days.length === 0 ||
      days.some(day =>
        !Number.isInteger(day) ||
        day < 1 ||
        day > 7
      )
    ) {
      return false;
    }

    const [year, month, day] =
      target.date.split('-').map(Number);

    const nativeDay = new Date(
      Date.UTC(year, month - 1, day)
    ).getUTCDay();

    const isoDay = nativeDay === 0
      ? 7
      : nativeDay;

    if (!days.includes(isoDay)) {
      return false;
    }
  } else {
    return false;
  }

  if (
    isAmbiguousLocalTime(
      instant,
      target,
      formatter
    )
  ) {
    return false;
  }

  return true;
}

module.exports = {
  isValidDoseOccurrence,
};
