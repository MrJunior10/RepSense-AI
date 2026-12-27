// 40 ms of mono LINEAR16. Drop the partial frame when the graph is closed.
class CompanionCapture extends AudioWorkletProcessor {
  frame = new Int16Array(640);
  offset = 0;
  process(inputs) {
    const samples = inputs[0]?.[0];
    if (!samples) return true;
    for (const value of samples) {
      this.frame[this.offset++] = Math.round(Math.max(-1, Math.min(1, value)) * 32767);
      if (this.offset === this.frame.length) {
        this.port.postMessage(this.frame.buffer, [this.frame.buffer]);
        this.frame = new Int16Array(640);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("companion-capture", CompanionCapture);
