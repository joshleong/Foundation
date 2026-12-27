// AudioWorklet. Mono 16 kHz, 200 ms of lead-in, emit after 550 ms of quiet
// or 12 seconds. Ignore short noises. No PCM leaves this node during silence.
// With { timed: true } a phrase comes as { at, pcm }: at is its first sample, in seconds of this
// node's own clock. With { tells: true } it says "speaking" once a phrase is more than a noise. "flush" sends what is held now, "done" answers a flush.
class Phrase extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.tells = options?.processorOptions?.tells === true;
    this.timed = options?.processorOptions?.timed === true;
    this.audio = new Int16Array(12 * sampleRate);
    this.size = this.quiet = this.voiced = 0;
    this.port.onmessage = (e) => {
      if (e.data !== "flush") return;
      this.send(currentFrame);
      this.port.postMessage("done");
    };
  }
  send(end) {
    if (this.voiced >= sampleRate / 5) {
      const { buffer } = this.audio.slice(0, this.size);
      this.port.postMessage(this.timed ? { at: Math.max(0, end - this.size) / sampleRate, pcm: buffer } : buffer, [buffer]);
    }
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
      const said = this.voiced >= sampleRate / 5;
      this.voiced += samples.length;
      if (this.tells && !said && this.voiced >= sampleRate / 5) this.port.postMessage("speaking");
      this.quiet = 0;
    } else this.quiet += samples.length;
    const lead = sampleRate / 5;
    if (this.size >= this.audio.length || (this.voiced && this.quiet > sampleRate * 0.55)) {
      this.send(currentFrame + samples.length);
    } else if (!this.voiced && this.size > lead * 2) {
      this.audio.copyWithin(0, this.size - lead, this.size);
      this.size = lead;
    }
    return true;
  }
}
registerProcessor("meeting-phrase", Phrase);
