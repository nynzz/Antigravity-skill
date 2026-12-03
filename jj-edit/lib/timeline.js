// Build a beat-synced photo timeline from beat analysis.
// Output: { segments:[{start,end,imgIndex,section,beat,effects}], drops:[t], introEnd, bpm }

function pickIntroEnd(beatData) {
  const { sections = [], duration = 0, beats = [] } = beatData;
  // first 'high' section = drop
  const drop = sections.find(s => s.level === 'high');
  if (drop) return drop.start;
  // fallback: 30% of duration, snapped to a beat
  const guess = duration * 0.3;
  const snapped = beats.find(b => b >= guess);
  return snapped != null ? snapped : guess;
}

function buildBeatGrid(beatData, duration) {
  let beats = (beatData.beats || []).filter(t => t >= 0 && t <= duration + 0.05);
  if (beats.length < 2) {
    const bpm = beatData.bpm || 120;
    const period = 60 / bpm;
    beats = [];
    for (let t = 0; t < duration; t += period) beats.push(+t.toFixed(3));
  }
  return beats;
}

/**
 * @param {object} beatData  { bpm, beats, downbeats, sections, duration }
 * @param {object} opts      { imageCount, theme, duration }
 */
function buildTimeline(beatData, opts = {}) {
  const theme = opts.theme || {};
  const cfg = theme.beat || {};
  const duration = opts.duration || beatData.duration || 0;
  const imageCount = Math.max(1, opts.imageCount || 1);
  const beats = buildBeatGrid(beatData, duration);
  const introEnd = pickIntroEnd(beatData);

  const introBeats = cfg.introBeatsPerShot ?? 2;   // slow in intro
  const dropBeats = cfg.dropBeatsPerShot ?? 1;     // 1 photo / beat in drop
  const maxSegments = cfg.maxSegments ?? 400;

  const segments = [];
  let imgIndex = 0;
  let beatPtr = 0;

  // Walk through beats, creating segments whose length = N beats
  // Section decides N (intro: introBeats, drop: dropBeats)
  let t = 0;
  // snap start to first beat if it's close
  if (beats.length && beats[0] < 0.5) { t = beats[0]; beatPtr = 1; }

  while (t < duration - 0.001 && segments.length < maxSegments) {
    const inIntro = t < introEnd;
    const stepBeats = inIntro ? introBeats : dropBeats;

    // find the beat time `stepBeats` ahead from current t
    // advance beatPtr to nearest beat >= t
    while (beatPtr < beats.length && beats[beatPtr] < t - 0.001) beatPtr++;
    let endBeatIdx = beatPtr + stepBeats - 1;
    if (endBeatIdx >= beats.length) endBeatIdx = beats.length - 1;
    let end = beats[endBeatIdx];
    if (!(end > t)) end = t + (60 / (beatData.bpm || 120)) * stepBeats;
    end = Math.min(end, duration);

    // section label at this segment
    const sec = (beatData.sections || []).find(s => t >= s.start && t < s.end);
    const section = inIntro ? 'intro' : (sec ? sec.level : 'high');

    // effect intensity: stronger in drop
    const intensity = inIntro ? (cfg.introIntensity ?? 0.35) : (cfg.dropIntensity ?? 1.0);

    segments.push({
      start: +t.toFixed(3),
      end: +end.toFixed(3),
      imgIndex: imgIndex % imageCount,
      section,
      beat: beatPtr,
      stepBeats,
      intensity,
      effects: {
        flash: inIntro ? 0.15 * intensity : (cfg.flash ?? 0.55) * intensity,
        zoomPunch: inIntro ? 0.02 : (cfg.zoomPunch ?? 0.09) * intensity,
        glitch: inIntro ? 0 : (cfg.glitch ?? 0.6) * intensity,
        shake: inIntro ? 0 : (cfg.shake ?? 0.5) * intensity,
      },
    });

    imgIndex++;
    t = end;
    beatPtr = endBeatIdx + 1;
    // safety: if beatPtr passed end, ensure progress
    if (beatPtr >= beats.length && t < duration - 0.05) {
      // remaining tail: one segment to end
      segments.push({
        start: +t.toFixed(3), end: +duration.toFixed(3),
        imgIndex: imgIndex % imageCount, section: 'outro', beat: beatPtr,
        stepBeats: 1, intensity: 0.4,
        effects: { flash: 0.1, zoomPunch: 0.02, glitch: 0, shake: 0 },
      });
      break;
    }
  }

  // ensure coverage to end
  if (segments.length && segments[segments.length - 1].end < duration - 0.02) {
    const last = segments[segments.length - 1];
    last.end = +duration.toFixed(3);
  }

  const drops = (beatData.sections || []).filter(s => s.level === 'high').map(s => s.start);

  return {
    bpm: beatData.bpm || 120,
    duration,
    introEnd,
    beats,
    segments,
    drops,
    segmentCount: segments.length,
  };
}

// Given timeline + time, return the active segment and local progress
function segmentAt(timeline, t) {
  const segs = timeline.segments;
  // binary search
  let lo = 0, hi = segs.length - 1, idx = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segs[mid].start <= t) { idx = mid; lo = mid + 1; } else hi = mid - 1;
  }
  const seg = segs[idx];
  const local = Math.min(1, Math.max(0, (t - seg.start) / Math.max(0.001, seg.end - seg.start)));
  return { seg, local, idx };
}

// Time since the most recent beat at or before t (for flash/punch decay)
function beatPhase(timeline, t) {
  const beats = timeline.beats;
  let lo = 0, hi = beats.length - 1, idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (beats[mid] <= t) { idx = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (idx < 0) return { sinceBeat: 999, beatIndex: -1 };
  return { sinceBeat: t - beats[idx], beatIndex: idx };
}

module.exports = { buildTimeline, segmentAt, beatPhase };
