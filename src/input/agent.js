// src/input/agent.js -- headless scripts drive the SAME dual bus.
// setPad latches an agent source; press(frames, m1, m2) holds it while
// stepping the host one frame at a time reading the LIVE bus masks, so
// thumb/keys/pads combine with the script instead of being bypassed.
// Returns the engine frame after the press.
export class AgentPads {
  constructor(dualBus, host) {
    this.dual = dualBus;
    this.host = host;
  }
  setPad(port, m) { return (port === 1 ? this.dual.p2 : this.dual.p1).setSource("agent", m & 4095); }
  async press(frames, m1, m2) {
    this.setPad(0, m1 || 0);
    this.setPad(1, m2 || 0);
    for (let i = 0; i < frames; i++) {
      const ms = this.dual.masks();
      await this.host.go(1, ms[0], ms[1]);
    }
    this.setPad(0, 0);
    this.setPad(1, 0);
    return this.host.frame();
  }
}
