import { db } from './db.mjs';

export function timeToMinutes(hhmm) {
  if (!hhmm) return 9 * 60;
  const [h, m] = String(hhmm).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(totalMins) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMins)));
  const h = String(Math.floor(clamped / 60)).padStart(2, '0');
  const m = String(clamped % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export function addHoursToTime(hhmm, hours = 2) {
  return minutesToTime(timeToMinutes(hhmm) + hours * 60);
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  if (
    typeof lat1 !== 'number' ||
    typeof lng1 !== 'number' ||
    typeof lat2 !== 'number' ||
    typeof lng2 !== 'number'
  ) {
    return null;
  }
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(1));
}

export function estimateTravelMinutes(distanceKm) {
  if (distanceKm === null || distanceKm === undefined) return null;
  if (distanceKm < 0.5) return 5;
  // Average ~35 km/h metro transit + 5 min parking/site entry buffer
  return Math.max(10, Math.round((distanceKm / 35) * 60 + 5));
}

function computeNextAvailableTime(dayVisits, reqDurationMins) {
  if (dayVisits.length === 0) return '08:00';
  const sorted = [...dayVisits].sort(
    (a, b) => timeToMinutes(a.scheduled_start_time) - timeToMinutes(b.scheduled_start_time)
  );
  let cursor = 8 * 60;
  for (const v of sorted) {
    const start = timeToMinutes(v.scheduled_start_time);
    const end = timeToMinutes(v.scheduled_end_time);
    if (start - cursor >= reqDurationMins) {
      return minutesToTime(cursor);
    }
    if (end > cursor) cursor = end;
  }
  return minutesToTime(cursor);
}

