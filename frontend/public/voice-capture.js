// AudioWorklet module. Transfer only mono PCM to this page. No audible output.
class Capture extends AudioWorkletProcessor {
  remaining = sampleRate * 6;

  process(inputs) {
    if (this.remaining <= 0) return false;
    const channel = inputs[0]?.[0];
    if (channel) {
      const copy = channel.slice(0, this.remaining);
      this.remaining -= copy.length;
      this.port.postMessage(copy, [copy.buffer]);
    }
    return this.remaining > 0;
  }
}
registerProcessor("short-clip", Capture);
