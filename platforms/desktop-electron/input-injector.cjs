const { mouse, keyboard, screen, Button, Key, Point } = require('@nut-tree/nut-js');

mouse.config.autoDelayMs = 0;
keyboard.config.autoDelayMs = 0;

const KEY_MAP = {
  Enter: Key.Return,
  Backspace: Key.Backspace,
  Tab: Key.Tab,
  Escape: Key.Escape,
  ArrowUp: Key.Up,
  ArrowDown: Key.Down,
  ArrowLeft: Key.Left,
  ArrowRight: Key.Right,
  Delete: Key.Delete,
  ' ': Key.Space,
};

async function injectInputEvent(ev) {
  if (!ev || typeof ev !== 'object') return;

  const width = await screen.width();
  const height = await screen.height();

  if (typeof ev.x === 'number' && typeof ev.y === 'number') {
    const px = Math.round(ev.x * width);
    const py = Math.round(ev.y * height);
    await mouse.setPosition(new Point(px, py));
  }

  switch (ev.kind) {
    case 'mousedown': {
      const btn = ev.button === 2 ? Button.RIGHT : ev.button === 1 ? Button.MIDDLE : Button.LEFT;
      await mouse.click(btn);
      break;
    }
    case 'wheel': {
      if (typeof ev.deltaY === 'number') {
        if (ev.deltaY > 0) await mouse.scrollDown(Math.abs(Math.round(ev.deltaY)));
        else await mouse.scrollUp(Math.abs(Math.round(ev.deltaY)));
      }
      break;
    }
    case 'keydown': {
      if (!ev.key) break;
      const mapped = KEY_MAP[ev.key];
      if (mapped !== undefined) {
        await keyboard.pressKey(mapped);
        await keyboard.releaseKey(mapped);
      } else if (ev.key.length === 1) {
        await keyboard.type(ev.key);
      }
      break;
    }
    case 'shortcut': {
      if (ev.combo === 'CTRL+ALT+DEL') {
        if (process.platform === 'darwin') {
          await keyboard.pressKey(Key.LeftSuper, Key.LeftAlt, Key.Escape);
          await keyboard.releaseKey(Key.LeftSuper, Key.LeftAlt, Key.Escape);
        } else {
          await keyboard.pressKey(Key.LeftControl, Key.LeftAlt, Key.Delete);
          await keyboard.releaseKey(Key.LeftControl, Key.LeftAlt, Key.Delete);
        }
      }
      break;
    }
  }
}

module.exports = { injectInputEvent };