export function computeEngineerAvailability({
  date,
  startTime = '09:00',
  endTime = '11:00',
  siteId = null,
  serviceType = 'SW and HW',
  excludeVisitId = null,
}) {
  const reqStart = timeToMinutes(startTime);
  const reqEnd = Math.max(reqStart + 30, timeToMinutes(endTime));
  const reqDuration = reqEnd - reqStart;

  const targetSite = siteId
    ? db.prepare('SELECT id, name, address, gps_lat, gps_lng FROM sites WHERE id = ?').get(siteId)
    : null;

  const engineers = db
    .prepare(
      "SELECT id, full_name, email, phone, specialization, job_title, department, whatsapp_opt_in FROM users WHERE role = 'engineer' AND is_active = 1 ORDER BY full_name"
    )
    .all();

  const allDayVisits = db
    .prepare(
      `SELECT v.*, c.name as client_name, s.name as site_name, s.address as site_address, s.gps_lat, s.gps_lng
       FROM visits v
       JOIN clients c ON v.client_id = c.id
       JOIN sites s ON v.site_id = s.id
       WHERE v.visit_date = ? AND v.status <> 'Cancelled'
       ORDER BY v.scheduled_start_time ASC`
    )
    .all(date)
    .filter((v) => !excludeVisitId || v.id !== excludeVisitId);

  const results = engineers.map((eng) => {
    const dayVisits = allDayVisits.filter((v) => v.assigned_engineer_id === eng.id);

    const overlappingVisits = dayVisits.filter((v) => {
      const vStart = timeToMinutes(v.scheduled_start_time);
      const vEnd = timeToMinutes(v.scheduled_end_time);
      return vStart < reqEnd && vEnd > reqStart;
    });

    const isCurrentlyHandling = dayVisits.some(
      (v) => v.status === 'In Progress' || v.status === 'On the Way'
    );

    const hasOverlap = overlappingVisits.length > 0;

    // Determine availability indicator
    let availabilityColor = 'GREEN';
    let availabilityLabel = 'Available / Free';
    if (hasOverlap) {
      availabilityColor = 'RED';
      availabilityLabel = 'Busy / Schedule Overlap';
    } else if (isCurrentlyHandling) {
      availabilityColor = 'YELLOW';
      availabilityLabel = 'Currently Handling a Visit (Slot Free)';
    } else if (dayVisits.length > 0) {
      availabilityColor = 'BLUE';
      availabilityLabel = 'Scheduled (Free Slot Available)';
    }

    // Preceding visit (ends <= reqStart) for proximity & travel time
    const precedingVisits = dayVisits
      .filter((v) => timeToMinutes(v.scheduled_end_time) <= reqStart)
      .sort((a, b) => timeToMinutes(b.scheduled_end_time) - timeToMinutes(a.scheduled_end_time));
    const anchorVisit = precedingVisits[0] || dayVisits[0] || null;

    let distanceKm = null;
    let estimatedTravelMinutes = null;
    if (targetSite && anchorVisit) {
      distanceKm = haversineKm(
        anchorVisit.gps_lat,
        anchorVisit.gps_lng,
        targetSite.gps_lat,
        targetSite.gps_lng
      );
      estimatedTravelMinutes = estimateTravelMinutes(distanceKm);
    }

    let canReachOnTime = true;
    let travelWarning = '';
    if (precedingVisits[0] && estimatedTravelMinutes !== null) {
      const prevEnd = timeToMinutes(precedingVisits[0].scheduled_end_time);
      const arrivalMins = prevEnd + estimatedTravelMinutes;
      if (arrivalMins > reqStart) {
        canReachOnTime = false;
        travelWarning = `Previous visit ends at ${precedingVisits[0].scheduled_end_time}; with ~${estimatedTravelMinutes}m travel (${distanceKm} km), earliest arrival is ${minutesToTime(arrivalMins)}.`;
      }
    }

    const isNearbyCandidate =
      !hasOverlap &&
      precedingVisits.length > 0 &&
      distanceKm !== null &&
      distanceKm <= 25 &&
      canReachOnTime;

    const expertiseMatch =
      eng.specialization === 'SW and HW' ||
      eng.specialization === 'Both' ||
      eng.specialization === serviceType;

    // Recommendation Score (0 - 100)
    let score = 0;
    if (!hasOverlap) {
      score += 45;
      if (availabilityColor === 'GREEN') score += 5;
    }
    score += expertiseMatch ? 25 : 5;

    if (isNearbyCandidate) {
      score += distanceKm <= 10 ? 20 : 15;
    } else if (dayVisits.length === 0) {
      score += 12;
    } else if (canReachOnTime) {
      score += 8;
    } else {
      score += 2;
    }

    score += Math.max(0, 10 - dayVisits.length * 3);
    if (!canReachOnTime) score = Math.max(0, score - 15);
    score = Math.min(100, Math.round(score));

    const nextAvailableTime = computeNextAvailableTime(dayVisits, reqDuration);

    const reasons = [];
    if (!hasOverlap) reasons.push(dayVisits.length === 0 ? 'Free all day' : 'Requested slot is open');
    else reasons.push(`Overlaps ${overlappingVisits.map((v) => v.reference_number).join(', ')}`);
    if (expertiseMatch) reasons.push(`Matches ${serviceType} skill`);
    else reasons.push(`Specialty mismatch (${eng.specialization})`);
    if (isNearbyCandidate) reasons.push(`Nearby (${distanceKm} km, ~${estimatedTravelMinutes}m travel)`);
    if (travelWarning) reasons.push('Tight travel window');

    return {
      engineer: {
        ...eng,
        whatsapp_opt_in: Boolean(eng.whatsapp_opt_in),
      },
      availability_color: availabilityColor,
      availability_label: availabilityLabel,
      has_overlap: hasOverlap,
      is_currently_handling: isCurrentlyHandling,
      overlapping_visits: overlappingVisits.map((v) => ({
        id: v.id,
        reference_number: v.reference_number,
        client_name: v.client_name,
        site_name: v.site_name,
        scheduled_start_time: v.scheduled_start_time,
        scheduled_end_time: v.scheduled_end_time,
        status: v.status,
      })),
      day_visits: dayVisits.map((v) => ({
        id: v.id,
        reference_number: v.reference_number,
        client_name: v.client_name,
        site_name: v.site_name,
        site_address: v.site_address,
        scheduled_start_time: v.scheduled_start_time,
        scheduled_end_time: v.scheduled_end_time,
        status: v.status,
        service_type: v.service_type,
        purpose: v.purpose,
      })),
      assigned_count_today: dayVisits.length,
      next_available_time: nextAvailableTime,
      anchor_site_name: anchorVisit ? `${anchorVisit.client_name} (${anchorVisit.site_name})` : null,
      distance_km: distanceKm,
      estimated_travel_minutes: estimatedTravelMinutes,
      can_reach_on_time: canReachOnTime,
      travel_warning: travelWarning,
      is_nearby_candidate: isNearbyCandidate,
      expertise_match: expertiseMatch,
      recommendation_score: score,
      recommendation_reasons: reasons,
    };
  });

  // Sort by recommendation score descending, then fewer visits, then name
  results.sort(
    (a, b) =>
      b.recommendation_score - a.recommendation_score ||
      a.assigned_count_today - b.assigned_count_today ||
      a.engineer.full_name.localeCompare(b.engineer.full_name)
  );

  return {
    date,
    requested_start_time: startTime,
    requested_end_time: minutesToTime(reqEnd),
    target_site: targetSite,
    engineers: results,
  };
}
