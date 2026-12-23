// Memory for the card, shared out in pieces: every shape in one buffer, so drawing another one needs no other buffer.

/** Hands out ranges of a line that only grows, and takes them back. First fit, neighbours rejoined. */
export class Ranges {
  private free: { at: number; size: number }[] = [];
  /** Where the line ends: a buffer this long holds every range given out. */
  end = 0;

  take(size: number): number {
    const i = this.free.findIndex((f) => f.size >= size);
    const f = this.free[i];
    if (!f) {
      this.end += size;
      return this.end - size;
    }
    f.at += size;
    f.size -= size;
    if (!f.size) this.free.splice(i, 1);
    return f.at - size;
  }

  give(at: number, size: number) {
    if (!size) return;
    // The first one after it. There may be thousands, and thousands may come back in one frame.
    let i = 0;
    for (let n = this.free.length; i < n; ) {
      const m = (i + n) >> 1;
      if ((this.free[m]?.at as number) > at) n = m;
      else i = m + 1;
    }
    const after = this.free[i];
    if (after?.at === at + size) {
      after.at = at;
      after.size += size;
    } else this.free.splice(i, 0, { at, size });
    const before = this.free[i - 1];
    if (before && before.at + before.size === at) {
      before.size += (this.free.splice(i, 1)[0] as { size: number }).size;
    }
    // What is free at the end isn't kept: the line is as long as what is in use.
    const last = this.free.at(-1);
    if (last && last.at + last.size === this.end) this.end = (this.free.pop() ?? last).at;
  }
}
