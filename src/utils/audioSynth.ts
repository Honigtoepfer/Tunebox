/**
 * Pure-JS stereo 16-bit PCM WAV synthesizer for the Studio-Demo-Modus.
 * Produces rich musical loops (Rhodes chords, arpeggios, bass, kick/snare/hi-hat)
 * so every track and version sounds distinct and plays immediately offline.
 */

export type SynthPreset =
  | 'midnight-v1'
  | 'midnight-v2'
  | 'midnight-v3'
  | 'neon-echoes'
  | 'vocal-stem'
  | 'velvet-hook'
  | 'beat-sketch';

const SAMPLE_RATE = 22050;

function writeString(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function encodeStereoWav(left: Float32Array, right: Float32Array, sampleRate: number): Blob {
  const numSamples = left.length;
  const buffer = new ArrayBuffer(44 + numSamples * 4);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 4, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 2, true); // Stereo
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, numSamples * 4, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 4;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Deterministic pseudo-noise for snare/hats
function noiseAt(idx: number): number {
  const x = Math.sin(idx * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

export function synthesizeDemoTrack(preset: SynthPreset): Blob {
  const durationSec = preset.startsWith('midnight') ? 14 : 12;
  const totalSamples = SAMPLE_RATE * durationSec;
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  const bpm =
    preset === 'neon-echoes'
      ? 118
      : preset === 'beat-sketch'
        ? 96
        : preset === 'vocal-stem'
          ? 105
          : 112;
  const beatSec = 60 / bpm;

  // Chord progressions (MIDI notes)
  const chordsByPreset: Record<SynthPreset, number[][]> = {
    'midnight-v1': [
      [57, 60, 64, 67], // Am7
      [53, 57, 60, 64], // Fmaj7
      [55, 59, 62, 67], // G6
      [52, 55, 59, 64], // Em7
    ],
    'midnight-v2': [
      [57, 60, 64, 67],
      [53, 57, 60, 64],
      [55, 59, 62, 67],
      [52, 55, 59, 64],
    ],
    'midnight-v3': [
      [57, 60, 64, 67, 71],
      [53, 57, 60, 64, 69],
      [55, 59, 62, 67, 71],
      [52, 55, 59, 64, 67],
    ],
    'neon-echoes': [
      [50, 53, 57, 60], // Dm7
      [58, 62, 65, 69], // Bbmaj7
      [55, 58, 62, 65], // Gm7
      [57, 60, 64, 67], // Am7
    ],
    'vocal-stem': [
      [60, 64, 67, 71], // Cmaj7
      [57, 60, 64, 67], // Am7
      [53, 57, 60, 64], // Fmaj7
      [55, 59, 62, 65], // G7
    ],
    'velvet-hook': [
      [52, 55, 59, 62], // Em7
      [48, 52, 55, 59], // Cmaj7
      [57, 60, 64, 67], // Am7
      [59, 62, 66, 69], // Bm7
    ],
    'beat-sketch': [
      [49, 52, 56, 59], // C#m7
      [45, 49, 52, 56], // Amaj7
      [47, 51, 54, 59], // B6
      [44, 47, 51, 56], // G#m7
    ],
  };

  const chords = chordsByPreset[preset];
  const hasDrums = preset !== 'midnight-v1' && preset !== 'vocal-stem';
  const hasBass = preset !== 'midnight-v1' && preset !== 'vocal-stem';
  const hasLead =
    preset === 'midnight-v3' || preset === 'neon-echoes' || preset === 'vocal-stem' || preset === 'velvet-hook';

  const arpNotes = [72, 76, 79, 83, 79, 76, 74, 71];

  for (let i = 0; i < totalSamples; i++) {
    const t = i / SAMPLE_RATE;
    const beatPos = t / beatSec;
    const barIdx = Math.floor(beatPos / 4) % chords.length;
    const beatInBar = beatPos % 4;
    const sixteenth = (beatPos * 4) % 16;
    const chord = chords[barIdx];

    // Fade in/out envelope for smooth loop edges
    const edgeFade = Math.min(1, t / 0.08) * Math.min(1, (durationSec - t) / 0.25);

    // 1. Warm Rhodes / Pad chord layer
    const chordEnv = Math.min(1, (beatInBar / 0.12)) * Math.exp(-beatInBar * 0.35);
    let pad = 0;
    for (let c = 0; c < chord.length; c++) {
      const hz = midiToHz(chord[c]);
      const detune = (c % 2 === 0 ? 1 : -1) * 0.0025;
      pad += Math.sin(2 * Math.PI * hz * (1 + detune) * t) * 0.11;
      pad += Math.sin(4 * Math.PI * hz * t) * 0.025 * Math.exp(-beatInBar * 1.4);
    }
    pad *= 0.72 + 0.28 * chordEnv;

    let sampleL = pad * 0.92;
    let sampleR = pad * 1.04;

    // 2. Sub/Synth Bass
    if (hasBass) {
      const bassHz = midiToHz(chord[0] - 12);
      const subBeat = beatPos % 1;
      const bassEnv = Math.exp(-subBeat * (preset === 'beat-sketch' ? 3.5 : 2.2));
      const bassWave =
        Math.sin(2 * Math.PI * bassHz * t) * 0.24 +
        Math.sin(4 * Math.PI * bassHz * t) * 0.07;
      sampleL += bassWave * bassEnv;
      sampleR += bassWave * bassEnv;
    }

    // 3. Kick, Snare & Hi-hat
    if (hasDrums) {
      const beatFrac = beatPos % 1;
      // Kick on 0 & 2 (and syncopated for beat-sketch)
      const isKickBeat =
        Math.floor(beatInBar) === 0 ||
        Math.floor(beatInBar) === 2 ||
        (preset === 'beat-sketch' && Math.floor(sixteenth) === 10);
      if (isKickBeat && beatFrac < 0.32) {
        const kickEnv = Math.exp(-beatFrac * 18);
        const kickFreq = 46 + 110 * Math.exp(-beatFrac * 34);
        const kick = Math.sin(2 * Math.PI * kickFreq * beatFrac * beatSec) * kickEnv * 0.42;
        sampleL += kick;
        sampleR += kick;
      }

      // Snare / Clap on 1 & 3
      const isSnareBeat = Math.floor(beatInBar) === 1 || Math.floor(beatInBar) === 3;
      if (isSnareBeat && beatFrac < 0.22) {
        const snareEnv = Math.exp(-beatFrac * 24);
        const snare = (noiseAt(i) * 0.24 + Math.sin(2 * Math.PI * 185 * t) * 0.09) * snareEnv;
        sampleL += snare * 0.95;
        sampleR += snare * 1.05;
      }

      // Crisp 8th-note hi-hats
      const eighthFrac = (beatPos * 2) % 1;
      if (eighthFrac < 0.08) {
        const hatEnv = Math.exp(-eighthFrac * 42);
        const hat = noiseAt(i * 3) * hatEnv * (preset === 'midnight-v3' ? 0.11 : 0.075);
        sampleL += hat * 0.85;
        sampleR += hat * 1.15;
      }
    }

    // 4. Shimmering Melody / Vocal-style Lead
    if (hasLead) {
      const stepIdx = Math.floor(beatPos * 2) % arpNotes.length;
      const stepFrac = (beatPos * 2) % 1;
      const leadNote =
        preset === 'vocal-stem'
          ? chord[stepIdx % chord.length] + 12
          : arpNotes[stepIdx] + (barIdx === 1 ? -2 : 0);
      const leadHz = midiToHz(leadNote);
      const vibrato = 1 + Math.sin(2 * Math.PI * 5.2 * t) * 0.003;
      const leadEnv = Math.min(1, stepFrac * 14) * Math.exp(-stepFrac * 2.6);
      const lead =
        (Math.sin(2 * Math.PI * leadHz * vibrato * t) * 0.13 +
          Math.sin(4 * Math.PI * leadHz * vibrato * t) * 0.03) *
        leadEnv;
      const pan = 0.5 + 0.3 * Math.sin(t * 1.4);
      sampleL += lead * (1 - pan * 0.5);
      sampleR += lead * (0.5 + pan * 0.5);
    }

    // Soft limiter
    left[i] = Math.tanh(sampleL * 0.9) * edgeFade;
    right[i] = Math.tanh(sampleR * 0.9) * edgeFade;
  }

  return encodeStereoWav(left, right, SAMPLE_RATE);
}
