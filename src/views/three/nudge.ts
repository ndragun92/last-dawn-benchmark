// A way around https://bugzilla.mozilla.org/show_bug.cgi?id=1870699: while a frame is on the graphics card, Firefox (162 at
// least) only finds out ten times a second that it is finished, and may draw no faster. An empty submit makes it find out at
// once. Both engines on this page get this help.

const FIREFOX = /\bfirefox\//i.test(globalThis.navigator?.userAgent ?? "");
/** Milliseconds between two looks. */
const EVERY = 4;

/** `frame`, and in Firefox a look every few milliseconds for as long as the card is busy with it. */
export function nudged(
  device: GPUDevice,
  frame: (now: number) => void,
  needed = FIREFOX,
): (now: number) => void {
  if (!needed) return frame;
  let busy = 0;
  let looking = false;
  let gone = false;
  void device.lost.then(() => {
    gone = true;
  });
  const done = () => {
    busy--;
  };
  const look = () => {
    looking = busy > 0 && !gone;
    if (!looking) return;
    device.queue.submit([]);
    setTimeout(look, EVERY);
  };
  return (now) => {
    frame(now);
    busy++;
    device.queue.onSubmittedWorkDone().then(done, done);
    if (looking) return;
    looking = true;
    setTimeout(look, EVERY);
  };
}
