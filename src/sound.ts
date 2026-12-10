import manifest from '../assets/audio/windsong-lyre/manifest.json';
import type { Sound } from './contracts';
export function createBrowserSound(): Sound {
  let context: AudioContext | undefined;
  let buffers = new Map<string, AudioBuffer>();
  return {
    async initialize() {
      context ??= new AudioContext();
      await context.resume();
      const audio = context;
      if (buffers.size === 21) return;
      const loaded = await Promise.all(manifest.samples.map(async sample => {
        const url = new URL(`../assets/audio/windsong-lyre/${sample.file}`, import.meta.url);
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Sample unavailable: ${sample.file}`);
        return [sample.key.toUpperCase(), await audio.decodeAudioData(await response.arrayBuffer())] as const;
      }));
      buffers = new Map(loaded);
    },
    play(output) {
      const buffer = buffers.get(output.note);
      if (!context || !buffer || context.state !== 'running') throw new Error('Audio unavailable');
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.onended = () => source.disconnect();
      source.start();
    },
  };
}
