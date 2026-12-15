// AudioWorklet. Mono 16 kHz, 200 ms of lead-in, emit after 550 ms of quiet
// or 12 seconds. Ignore short noises. No PCM leaves this node during silence.
class Phrase extends AudioWorkletProcessor {
  constructor() {
    super();
    this.audio = new Int16Array(12 * sampleRate);
    this.size = this.quiet = this.voiced = 0;
  }
  process(inputs) {
    const samples = inputs[0]?.[0];
    if (!samples?.length) return true;
    const offset = this.size;
    let energy = 0;
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i];
      energy += x * x;
      this.audio[offset + i] = Math.min(32767, Math.max(-32768, Math.round(x * 32768)));
    }
    this.size += samples.length;
    if (energy / samples.length > 0.0001) {
      this.voiced += samples.length;
      this.quiet = 0;
    } else this.quiet += samples.length;
    const lead = sampleRate / 5;
    if (this.size >= this.audio.length || (this.voiced && this.quiet > sampleRate * 0.55)) {
      if (this.voiced >= lead) {
        const pcm = this.audio.slice(0, this.size);
        this.port.postMessage(pcm.buffer, [pcm.buffer]);
      }
      this.size = this.quiet = this.voiced = 0;
    } else if (!this.voiced && this.size > lead * 2) {
      this.audio.copyWithin(0, this.size - lead, this.size);
      this.size = lead;
    }
    return true;
  }
}
registerProcessor("meeting-phrase", Phrase);
